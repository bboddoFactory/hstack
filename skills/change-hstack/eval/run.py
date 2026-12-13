"""케이스를 격리 환경에서 N번 돌려 배치 폴더에 남긴다.

  python3 skills/change-hstack/eval/run.py <케이스 id|폴더>... --model <모델> [--effort medium] [--runs 3]
                      --out <폴더> [--basics HEAD] [--batch <이름>] [--turn-timeout 900] [--keep-env]

실행 하나 = 새 격리 환경(env.py) + 픽스처 코드·기록 + overlay → 턴들 → 환경 정리.
배치 폴더: <out>/.raw/<배치>/batch.json, <케이스 id>/case.json, r<N>/{meta.json, turn<T>.jsonl, turn<T>-code.diff, turn<T>-records.diff}.
채점은 judge.py가 한다.
"""
import argparse
import concurrent.futures
import contextlib
import datetime
import fcntl
import io
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import time
import uuid

import common
import env
from common import BadInput, REPO

CODE_ROOT = os.path.join(env.CACHE, 'code')
LAST_PROMPT = os.path.expanduser('~/.cache/hstack/last-prompt')
GIT_QUIET = ['-c', 'core.quotepath=false', '-c', 'core.excludesFile=/dev/null', '-c', 'commit.gpgsign=false',
             '-c', 'user.name=eval', '-c', 'user.email=eval@local']
SNAP_EXCLUDE = '__pycache__/\n*.pyc\n.pytest_cache/\n.DS_Store\n'
OVERLAY_DIRS = ('code', 'records', 'untracked')  # untracked: fixture commit 뒤에 깔아 git 밖에 둔다


def now():
    return datetime.datetime.now().astimezone().isoformat(timespec='seconds')


def git_out(*args, git_dir=None, tree=None):
    cmd = ['git', *([f'--git-dir={git_dir}', f'--work-tree={tree}'] if git_dir else []), *GIT_QUIET, *args]
    r = subprocess.run(cmd, capture_output=True)
    if r.returncode:
        raise RuntimeError(f"git {' '.join(args)} 실패: {r.stderr.decode(errors='replace').strip()}")
    return r.stdout.decode(errors='replace')


class Snapshot:
    """폴더 밖의 별도 GIT_DIR로 턴마다 상태를 찍는다. 메인이 폴더 안에서 직접 커밋해도 변경이 숨지 않는다."""

    def __init__(self, git_dir, tree):
        self.git_dir, self.tree = git_dir, tree
        self.empty = git_dir + '-empty'  # 폴더가 아직 없을 때(제로 베이스의 기록 폴더) 빈 폴더로 본다
        os.makedirs(git_dir)
        os.makedirs(self.empty)
        git_out('init', '-q', git_dir=git_dir, tree=self.where())
        common.write_text(os.path.join(git_dir, 'info', 'exclude'), SNAP_EXCLUDE)
        self.delta()

    def where(self):
        return self.tree if os.path.isdir(self.tree) else self.empty

    def delta(self):
        """지난 스냅샷 이후의 모든 변경(새 파일은 내용까지)을 diff 글로 돌려주고 새 스냅샷으로 넘어간다."""
        g = dict(git_dir=self.git_dir, tree=self.where())
        git_out('add', '-A', **g)
        has_head = subprocess.run(['git', f'--git-dir={self.git_dir}', 'rev-parse', '--verify', '-q', 'HEAD'],
                                  capture_output=True).returncode == 0
        diff = git_out('diff', '--cached', '--no-color', '--no-ext-diff', 'HEAD', **g) if has_head else ''
        git_out('commit', '-q', '--allow-empty', '--no-verify', '-m', 'snap', **g)
        return diff

    def changed(self, ignore=()):
        """지난 스냅샷 이후 폴더에 변경이 있나(메인, Bash, subagent 누가 썼든). ignore의 경로 접두어로 시작하는 파일은 세지 않는다."""
        out = git_out('status', '--porcelain', '--untracked-files=all', git_dir=self.git_dir, tree=self.where())
        paths = [line[3:].split(' -> ')[-1].strip('"') for line in out.splitlines() if line.strip()]
        return any(not p.startswith(tuple(ignore)) for p in paths)


def ensure_code(fixture):
    """픽스처 코드를 한 번 받아 두고 다시 쓴다. 커밋이 없으면 BadInput."""
    if 'code' not in fixture:
        return None
    repo = fixture['code']['repo']
    if repo == 'self':
        return None
    commit = fixture['code']['commit']
    src = os.path.join(CODE_ROOT, os.path.basename(repo.rstrip('/')).removesuffix('.git') + '-src')
    if not os.path.isdir(src):
        os.makedirs(CODE_ROOT, exist_ok=True)
        r = subprocess.run(['git', 'clone', '-q', repo, src], capture_output=True, text=True)
        if r.returncode:
            raise BadInput(f'픽스처 코드를 받지 못했다: {repo}\n  {r.stderr.strip()}')
    if subprocess.run(['git', '-C', src, 'cat-file', '-e', commit + '^{commit}'], capture_output=True).returncode:
        subprocess.run(['git', '-C', src, 'fetch', '-q', 'origin'], capture_output=True)
        if subprocess.run(['git', '-C', src, 'cat-file', '-e', commit + '^{commit}'], capture_output=True).returncode:
            raise BadInput(f'픽스처 코드 {src}에 커밋 {commit}이 없다')
    return src


def load_fixture(name, case_name):
    d = os.path.join(common.FIXTURES, name)
    try:
        fx = common.read_json(os.path.join(d, 'fixture.json'))
        fx['project']
        if 'code' in fx:
            if fx['code']['repo'] != 'self':
                fx['code']['commit']
            elif fx['project'] != 'hstack':
                raise BadInput(f'케이스 {case_name}: self 픽스처의 project는 hstack이어야 한다')
    except (OSError, ValueError, KeyError, TypeError) as e:
        raise BadInput(f'케이스 {case_name}: 픽스처 {name}의 fixture.json을 읽지 못했다 ({e!r})')
    fx['dir'] = d
    return fx


def check_overlay(case_dir, case_name):
    ov = os.path.join(case_dir, 'overlay')
    if os.path.isdir(ov):
        extra = [x for x in os.listdir(ov) if x not in OVERLAY_DIRS]
        if extra:
            raise BadInput(f'케이스 {case_name}: overlay에는 {OVERLAY_DIRS}만 둘 수 있다 ({", ".join(extra)})')
    return ov


def lay_world(run_env, fixture, src, overlay, setup=None):
    """코드 폴더(work)와 기록 폴더를 픽스처 + overlay로 채운다. 코드는 git으로 두어 실제 프로젝트와 같게 한다."""
    work = os.path.join(run_env, fixture['project'])
    if 'code' in fixture and fixture['code']['repo'] != 'self':
        archive = subprocess.run(['git', '-C', src, 'archive', fixture['code']['commit']], capture_output=True, check=True)
        subprocess.run(['tar', '-x', '-C', work], input=archive.stdout, check=True)
    if os.path.isdir(os.path.join(overlay, 'code')):
        shutil.copytree(os.path.join(overlay, 'code'), work, dirs_exist_ok=True)
    # git 데이터는 code 폴더 밖(환경 폴더의 code-git/<프로젝트>/repo.git)에 둔다. 프로젝트 이름은 hstack이 git 폴더의 부모 이름으로 찾으므로 그대로 둔다. 이름이 .git인 폴더는 Codex가 어디서든 막는다. Codex sandbox는 쓰기 가능한 폴더 안의 .git 폴더를 읽기 전용으로 두어
    # 시험 대상이 커밋하지 못한다. code 폴더의 .git은 그 위치를 가리키는 파일이 된다.
    os.makedirs(os.path.join(run_env, 'code-git', fixture['project']), exist_ok=True)
    git_out('-C', work, 'init', '-q', '--separate-git-dir', os.path.join(run_env, 'code-git', fixture['project'], 'repo.git'))
    git_out('-C', work, 'add', '-A')
    git_out('-C', work, 'commit', '-q', *(['--allow-empty'] if 'code' not in fixture else []), '-m', 'fixture')
    # commit 뒤에 까는 것: git에 없는 파일(overlay/untracked)과 case의 setup 명령(예: test를 돌려 cache를 만든다).
    if os.path.isdir(os.path.join(overlay, 'untracked')):
        shutil.copytree(os.path.join(overlay, 'untracked'), work, dirs_exist_ok=True)
    if setup:
        r = subprocess.run(setup, shell=True, cwd=work, capture_output=True, text=True)
        if r.returncode:
            raise RuntimeError(f'setup 실패: {r.stderr.strip()[-300:]}')
    root = env.records_environ(run_env).get('HSTACK_RECORDS') or os.path.join(run_env, 'hstack', 'data', 'story-map')
    records = os.path.join(root, fixture['project'])
    # 환경에 records 폴더가 없으면(제로 베이스) 기록 폴더도 만들지 않는다. 있으면 깔고, overlay가 그 위에 덮인다.
    if os.path.isdir(os.path.join(fixture['dir'], 'records')):
        shutil.copytree(os.path.join(fixture['dir'], 'records'), records)
    if os.path.isdir(os.path.join(overlay, 'records')):
        shutil.copytree(os.path.join(overlay, 'records'), records, dirs_exist_ok=True)
    return work, records


def kill_group(pid):
    try:
        os.killpg(pid, signal.SIGKILL)
    except ProcessLookupError:
        pass


STOP_POLL = 2  # 초. code 폴더의 첫 변경을 이 간격으로 본다
SKILL_READ = re.compile(r'\S*/skills/[^/\s\'"]+/SKILL\.md')


def codex_to_transcript(raw, model):
    """Codex --json 이벤트를 판정기가 읽는 모양(claude stream-json의 assistant·user·result)으로 바꾼다.
    속생각(reasoning)은 넣지 않는다. Codex는 skill을 SKILL.md를 읽는 셸 명령으로 쓰므로 그 명령은 Read로 적는다."""
    out, thread, started, done, ends = [], None, {}, set(), []

    def use(item):
        kind = item.get('type')
        if kind == 'command_execution':
            cmd = item.get('command', '')
            m = SKILL_READ.search(cmd)
            return ('Read', {'file_path': m.group(0), 'command': cmd}) if m else ('Bash', {'command': cmd})
        if kind == 'file_change':
            return 'Edit', {'changes': [c.get('path') for c in item.get('changes') or []]}
        if kind == 'collab_tool_call':
            # Codex가 다른 agent를 띄우거나 기다린 호출. 판정자가 맡기기와 깨 보기의 흔적을 볼 수 있게 남긴다.
            return 'Agent', {'tool': item.get('tool'), 'prompt': item.get('prompt'),
                             'receivers': item.get('receiver_thread_ids'), 'agents': item.get('agents_states')}
        if kind == 'mcp_tool_call':
            return f"mcp:{item.get('server')}.{item.get('tool')}", {'arguments': item.get('arguments')}
        if kind == 'web_search':
            # query는 잘린 요약이라 쓰지 않는다. 판정자가 무엇을 검색하고 무엇을 봤는지 가를 수 있게
            # 검색어 전부, 연 페이지, 결과의 제목과 주소를 넣는다. 결과 본문은 판정 입력이 커져 뺀다.
            action = item.get('action') or {}
            seen = {}
            if action.get('queries'):
                seen['queries'] = action['queries']
            if action.get('url'):
                seen['open_page'] = action['url']
            if not seen:
                seen['query'] = item.get('query')
            results = [{'title': r.get('title'), 'url': r.get('url')} for r in item.get('results') or [] if r.get('url')]
            if results:
                seen['results'] = results
            return 'WebSearch', seen
        return None

    def tool(item, finished):
        name_input = use(item)
        if not name_input:
            return
        out.append({'type': 'assistant', 'message': {'model': model, 'content': [
            {'type': 'tool_use', 'id': item['id'], 'name': name_input[0], 'input': name_input[1]}]}})
        if finished:
            failed = item.get('status') == 'failed' or (item.get('exit_code') not in (None, 0))
            out.append({'type': 'user', 'message': {'content': [
                {'type': 'tool_result', 'tool_use_id': item['id'], 'is_error': bool(failed),
                 'content': item.get('aggregated_output') or ''}]}})

    for e in raw:
        t, item = e.get('type'), e.get('item') or {}
        if t == 'thread.started':
            thread = e.get('thread_id')
        elif t == 'item.started':
            started[item.get('id')] = item
        elif t == 'item.completed':
            done.add(item.get('id'))
            if item.get('type') == 'agent_message' and item.get('text', '').strip():
                out.append({'type': 'assistant', 'message': {'model': model, 'content': [{'type': 'text', 'text': item['text']}]}})
            else:
                tool(item, True)
        elif t == 'turn.completed':
            ends.append({'type': 'result', 'usage': e.get('usage')})
        elif t in ('turn.failed', 'error'):
            ends.append({'type': 'result', 'is_error': True, 'result': json.dumps(e, ensure_ascii=False)})
    for iid, item in started.items():  # 멈춰서 끝나지 않은 도구 호출도 남긴다(결과 없음)
        if iid not in done:
            tool(item, False)
    return out + ends, thread


def run_turn(name, sid, n, prompt, a, path, watch=None, codex=None):
    if codex is None:
        return _run_turn(name, sid, n, prompt, a, path, watch, codex)
    os.makedirs(env.CODEX_SLOT, exist_ok=True)
    with open(os.path.join(env.CODEX_SLOT, 'eval-turn.lock'), 'a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        return _run_turn(name, sid, n, prompt, a, path, watch, codex)


def _run_turn(name, sid, n, prompt, a, path, watch=None, codex=None):
    """claude -p 한 턴. 원문은 path에, 끊기면 받은 만큼. meta 항목과 로그인 문제 여부를 돌려준다.
    watch가 있으면 그것이 참이 되는 순간(code 폴더의 첫 변경) 턴을 멈추고 stopped='code_change'를 남긴다.
    평가는 구현에 들어가는지까지만 보고, 구현을 끝까지 하게 두지 않는다."""
    # hooks/remind.sh가 긴 턴 때문에 [이어가기]를 우연히 붙이지 않게 매 턴 전에 지금 시각을 쓴다.
    os.makedirs(LAST_PROMPT, exist_ok=True)
    common.write_text(os.path.join(LAST_PROMPT, sid), str(time.time()))
    entry = {'turn': n, 'started': now(), 'ended': None, 'exit_code': None, 'cut': False}
    login = False
    try:
        raw_path = path
        if codex is not None:  # codex: {'thread': 이어 갈 thread id 또는 None}. 원문은 .codex.jsonl에 두고 판정 모양으로 바꿔 쓴다
            cmd, child_env, cwd = env.launch_codex(name, prompt, a.model, a.effort, codex.get('thread'))
            raw_path = path[:-len('.jsonl')] + '.codex.jsonl'
        else:
            args = ['-p', prompt, '--model', a.model, '--effort', a.effort, '--output-format', 'stream-json', '--verbose',
                    '--include-hook-events', '--session-id' if n == 1 else '--resume', sid]
            cmd, child_env, cwd, config = env.launch(name, args)
        err_path = path[:-len('.jsonl')] + '.err'
        with open(raw_path, 'wb') as out, open(err_path, 'wb') as err:
            p = subprocess.Popen(cmd, cwd=cwd, env=child_env, stdin=subprocess.DEVNULL, stdout=out, stderr=err,
                                 start_new_session=True)
            deadline = time.time() + a.turn_timeout
            while True:
                try:
                    entry['exit_code'] = p.wait(timeout=STOP_POLL if watch else a.turn_timeout)
                    break
                except subprocess.TimeoutExpired:
                    if watch and watch():
                        entry['stopped'] = 'code_change'
                        kill_group(p.pid)
                        p.wait()
                        entry['exit_code'] = 0
                        break
                    if time.time() >= deadline:
                        entry['cut'] = True
                        kill_group(p.pid)
                        entry['exit_code'] = p.wait()
                        break
            kill_group(p.pid)  # 백그라운드로 남은 자식까지
        if codex is not None:
            events, thread = codex_to_transcript(common.read_events(raw_path), a.model)
            codex['thread'] = codex.get('thread') or thread
            with open(path, 'w', encoding='utf-8') as f:
                f.writelines(json.dumps(e, ensure_ascii=False) + '\n' for e in events)
        events = common.read_events(path)
        entry.update(common.summarize_turn(events))
        stderr = common.read_text(err_path)
        if not stderr.strip():
            os.remove(err_path)
        last = next((e for e in reversed(events) if e.get('type') == 'result'), {})
        login = 'Not logged in' in stderr or (last.get('is_error') and 'Not logged in' in str(last.get('result'))) or \
            (codex is not None and entry['exit_code'] and re.search(r'log ?in|401|unauthori', stderr, re.I) is not None)
        if (login or last.get('is_error')) and not entry.get('stopped'):
            entry['exit_code'] = entry['exit_code'] or 1
    except env.Refuse as e:
        entry.update(exit_code=1, error=str(e))
    entry['ended'] = now()
    return entry, bool(login)


def execute_run(a, batch, case, case_dir, fixture, src, n, problems):
    run_dir = os.path.join(batch, case['id'], f'r{n}')
    os.makedirs(run_dir)
    name = 'run-' + uuid.uuid4().hex[:8]
    sid = str(uuid.uuid4())
    meta = {'env': env.env_dir(name), 'config_dir': os.path.join(env.env_dir(name), 'claude-config'), 'session_id': sid, 'turns': [], 'web': case.get('web', False)}
    label = f'{case["id"]} r{n}'
    snap_root = os.path.join(env.CACHE, 'snap', name)
    login = False
    try:
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                env.create(argparse.Namespace(name=name, basics=a.basics, code=None, code_dir=fixture['project'],
                                               owner_pid=os.getpid(), self_fixture=fixture.get('code', {}).get('repo') == 'self',
                                               web=case.get('web', False)))
                env_meta_path = os.path.join(meta['env'], 'meta.json')
                env_meta = env.read_json(env_meta_path)
                env_meta['image'] = fixture['image']
                common.write_json(env_meta_path, env_meta)
                if a.agent == 'codex':
                    meta['config_dir'] = env.make_codex_home(name)
            work, records = lay_world(meta['env'], fixture, src, check_overlay(case_dir, case['id']), case.get('setup'))
            snaps = {'code': Snapshot(os.path.join(snap_root, 'code'), work),
                     'records': Snapshot(os.path.join(snap_root, 'records'), records)}
        except (env.Refuse, RuntimeError, subprocess.CalledProcessError) as e:
            meta['error'] = f'환경을 만들지 못했다: {e}'
            problems.append(f'{label}: {meta["error"]}')
            return
        codex = {'thread': None} if a.agent == 'codex' else None
        for t, prompt in enumerate(case['turns'], 1):
            # 기본은 code 폴더의 첫 변경에서 멈춘다. full_run이면 끝까지, stop_ignore(예: ["tests/"])의 파일은 변경으로 세지 않는다.
            ignore = tuple(case.get('stop_ignore') or ())
            watch = None if case.get('full_run') else (lambda: snaps['code'].changed(ignore))
            entry, login_turn = run_turn(name, sid, t, prompt, a, os.path.join(run_dir, f'turn{t}.jsonl'), watch, codex)
            if codex is not None:
                meta['thread_id'] = codex.get('thread')
            for where, snap in snaps.items():
                common.write_text(os.path.join(run_dir, f'turn{t}-{where}.diff'), snap.delta())
            if env.records_environ(meta['env']) and os.path.isdir(records):  # zero-base case: no project records, nothing to lint
                hstack = os.path.join(meta['env'], 'hstack')
                cli = os.path.join(hstack, 'bin', 'hstack')
                command = [cli, 'records'] if os.path.isfile(cli) else [os.path.join(hstack, 'records', 'records.py')]
                lint = subprocess.run([sys.executable, *command, 'lint', records], capture_output=True, text=True,
                                      env=env.child_environ(env.records_environ(meta['env'])))
                output = lint.stdout + lint.stderr
                if lint.returncode and not output.strip():
                    output = f'lint exited with code {lint.returncode}\n'
                output = output.replace(records, '<records>').replace(meta['env'], '<env>')
                common.write_text(os.path.join(run_dir, f'turn{t}-records-lint.txt'), output)
            meta['turns'].append(entry)
            login = login or login_turn
            print(f'[{label}] 턴 {t}/{len(case["turns"])} 끝 exit {entry["exit_code"]}{" 끊김" if entry["cut"] else ""}'
                  f'{" code 변경에서 멈춤" if entry.get("stopped") else ""}', flush=True)
            if entry.get('stopped'):
                break
            if entry['cut'] or entry['exit_code']:
                why = '시간 제한으로 끊김' if entry['cut'] else f'claude 종료 코드 {entry["exit_code"]}'
                problems.append(f'{label} 턴 {t}: {why}' + (f' ({entry["error"]})' if entry.get('error') else '') +
                                ('' if t == len(case['turns']) else f' → 남은 턴 {len(case["turns"]) - t}개 건너뜀'))
                break
    finally:
        common.write_json(os.path.join(run_dir, 'meta.json'), meta)
        shutil.rmtree(snap_root, ignore_errors=True)
        with contextlib.suppress(OSError):
            os.rmdir(os.path.dirname(snap_root))
        with contextlib.suppress(OSError):
            os.remove(os.path.join(LAST_PROMPT, sid))
        if not a.keep_env:
            shutil.rmtree(meta['env'], ignore_errors=True)
    return login


def sweep_dead_envs():
    """실행기가 죽어(멈춤, 강제 종료) 지우지 못하고 남은 환경 폴더를 지운다. 살아 있는 실행기의 것과 손으로 만든 것(owner 없음)은 둔다."""
    root = os.path.join(env.CACHE, 'envs')
    if not os.path.isdir(root):
        return
    for name in os.listdir(root):
        try:
            pid = common.read_json(os.path.join(root, name, 'meta.json')).get('owner_pid')
        except (OSError, ValueError):
            continue
        if not pid:
            continue
        try:
            os.kill(pid, 0)
        except ProcessLookupError:
            shutil.rmtree(os.path.join(root, name), ignore_errors=True)
        except PermissionError:
            pass


def main():
    sweep_dead_envs()
    p = argparse.ArgumentParser(prog='run.py')
    p.add_argument('cases', nargs='+', help='케이스 id(skills/change-hstack/eval/cases/<대상>/<id>) 또는 케이스 폴더 경로')
    p.add_argument('--runs', type=int, default=3)
    p.add_argument('--model', required=True)
    p.add_argument('--note', default='', help='왜 돌리나와 판정 기준(batch.json의 note). 결론·비용은 판정 뒤 result·cost에')
    p.add_argument('--agent', choices=('claude', 'codex'), default='claude', help='시험 대상(메인). codex는 평가 전용 Codex 로그인을 쓴다')
    p.add_argument('--effort', default='medium')
    p.add_argument('--basics', default='HEAD', help='git ref | worktree | none (env.py create에 그대로)')
    p.add_argument('--out', required=True)
    p.add_argument('--batch')
    p.add_argument('--turn-timeout', type=int, default=900)
    p.add_argument('--keep-env', action='store_true')
    p.add_argument('--parallel', type=int, default=4, help='동시에 돌릴 실행 수')
    a = p.parse_args()

    # 입구 검사: 아무것도 만들기 전에 막을 것을 모두 막는다.
    try:
        if a.runs < 1 or a.turn_timeout < 1 or a.parallel < 1:
            raise BadInput('--runs, --turn-timeout, --parallel은 1 이상이어야 한다')
        cases = []
        for arg in a.cases:
            case_dir = common.find_case_dir(arg)
            case = common.load_case(case_dir)
            fixture = load_fixture(case['fixture'], case['id'])
            if fixture.get('code', {}).get('repo') == 'self' and a.basics == 'none':
                raise BadInput('self 픽스처에는 --basics none을 쓸 수 없다: 시험할 hstack 판이 필요하다')
            if fixture.get('code', {}).get('repo') == 'self' and fixture.get('setup'):
                raise BadInput('self 픽스처는 이미지 setup을 지원하지 않는다')
            check_overlay(case_dir, case['id'])
            cases.append((case, case_dir, fixture))
        if len({c['id'] for c, _, _ in cases}) != len(cases):
            raise BadInput('같은 케이스를 두 번 줄 수 없다')
        sources = {c['id']: ensure_code(fx) for c, _, fx in cases}
        if a.agent == 'claude':
            env.token()
        images = {}
        for c, _, fx in cases:
            fx['image'] = env.fixture_image(fx, sources[c['id']])
            images[c['id']] = fx['image']
        runtime_environment = env.environment()
        runtime_environment['image'] = next(iter(images.values())) if len(set(images.values())) == 1 else images
        if a.basics in ('worktree', 'none'):
            basics_commit = a.basics
        else:
            basics_commit = env.git('rev-parse', '--verify', a.basics + '^{commit}').decode().strip()
        batch_name = a.batch or datetime.datetime.now().strftime('%Y%m%d-%H%M%S')
        batch = os.path.join(os.path.abspath(a.out), '.raw', batch_name)
        if os.path.exists(batch):
            raise BadInput(f'배치 폴더가 이미 있다: {batch}')
    except (BadInput, env.Refuse) as e:
        print(e, file=sys.stderr)
        return 1

    os.makedirs(batch)
    batch_json = {
        'name': batch_name, 'created': now(),
        'cases': [{'id': c['id'], 'sha256': common.sha256_file(os.path.join(d, 'case.json')),
                   'overlay_sha256': common.sha256_tree(os.path.join(d, 'overlay')), 'fixture': c['fixture'],
                   'fixture_records_sha256': common.sha256_tree(os.path.join(fx['dir'], 'records')),
                   'fixture_commit': fx.get('code', {}).get('commit')} for c, d, fx in cases],
        'runs': a.runs, 'model': a.model, 'effort': a.effort, 'basics': a.basics, 'basics_commit': basics_commit,
        'hstack_commit': env.git('rev-parse', 'HEAD').decode().strip(), 'environment': runtime_environment, 'agent': a.agent, 'note': a.note}
    common.write_json(os.path.join(batch, 'batch.json'), batch_json)
    for c, d, _ in cases:
        os.makedirs(os.path.join(batch, c['id']))
        shutil.copy(os.path.join(d, 'case.json'), os.path.join(batch, c['id'], 'case.json'))

    problems = []
    jobs = [(case, case_dir, fixture, n) for case, case_dir, fixture in cases for n in range(1, a.runs + 1)]
    with concurrent.futures.ThreadPoolExecutor(max_workers=a.parallel) as ex:
        futs = [ex.submit(execute_run, a, batch, c, d, fx, sources[c['id']], n, problems) for c, d, fx, n in jobs]
        login = any(f.result() for f in futs)
    print(f'배치 폴더: {batch}')
    if problems:
        print(f'실패·끊김 {len(problems)}건:', file=sys.stderr)
        for line in problems:
            print(f'  {line}', file=sys.stderr)
        return 1
    print(f'다음: python3 skills/change-hstack/eval/judge.py {batch}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
