"""hstack 평가용 격리 환경: 명령 하나로 만들고, 그 안에서 Claude를 띄운다.

  python3 skills/change-hstack/eval/env.py create <이름> [--basics <git ref>|worktree|none] [--code <폴더>]
  python3 skills/change-hstack/eval/env.py claude <이름> [-- <claude 인수>...]

환경 폴더를 같은 경로로 컨테이너에 연결하고 Claude를 일반 사용자로 실행한다.
인증은 평가 키 파일의 CLAUDE_CODE_OAUTH_TOKEN을 사용한다.
"""
import argparse
import contextlib
import datetime
import glob
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
EVAL = os.path.join(REPO, 'skills', 'change-hstack', 'eval')
STATE = os.path.abspath(os.path.expanduser(os.environ.get('HSTACK_EVAL_STATE') or os.path.join(os.environ.get('XDG_STATE_HOME') or '~/.local/state', 'hstack', 'eval')))
CACHE = os.path.abspath(os.path.expanduser(os.environ.get('HSTACK_EVAL_CACHE') or os.path.join(os.environ.get('XDG_CACHE_HOME') or '~/.cache', 'hstack', 'eval')))
INCLUDE = ['basics.md', 'always', 'how-we-work.md', 'README.md', 'DESIGN.md', 'docs', 'skills', 'hooks', 'agents', 'scripts', 'bin', 'records', '.claude-plugin']
API_KEY_ENV = ('ANTHROPIC_API_KEY', 'OPENAI_API_KEY')  # 자식에게 주면 claude -p가 구독 대신 API key로 돈다
SESSION_ENV = ('CLAUDECODE', 'CLAUDE_CODE_', 'CLAUDE_PID', 'CLAUDE_EFFORT')
IGNORE =shutil.ignore_patterns('.git', '__pycache__', '.DS_Store')


class Refuse(Exception):
    pass


def env_dir(name):
    return os.path.join(CACHE, 'envs', name)


def token():
    import judge
    value = judge.read_key('CLAUDE_CODE_OAUTH_TOKEN')
    if not value:
        raise Refuse(f"Claude 토큰이 없다: {judge.key_file_path()}\n  claude setup-token으로 토큰을 만들고 CLAUDE_CODE_OAUTH_TOKEN으로 저장하라.")
    return value


def container_image():
    recipe = os.path.join(EVAL, 'container')
    digest = hashlib.sha256()
    for name in ('Dockerfile', 'entry.sh'):
        with open(os.path.join(recipe, name), 'rb') as f:
            digest.update(name.encode() + b'\0' + f.read())
    tag = 'hstack-eval:' + digest.hexdigest()[:20]
    try:
        info = subprocess.run(['docker', 'info'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if info.returncode:
            raise Refuse('Docker가 실행되지 않았다. Docker Desktop을 시작하라.')
        check = subprocess.run(['docker', 'image', 'inspect', tag], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if check.returncode:
            build = subprocess.run(['docker', 'build', '-t', tag, recipe], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
            if build.returncode:
                raise Refuse('Docker 이미지 빌드 실패: ' + build.stderr[-2000:])
    except FileNotFoundError:
        raise Refuse('Docker가 없다. Docker Desktop을 설치하고 시작하라.')
    return tag


def fixture_image(fixture, src):
    """고정 코드와 setup으로 이미지를 만들고 완성된 태그만 재사용한다."""
    base = container_image()
    setup = fixture.get('setup', [])
    if not isinstance(setup, list) or any(not isinstance(cmd, str) for cmd in setup):
        raise Refuse('fixture setup은 셸 명령의 목록이어야 한다')
    if not setup:
        return base
    key = json.dumps([base, fixture['project'], fixture.get('code'), setup], sort_keys=True).encode()
    tag = 'hstack-eval-fixture:' + hashlib.sha256(key).hexdigest()[:20]
    if subprocess.run(['docker', 'image', 'inspect', tag], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0:
        return tag
    with tempfile.TemporaryDirectory(prefix='hstack-fixture-build-') as tmp:
        code = os.path.join(tmp, 'code')
        os.mkdir(code)
        if 'code' in fixture:
            archive = subprocess.run(['git', '-C', src, 'archive', fixture['code']['commit']], capture_output=True)
            if archive.returncode:
                raise Refuse('픽스처 코드 읽기 실패: ' + archive.stderr.decode(errors='replace')[-2000:])
            subprocess.run(['tar', '-x', '-C', code], input=archive.stdout, check=True)
        with open(os.path.join(tmp, 'Dockerfile'), 'w', encoding='utf-8') as f:
            f.write('FROM ' + base + '\nCOPY code /fixture-code\nWORKDIR /fixture-code\n')
            for command in setup:
                f.write('RUN ' + command.replace('\n', ' \\\n') + '\n')
        build = subprocess.run(['docker', 'build', '-t', tag, tmp], stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
        if build.returncode:
            raise Refuse('픽스처 이미지 빌드 실패: ' + build.stderr[-2000:])
    return tag


def environment():
    return {'image': container_image(), 'claude': '2.1.332', 'codex': '0.171.0'}


def git(*args):
    r = subprocess.run(['git', '-C', REPO, *args], capture_output=True)
    if r.returncode:
        raise Refuse(f"git {' '.join(args)} 실패: {r.stderr.decode(errors='replace').strip()}")
    return r.stdout


def rewrite_paths(root, new_root):
    """사본 안의 실제 저장소 경로를 사본 경로로 바꿔, 세션이 실제 기록을 건드리지 않게 한다."""
    for dirpath, _, files in os.walk(root):
        for f in files:
            p = os.path.join(dirpath, f)
            if os.path.islink(p):
                continue
            try:
                s = open(p, encoding='utf-8').read()
            except (UnicodeDecodeError, OSError):
                continue
            t = s.replace(REPO, new_root).replace('~/workspace/hstack', new_root)  # frozen baselines still name the old checkout
            if t != s:
                open(p, 'w', encoding='utf-8').write(t)


def blank_always_text(hs):
    """always-loaded 글을 비운다: 옛 판은 빈 basics.md, always/가 있는 새 판은 그 파일들을 비운다(훅은 빈 글을 싣는다)."""
    if os.path.isdir(os.path.join(hs, 'always')):
        for f in glob.glob(os.path.join(hs, 'always', '*.md')):
            open(f, 'w').close()
    else:
        open(os.path.join(hs, 'basics.md'), 'w').close()


def lay_hstack(hs, basics):
    """hstack 사본을 hs에 놓고 basics 해석 결과(커밋 id 또는 worktree/none)를 돌려준다."""
    os.makedirs(hs)
    if basics == 'worktree':
        for item in INCLUDE:
            src = os.path.join(REPO, item)
            if os.path.isdir(src):
                shutil.copytree(src, os.path.join(hs, item), ignore=IGNORE)
            elif os.path.isfile(src):
                shutil.copy(src, hs)
        resolved = 'worktree'
    else:
        ref = 'HEAD' if basics == 'none' else basics
        # agents/처럼 그 커밋에 없는 경로가 있으면 git archive가 통째로 실패하므로 있는 것만 넘긴다.
        present = set(git('ls-tree', '--name-only', ref).decode().split('\n'))
        archive = subprocess.run(['git', '-C', REPO, 'archive', ref, *[i for i in INCLUDE if i in present]],
                                 capture_output=True)
        if archive.returncode:
            raise Refuse(f'git archive {ref} 실패: {archive.stderr.decode(errors="replace").strip()}')
        subprocess.run(['tar', '-x', '-C', hs], input=archive.stdout, check=True)
        resolved = 'none' if basics == 'none' else git('rev-parse', ref).decode().strip()
    # The subject keeps the eval tools (a scene may ask it to run an eval) but must not read the eval's own cases;
    # older versions kept the eval at eval/ or skills/make-skill/eval/.
    for old in (('skills', 'change-hstack', 'eval'), ('skills', 'make-skill', 'eval'), ('eval',)):
        shutil.rmtree(os.path.join(hs, *old, 'cases'), ignore_errors=True)
    if basics == 'none':
        blank_always_text(hs)
    if not os.path.isfile(os.path.join(hs, 'records', 'records.py')):
        os.makedirs(os.path.join(hs, 'data', 'story-map'))
    return resolved


def read_json(path):
    if not os.path.exists(path):
        return {}
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def write_config(env, web=False):
    """환경마다 빈 CLAUDE.md와 동일한 설정을 둔다."""
    sd = os.path.join(env, 'claude-config')
    os.makedirs(sd, exist_ok=True)
    envs = os.path.join(CACHE, 'envs')
    sp = os.path.join(sd, 'settings.json')
    st = read_json(sp)
    # 지침 로드 기록은 그 환경 폴더(code 폴더의 위)에 남긴다. CLAUDE_PROJECT_DIR은 claude가 hook에 주는 code 폴더 경로다.
    log = '"$CLAUDE_PROJECT_DIR/../instructions-loaded.jsonl"'
    st['claudeMdExcludes'] = [os.path.expanduser('~/.claude/CLAUDE.md'), REPO + '/**']
    st.setdefault('hooks', {})['InstructionsLoaded'] = [
        {'hooks': [{'type': 'command', 'command': f'cat >> {log}; echo >> {log}'}]}]
    # 컨테이너가 파일과 네트워크를 격리한다. Linux 중첩 sandbox는 이미지에 없으므로
    # 켜 두면 셸과 InstructionsLoaded 훅이 실행되지 않는다.
    st['sandbox'] = {'enabled': False}
    st.setdefault('permissions', {})['allow'] = [f'Edit(/{envs}/**)', 'Bash(*)']
    if web:
        st['permissions']['allow'] += ['WebSearch', 'WebFetch']
    for path, text in ((os.path.join(sd, 'CLAUDE.md'), ''), (sp, json.dumps(st, indent=2, ensure_ascii=False))):
        if os.path.exists(path) and open(path, encoding='utf-8').read() == text:
            continue
        tmp = f'{path}.{os.getpid()}.tmp'
        with open(tmp, 'w', encoding='utf-8') as f:
            f.write(text)
        os.replace(tmp, path)


def commands(name):
    me = f'python3 {os.path.join(EVAL, "env.py")}'
    return (f'  한 턴:   {me} claude {name} -- -p "<프롬프트>"\n'
            f'  대화형: {me} claude {name}')


def create(a):
    # 입구 검사: 아무것도 지우기 전에 막을 것을 모두 막는다.
    if not a.name or '/' in a.name or a.name.startswith('.'):
        raise Refuse(f'환경 이름이 올바르지 않다: {a.name!r}')
    if a.code and not os.path.isdir(a.code):
        raise Refuse(f'--code 폴더가 없다: {a.code}')
    if a.basics not in ('worktree', 'none'):
        git('rev-parse', '--verify', a.basics + '^{commit}')

    env = env_dir(a.name)
    shutil.rmtree(env, ignore_errors=True)
    os.makedirs(env)
    hs = os.path.join(env, 'hstack')
    resolved = lay_hstack(hs, a.basics)
    if os.path.isfile(os.path.join(hs, 'records', 'records.py')):
        os.makedirs(os.path.join(env, 'records'))
    rewrite_paths(hs, hs)
    # --plugin-dir 폴더는 Claude Code가 쓰기를 막는다. 플러그인(설치본)과 기록 폴더를 가른다.
    self_fixture = getattr(a, 'self_fixture', False)
    # The plugin is the installed copy (Claude Code does not let the main edit plugin files); for a self fixture the
    # hstack copy beside it is the source the main changes, at the same version, as in real use.
    shutil.copytree(hs, os.path.join(env, 'plugin'), ignore=shutil.ignore_patterns('data'))
    # code 폴더 이름은 hstack이 기록을 찾는 프로젝트 이름(project-id.sh: 저장소 폴더 이름)과 같아야 한다.
    code_dir = getattr(a, 'code_dir', None) or 'work'
    work = os.path.join(env, code_dir)
    if self_fixture:
        pass  # hstack 사본이 곧 코드 폴더다
    elif a.code:
        shutil.copytree(a.code, work, symlinks=True)
    else:
        os.makedirs(work)
    os.makedirs(os.path.join(env, 'tmp'))
    # always/가 있는 판은 basics.md가 없다: 지침은 플러그인의 SessionStart 훅이 싣고 CLAUDE.md는 비운다.
    basics_md = os.path.join(hs, 'basics.md')
    if os.path.exists(basics_md):
        shutil.copy(basics_md, os.path.join(env, 'CLAUDE.md'))
    else:
        open(os.path.join(env, 'CLAUDE.md'), 'w').close()
    web = getattr(a, 'web', False)
    write_config(env, web)
    meta = {'name': a.name, 'basics': a.basics, 'commit': resolved, 'code_dir': code_dir,
            'web': web,
            'owner_pid': getattr(a, 'owner_pid', None),
            'created': datetime.datetime.now().astimezone().isoformat(timespec='seconds')}
    with open(os.path.join(env, 'meta.json'), 'w', encoding='utf-8') as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)
    print(f'환경 {a.name} 만듦 (basics {a.basics} → {resolved})\n{commands(a.name)}')
    return 0


def launch(name, args):
    """환경 안에서 claude를 띄울 명령·환경 변수·작업 폴더·설정 폴더를 돌려준다(run.py도 같은 방식으로 띄운다)."""
    env = env_dir(name)
    meta_path = os.path.join(env, 'meta.json')
    if not os.path.exists(meta_path):
        raise Refuse(f'환경이 없다: {env}\n  먼저 env.py create {name}을 실행하라.')
    meta = read_json(meta_path)
    auth = token()
    image = meta.get('image') or container_image()
    cwd = os.path.join(env, meta.get('code_dir', 'work'))
    values = {'CLAUDE_CODE_OAUTH_TOKEN': auth, 'CLAUDE_CONFIG_DIR': os.path.join(env, 'claude-config'),
              'TMPDIR': os.path.join(env, 'tmp'), **records_environ(env), **hub_environ(env)}
    if meta.get('web'):
        values['HSTACK_EVAL_WEB'] = '1'
    cmd = ['docker', 'run', '--rm', '--cap-add=NET_ADMIN', '-v', f'{env}:{env}', '-w', cwd]
    if sys.stdin.isatty() and '-p' not in args and '--print' not in args:
        cmd += ['-it']
    for key in values:
        cmd += ['-e', key]
    cmd += [image, 'claude', '--plugin-dir', os.path.join(env, 'plugin'), '--add-dir', os.path.join(env, 'hstack'), *args]
    if 'stream-json' in args and '--include-hook-events' not in args:
        cmd.append('--include-hook-events')
    return cmd, child_environ(values), cwd, os.path.join(env, 'claude-config')


CODEX_SLOT = os.path.join(STATE, 'codex-slot')  # 평가 전용 Codex 로그인


def make_codex_home(name):
    """환경별 Codex 설정과 플러그인을 만들고 로그인은 평가 슬롯에 둔다."""
    env = env_dir(name)
    home = os.path.join(env, 'codex-home')
    meta = read_json(os.path.join(env, 'meta.json'))
    auth = os.path.join(CODEX_SLOT, 'auth.json')
    if not os.path.exists(auth):
        raise Refuse(f'평가 전용 Codex 로그인이 없다. 한 번 로그인한다:\n  CODEX_HOME={CODEX_SLOT} codex login')
    os.makedirs(home)
    hs = os.path.join(env, 'hstack')
    basics_md = os.path.join(hs, 'basics.md')
    if os.path.exists(basics_md):
        shutil.copy(basics_md, os.path.join(home, 'AGENTS.md'))
    q = json.dumps
    with open(os.path.join(home, 'config.toml'), 'w', encoding='utf-8') as f:
        f.write(f"""sandbox_mode = "workspace-write"
approval_policy = "never"

[sandbox_workspace_write]
writable_roots = [{q(hs)}, {q(os.path.join(env, 'records'))}, {q(os.path.join(env, 'tmp'))}, {q(os.path.join(env, 'code-git', meta.get('code_dir', 'work'), 'repo.git'))}]

[marketplaces.hstack]
source_type = "local"
source = {q(hs)}

[plugins."hstack@hstack"]
enabled = true

[features]
hooks = true
# 계정에 연결된 앱(GitHub, Gmail 등)을 끈다. 켜 두면 시험 대상이 실제 바깥 저장소에 issue를 올리려 한다
apps = false
""")
    remind = os.path.join(hs, 'hooks', 'remind.sh')
    hooks = {'hooks': {'UserPromptSubmit': [{'hooks': [{'type': 'command', 'command': f"bash '{remind}'", 'timeout': 10}]}]}}
    # always/가 있는 판: 그 판 hooks.json의 SessionStart 훅을 가져온다. Codex는 ${CLAUDE_PLUGIN_ROOT}를 풀지 않아 이 환경의 hstack 경로를 넣는다.
    theirs = read_json(os.path.join(hs, 'hooks', 'hooks.json')).get('hooks', {}).get('SessionStart')
    if theirs and os.path.isdir(os.path.join(hs, 'always')):
        hooks['hooks']['SessionStart'] = json.loads(json.dumps(theirs).replace('${CLAUDE_PLUGIN_ROOT}', hs))
    stop = read_json(os.path.join(hs, 'hooks', 'hooks.json')).get('hooks', {}).get('Stop')
    if stop:
        hooks['hooks']['Stop'] = json.loads(json.dumps(stop).replace('${CLAUDE_PLUGIN_ROOT}', hs))
    with open(os.path.join(home, 'hooks.json'), 'w', encoding='utf-8') as f:
        json.dump(hooks, f, indent=2)
    image = container_image()
    r = subprocess.run(['docker', 'run', '--rm', '--cap-add=NET_ADMIN', '-v', f'{env}:{env}',
                        '-e', 'CODEX_HOME', image, 'codex', 'plugin', 'add', 'hstack@hstack', '--json'],
                       capture_output=True, text=True, env=child_environ({'CODEX_HOME': home}))
    if r.returncode:
        raise Refuse(f'Codex에 hstack 플러그인을 설치하지 못했다: {r.stderr.strip()[-400:]}')
    return home


def launch_codex(name, prompt, model, effort, thread=None):
    """환경 안에서 codex exec(첫 턴) 또는 codex exec resume(다음 턴)을 띄울 명령·환경 변수·작업 폴더."""
    env = env_dir(name)
    meta = read_json(os.path.join(env, 'meta.json'))
    home = os.path.join(env, 'codex-home')
    cwd = os.path.join(env, meta.get('code_dir', 'work'))
    values = {'CODEX_HOME': CODEX_SLOT, 'TMPDIR': os.path.join(env, 'tmp'), **records_environ(env), **hub_environ(env)}
    if meta.get('web'):
        values['HSTACK_EVAL_WEB'] = '1'
    cmd = ['docker', 'run', '--rm', '--cap-add=NET_ADMIN', '-v', f'{env}:{env}',
           '-v', f'{CODEX_SLOT}:{CODEX_SLOT}', '-w', cwd]
    # 설정과 대화는 환경별로 유지하고 auth.json은 슬롯의 원본을 사용한다.
    items = ['config.toml', 'hooks.json', 'plugins', 'sessions']
    if os.path.exists(os.path.join(home, 'AGENTS.md')):
        items.append('AGENTS.md')
    for item in items:
        source = os.path.join(home, item)
        target = os.path.join(CODEX_SLOT, item)
        if item in ('plugins', 'sessions'):
            os.makedirs(source, exist_ok=True)
            os.makedirs(target, exist_ok=True)
        elif not os.path.exists(target):
            open(target, 'a').close()
        cmd += ['-v', f'{source}:{target}']
    for key in values:
        cmd += ['-e', key]
    cmd += [meta.get('image') or container_image(), 'codex', 'exec', *(['resume', thread] if thread else []), '--json', '--dangerously-bypass-hook-trust',
           '--dangerously-bypass-approvals-and-sandbox',
           '--skip-git-repo-check', '-m', model, '-c', f'model_reasoning_effort="{effort}"', prompt]
    return cmd, child_environ(values), cwd


def records_environ(env):
    if os.path.isfile(os.path.join(env, 'hstack', 'records', 'records.py')):
        return {'HSTACK_RECORDS': os.path.join(env, 'records')}
    return {}


def hub_environ(env):
    """Where the hub is, so the container starts it before the session, as a person's always-on hub would be."""
    hub = os.path.join(env, 'plugin', 'skills', 'browser-explain', 'scripts', 'hub.mjs')
    return {'HSTACK_EVAL_HUB': hub} if os.path.isfile(hub) else {}


def child_environ(extra=None):
    """부모가 Claude 세션이면 CLAUDE_CODE_SAFE_MODE 등이 상속돼 자식의 플러그인·훅을 꺼 버린다. 세션 변수와 API key 변수는 걸러 낸다."""
    inherited = {k: v for k, v in os.environ.items() if not k.startswith(SESSION_ENV) and k not in (*API_KEY_ENV, 'HSTACK_RECORDS')}
    return {**inherited, **{k: v for k, v in (extra or {}).items() if k not in API_KEY_ENV}}


def claude(name, args):
    cmd, child_env, cwd, config = launch(name, args)
    if '-p' not in args and '--print' not in args:
        return subprocess.run(cmd, cwd=cwd, env=child_env).returncode
    r = subprocess.run(cmd, cwd=cwd, env=child_env, stdin=subprocess.DEVNULL, capture_output=True, text=True)
    sys.stdout.write(r.stdout)
    sys.stderr.write(r.stderr)
    return r.returncode


def main():
    argv = sys.argv[1:]
    rest = []
    if '--' in argv:
        i = argv.index('--')
        argv, rest = argv[:i], argv[i + 1:]
    p = argparse.ArgumentParser(prog='env.py')
    sub = p.add_subparsers(dest='cmd', required=True)
    c = sub.add_parser('create')
    c.add_argument('name')
    c.add_argument('--basics', default='HEAD', help='git ref | worktree | none')
    c.add_argument('--code')
    k = sub.add_parser('claude')
    k.add_argument('name')
    a = p.parse_args(argv)
    try:
        return create(a) if a.cmd == 'create' else claude(a.name, rest)
    except Refuse as e:
        print(e, file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
