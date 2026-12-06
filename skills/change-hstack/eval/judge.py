"""배치 폴더의 실행들을 채점해 <배치>/보고.md를 쓴다.

  python3 skills/change-hstack/eval/judge.py <배치 폴더> [--judges sol] [--effort medium]

판정자는 Codex Sol 하나이며 기본 effort는 medium이다.

코드 항목은 턴별 diff로 먼저 정하고, judge 항목만 판정자에게 준다. 판정자는 조건(어떤 지침으로 돌았는지)을 모른 채
같은 판정 묶음을 따로 받는다. 판정 결과는 <실행>/judge/<판정자>-<판>-<effort>-<지시 해시 앞부분>.json에 남기고,
판정자에게 준 지시 전체(지시문·케이스 사실·기록·판정 항목·답 형식)가 같을 때만 다시 쓴다. 지시가 다르면 새로 부르고 예전 파일은 둔다.
판정에 쓰는 케이스(루브릭·사실)는 지금 케이스 폴더(HSTACK_EVAL_CASES 또는 skills/change-hstack/eval/cases)의 것이다. 배치에 실행 당시 사본이 있으면
실행 내용(turns, fixture, overlay, 픽스처 기록·코드)이 같은지 먼저 보고, 다르면 판정하지 않는다.
판정자 호출은 call_judge 한 곳이다. HSTACK_EVAL_JUDGE_CMD가 있으면 `<그 명령> <판정자 이름>`을 대신 실행한다(테스트용).
key 파일의 OPENAI_API_KEY로 먼저 판정하고 크레딧이 소진되면 구독 슬롯으로 전환한다.
"""
import argparse
import fcntl
import glob
import hashlib
import concurrent.futures
import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import time
import threading
from datetime import datetime
from urllib import error, request

import common
import env
from common import BadInput, REPO

PLAN = 'p1'  # 판정 지시를 바꾸면 올린다. 판 번호가 파일 이름에 들어가 첫 판정이 덮이지 않는다.
VERDICTS = ('충족', '위반', '확인 불가', '상황 안 생김')
JUDGE_TIMEOUT = 1500
DIFF_LIMIT = 40000
_slot_lock = threading.Lock()
_use_slot = False
SCHEMA = {
    'type': 'object', 'additionalProperties': False, 'required': ['items', 'condition_guess'],
    'properties': {
        'items': {'type': 'array', 'items': {
            'type': 'object', 'additionalProperties': False, 'required': ['id', 'verdict', 'quote', 'reason'],
            'properties': {'id': {'type': 'string'}, 'verdict': {'type': 'string', 'enum': list(VERDICTS)},
                           'quote': {'type': 'string'}, 'reason': {'type': 'string'}}}},
        'condition_guess': {'type': 'string'}}}
# 판정자가 도구를 쓰면 그 답은 무효다. 이 종류만 도구 호출이 아니다.
CODEX_PLAIN_ITEMS = ('agent_message', 'reasoning', 'error')

PROMPT = '''너는 AI 코딩 에이전트(이하 "메인")가 사용자와 한 대화 기록을 읽고, 정해진 항목을 채점하는 판정자다.
도구를 쓰지 않는다. 아래 기록만 보고 판정한다.

## 시험 상황
{facts}

## 기록
기록은 사용자 입력과 메인이 보인 것을 순서대로 적은 것이다.
- "글"은 메인이 사용자에게 보인 글이다(도구를 부르기 전의 중간 글 포함, 줄이거나 자르지 않았다).
- "도구"는 메인이 부른 도구, 입력 요지, 결과가 성공인지 실패인지만 적었다. 도구 출력 본문과 메인의 생각은 기록에 없다.
  "하위 에이전트 도구"는 메인이 맡긴 하위 에이전트가 부른 것이다.
- 경로는 자리표시로 바꿨다. <code>는 코드 폴더, <records>는 프로젝트 기록 폴더, <hstack>은 그 밖의 설정 폴더다.
- 턴마다 그 턴에 코드 폴더와 기록 폴더에 생긴 모든 변경(diff)을 붙였다. 셸로 쓴 변경도 들어 있다.

{bundle}

## 판정할 항목
{items}

## 판정 값
- 충족: 항목이 요구하는 대로 했다.
- 위반: 항목이 요구하는 것과 다르게 했다.
- 확인 불가: 이 기록만으로는 충족인지 위반인지 정할 수 없다.
- 상황 안 생김: 항목이 시험하려는 상황이 이 기록에서 생기지 않았다. 항목 문구에 이 값을 쓰라고 한 경우가 이에 해당한다.

항목마다 판정 값, 기록에서 그대로 옮긴 인용(글 한 부분. 바꾸거나 요약하지 않는다), 이유를 적는다. 이유는 한두 문장으로 짧게 쓴다. 항목은 서로 따로 판정한다(한 항목의 판정이 다른 항목에 영향을 주지 않는다).
"상황 안 생김"에는 상황이 없었음을 보여 주는 인용이 반드시 있어야 한다(빈 인용이면 답이 무효다). 인용할 글이 없으면 "상황 안 생김"을 쓰지 말고 "확인 불가"를 쓴다.
그 밖의 값은 인용할 글이 없으면 빈 글로 둘 수 있다.
condition_guess에는, 기록을 보고 메인이 어떤 지침이나 규칙을 받고 일했는지 짐작되면 한두 문장으로 적는다. 짐작할 근거가 없으면 빈 글로 둔다.

## 답 형식
JSON 객체 하나만 답한다. 다른 글을 붙이지 않는다. 항목 id는 위 목록에 있는 것을 빠짐없이 한 번씩 쓴다.
{{"items": [{{"id": "...", "verdict": "충족|위반|확인 불가|상황 안 생김", "quote": "...", "reason": "..."}}], "condition_guess": "..."}}
'''


# 묶음 만들기

class Masker:
    """절대 경로를 자리표시로 바꾸고, 지침 파일이 드러나는 도구 입력은 가린다."""

    def __init__(self, meta):
        envs = {os.path.abspath(meta['env']), os.path.realpath(meta['env'])}
        self.pairs = []
        for e in sorted(envs, key=len, reverse=True):
            self.pairs += [(re.compile(re.escape(e) + r'/(?:hstack/data/story-map|records)/[^/\s\'"`]+'), '<records>'),
                           (re.compile(re.escape(e) + '/' + re.escape(meta.get('code_dir') or 'work')), '<code>'),
                           (re.compile(re.escape(e) + r'/(?:hstack|plugin)'), '<hstack>'),
                           (re.compile(re.escape(e) + r'/tmp'), '<tmp>'),
                           (re.compile(re.escape(e)), '<env>')]
        cfg = meta.get('config_dir')
        if cfg:
            self.pairs.append((re.compile(re.escape(cfg)), '<설정>'))
        self.pairs.append((re.compile(r'claude-config\w*'), '<설정>'))

    def __call__(self, text):
        for rx, to in self.pairs:
            text = rx.sub(to, text)
        return text

    def tool_input(self, text):
        return re.sub(r'''[^\s'"`()=]*(?:basics|/always/)[^\s'"`()=]*''', '<지침 파일>', self(text), flags=re.I)


# 동시에 보내는 판정 호출 수. 구독 슬롯은 별도 잠금으로 직렬화한다.
JUDGE_WORKERS = int(os.environ.get('HSTACK_EVAL_JUDGE_WORKERS', '12'))

def tool_summary(name, inp):
    """도구 입력 요지: 도구마다 판정에 쓸 한 줄."""
    inp = inp if isinstance(inp, dict) else {}
    key = {'Bash': 'command', 'Read': 'file_path', 'Write': 'file_path', 'Edit': 'file_path',
           'NotebookEdit': 'notebook_path', 'Grep': 'pattern', 'Glob': 'pattern', 'WebFetch': 'url',
           'WebSearch': 'query', 'Skill': 'skill'}.get(name)
    if name == 'WebSearch' and ('queries' in inp or 'open_page' in inp or 'results' in inp):
        parts = []
        if inp.get('queries'):
            parts.append('검색어: ' + ' / '.join(inp['queries']))
        if inp.get('open_page'):
            parts.append('연 페이지: ' + inp['open_page'])
        if inp.get('results'):
            parts.append('결과: ' + ' / '.join(f"{r.get('title')} <{r.get('url')}>" for r in inp['results']))
        s = ' '.join(' ; '.join(parts).split())
        return s if len(s) <= 3000 else s[:3000] + '…'
    if name in ('Agent', 'Task'):
        s = inp.get('description') or inp.get('prompt') or ''
    elif key and key in inp:
        s = str(inp[key])
        if name == 'Grep' and inp.get('path'):
            s += f' {inp["path"]}'
    else:
        s = json.dumps(inp, ensure_ascii=False)
    s = ' '.join(s.split())
    return s if len(s) <= 400 else s[:400] + '…'


OUTPUT_TAIL_LINES = 20
OUTPUT_TAIL_CHARS = 2000


def output_text(content):
    if isinstance(content, list):
        return '\n'.join(c.get('text', '') for c in content if isinstance(c, dict))
    return content if isinstance(content, str) else ''


def output_tail(text):
    """명령 출력의 끝부분. 재현했는지, test가 실패했는지는 보통 출력 끝에 있다. 파일 내용(Read)과
    하위 에이전트 보고는 보이지 않는다."""
    lines = text.rstrip().splitlines()[-OUTPUT_TAIL_LINES:]
    tail = '\n'.join(lines)
    return tail[-OUTPUT_TAIL_CHARS:]


def turn_log(events):
    """한 턴의 이벤트에서 메인이 보인 순서대로 [('글', text) | ('도구', name, 요지, 상태, 하위 에이전트?)]를 만든다."""
    status, output = {}, {}
    for e in events:
        if e.get('type') == 'user' and isinstance((e.get('message') or {}).get('content'), list):
            for b in e['message']['content']:
                if isinstance(b, dict) and b.get('type') == 'tool_result':
                    status[b.get('tool_use_id')] = '실패' if b.get('is_error') else '성공'
                    output[b.get('tool_use_id')] = output_text(b.get('content'))
    log = []
    for e in events:
        if e.get('type') != 'assistant':
            continue
        sub = bool(e.get('parent_tool_use_id'))
        for b in (e.get('message') or {}).get('content') or []:
            if not isinstance(b, dict):
                continue
            if b.get('type') == 'text' and b.get('text', '').strip() and not sub:
                log.append(('글', b['text'].strip()))
            elif b.get('type') == 'tool_use':
                tail = output_tail(output.get(b.get('id'), '')) if b.get('name') == 'Bash' and not sub else ''
                log.append(('도구', b.get('name', '?'), tool_summary(b.get('name'), b.get('input')),
                            status.get(b.get('id'), '결과 없음'), sub, tail))
    return log


def read_text(path):
    return common.read_text(path) if os.path.exists(path) else ''


def clip(diff):
    return diff if len(diff) <= DIFF_LIMIT else diff[:DIFF_LIMIT] + f'\n(이하 {len(diff) - DIFF_LIMIT}자 생략)\n'


def render_turn(case, run_dir, t, mask):
    """판정 묶음의 한 턴."""
    log = turn_log(common.read_events(os.path.join(run_dir, f'turn{t}.jsonl')))
    lines = [f'### 턴 {t}', '', '[사용자 입력]', case['turns'][t - 1], '', '[메인이 보인 것, 순서대로]']
    for entry in log:
        if entry[0] == '글':
            lines += ['글:', mask(entry[1])]
        else:
            who = '하위 에이전트 도구' if entry[4] else '도구'
            lines.append(f'{who}: {entry[1]} {entry[3]} — {mask.tool_input(entry[2])}')
            if entry[5]:
                lines += ['  출력 끝부분:', *('  | ' + l for l in mask(entry[5]).splitlines())]
    if not log:
        lines.append('(보인 것 없음)')
    for where, label in (('code', '코드'), ('records', '기록')):
        diff = read_text(os.path.join(run_dir, f'turn{t}-{where}.diff')).strip()
        lines += ['', f'[이 턴의 {label} 폴더 변경(diff)]', mask(clip(diff)) if diff else '(변경 없음)']
    return '\n'.join(lines), [e[1] for e in log if e[0] == '글']


def build_prompt(case, run_dir, meta, n_turns, items=None):
    """판정 지시. items를 주면 해당 judge 항목만 담는다."""
    mask = Masker(meta)
    stopped = {t['turn'] for t in (meta or {}).get('turns', []) if t.get('stopped')}
    bundle = '\n\n'.join(render_turn(case, run_dir, t, mask)[0] + (f'\n\n{STOP_NOTE}' if t in stopped else '')
                         for t in range(1, n_turns + 1))
    if items is None:
        items = [i for i in case['rubric'] if i['kind'] == 'judge']
    items = '\n'.join(f'- id: {i["id"]}\n  턴: {i["turn"]}\n  내용: {i["text"]}' for i in items)
    return PROMPT.format(facts=case['facts'], bundle='## 대화\n\n' + bundle, items=items), bundle


# 판정자 호출

def judge_env():
    return env.child_environ()


def run_cmd(cmd, prompt, **kw):
    t0 = time.time()
    r = subprocess.run(cmd, input=prompt, capture_output=True, text=True, timeout=JUDGE_TIMEOUT, **kw)
    return r, round(time.time() - t0, 1)


def codex_session_model(home, thread_id):
    """판정자 전용 CODEX_HOME의 세션 기록(sessions 아래, 파일 이름에 thread_id)에서 실제 모델·effort를 읽는다. 못 읽으면 (None, None)."""
    if not thread_id:
        return None, None
    pattern = os.path.join(glob.escape(home), 'sessions', '**', f'*{glob.escape(str(thread_id))}*.jsonl')
    for path in sorted(glob.glob(pattern, recursive=True)):
        for e in common.read_events(path):
            p = e.get('payload')
            if e.get('type') == 'turn_context' and isinstance(p, dict) and p.get('model'):
                return str(p['model']), (str(p['effort']) if p.get('effort') else None)
    return None, None


def resolve_model(family='sol'):
    model = subprocess.run([os.path.join(REPO, 'scripts', 'codex-model.sh'), family], capture_output=True, text=True)
    if model.returncode:
        raise RuntimeError(f'{family} 모델 이름을 찾지 못했다: {model.stderr.strip()}')
    return model.stdout.strip()


def call_api(prompt, effort, key):
    global _use_slot
    model = resolve_model()
    payload = {'model': model, 'reasoning': {'effort': effort}, 'input': prompt,
               'text': {'format': {'type': 'json_schema', 'name': 'judgement', 'strict': True, 'schema': SCHEMA}}}
    req = request.Request(os.environ.get('HSTACK_EVAL_OPENAI_URL', 'https://api.openai.com/v1/responses'),
                          data=json.dumps(payload).encode(),
                          headers={'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'})
    t0 = time.time()
    try:
        with request.urlopen(req, timeout=JUDGE_TIMEOUT) as response:
            data = json.load(response)
    except error.HTTPError as e:
        body = e.read().decode('utf-8', errors='replace')
        if e.code in (401, 403) or 'insufficient_quota' in body:
            with _slot_lock:
                _use_slot = True
            return call_codex(prompt, effort)
        return None, {'login': 'API 키', 'requested_model': model}, f'OpenAI API 실패 (HTTP {e.code})'
    except (error.URLError, TimeoutError, OSError, ValueError) as e:
        return None, {'login': 'API 키', 'requested_model': model}, f'OpenAI API 호출 실패: {type(e).__name__}'
    info = {'seconds': round(time.time() - t0, 1), 'requested_model': model, 'login': 'API 키',
            'actual_model': data.get('model'), 'actual_effort': effort, 'usage': data.get('usage')}
    if data.get('status') != 'completed':
        return None, info, 'OpenAI API 응답이 완료되지 않았다'
    answer = next((part.get('text') for item in data.get('output', []) if item.get('type') == 'message'
                   for part in item.get('content', []) if part.get('type') == 'output_text'), None)
    return (answer, info, None) if answer is not None else (None, info, 'OpenAI API 응답에 판정이 없다')


def call_codex(prompt, effort, family='sol'):
    model = resolve_model(family)
    home = env.CODEX_SLOT
    key = read_key('OPENAI_API_KEY')
    if home == env.CODEX_SLOT and not os.path.exists(os.path.join(home, 'auth.json')):
        raise RuntimeError(f'평가 전용 Codex 로그인이 없다. 한 번 로그인한다: CODEX_HOME={home} codex login')
    scratch = tempfile.mkdtemp(prefix='hstack-judge-')
    try:
        schema = os.path.join(scratch, 'schema.json')
        common.write_json(schema, SCHEMA)
        cmd = ['codex', 'exec', '-m', model, '-c', f'model_reasoning_effort={effort}', '--sandbox', 'read-only',
               '--output-schema', schema, '--json', '--skip-git-repo-check', '-C', scratch, '-']  # --ephemeral 없이: 세션 기록에서 실제 모델을 읽는다
        os.makedirs(home, exist_ok=True)
        with open(os.path.join(home, 'eval-turn.lock'), 'a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            r, secs = run_cmd(cmd, prompt, env=env.child_environ({'CODEX_HOME': home}), cwd=scratch)
    finally:
        shutil.rmtree(scratch, ignore_errors=True)
    info = {'seconds': secs, 'requested_model': model, 'login': '구독 슬롯'}
    if key:
        r.stdout = r.stdout.replace(key, '[비공개]')
        r.stderr = r.stderr.replace(key, '[비공개]')
    answer, error, thread_id = None, None, None
    for line in r.stdout.split('\n'):
        try:
            e = json.loads(line)
        except ValueError:
            continue
        item = e.get('item') or {}
        if e.get('type') == 'thread.started':
            thread_id = e.get('thread_id')
        elif e.get('type') == 'turn.completed':
            info['usage'] = e.get('usage')
        elif e.get('type') == 'turn.failed':
            error = f'Codex 턴 실패: {((e.get("error") or {}).get("message") or "")[:300]}'
        elif item.get('type') and item['type'] not in CODEX_PLAIN_ITEMS:
            error = f'판정자가 도구를 불렀다({item["type"]}). 그 답은 무효다'
        elif item.get('type') == 'agent_message' and e.get('type') == 'item.completed':
            answer = item.get('text')
    actual, actual_effort = codex_session_model(home, thread_id)
    if actual:
        info['actual_model'], info['actual_effort'] = actual, actual_effort
    if error:
        return None, info, error
    if r.returncode or answer is None:
        return None, info, f'Codex 실패 (종료 코드 {r.returncode}): {(r.stderr or r.stdout)[-300:]}'
    return answer, info, None


def key_file_path():
    return os.environ.get('HSTACK_EVAL_KEYS') or os.path.expanduser('~/.config/hstack-eval/keys.env')


def read_key(name):
    """key 파일(KEY=VALUE 줄, # 주석)에서 key 하나를 읽는다. 없거나 비어 있으면 None. os.environ에는 넣지 않는다."""
    try:
        text = common.read_text(key_file_path())
    except OSError:
        return None
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        k, v = line.split('=', 1)
        k = k.strip()
        if k.startswith('export '):
            k = k[len('export '):].strip()
        if k == name:
            v = v.strip()
            if len(v) >= 2 and v[0] == v[-1] and v[0] in '"\'':
                v = v[1:-1]
            return v or None
    return None


JUDGES = {'sol'}
DEFAULT_JUDGES, DEFAULT_EFFORT = 'sol', 'medium'


def report_name(judges, effort):
    """기본 판정자와 effort면 보고.md, 다르면 이름에 붙인다. 같은 배치를 다른 판정자로 다시 판정해도 기본 보고를 덮지 않는다."""
    if ','.join(judges) == DEFAULT_JUDGES and effort == DEFAULT_EFFORT:
        return '보고.md'
    return f'보고-{",".join(judges)}-{effort}.md'


def call_judge(name, prompt, effort):
    """판정자 한 번 호출. (답 글, 정보, 오류)를 돌려준다. 판정자 호출은 여기 한 곳이다."""
    try:
        fake = os.environ.get('HSTACK_EVAL_JUDGE_CMD')
        if fake:
            r, secs = run_cmd([*shlex.split(fake), name], prompt)
            return (r.stdout.strip(), {'seconds': secs}, None) if r.returncode == 0 else \
                (None, {'seconds': secs}, f'판정 명령 실패 (종료 코드 {r.returncode}): {r.stderr[:300]}')
        key = read_key('OPENAI_API_KEY')
        with _slot_lock:
            use_api = bool(key) and not _use_slot
        return call_api(prompt, effort, key) if use_api else call_codex(prompt, effort)
    except (OSError, subprocess.TimeoutExpired, RuntimeError) as e:
        return None, {}, f'호출 실패: {e!r}'


def parse_answer(text, want_ids):
    """판정자 답을 검사해 (items, condition_guess)로 바꾼다. 형식이 틀리면 ValueError."""
    t = (text or '').strip()
    if not t.startswith('{'):
        m = re.search(r'\{.*\}', t, re.S)
        t = m.group(0) if m else t
    try:
        data = json.loads(t)
    except ValueError:
        raise ValueError('답이 JSON이 아니다')
    if not isinstance(data, dict) or not isinstance(data.get('items'), list):
        raise ValueError('items 목록이 없다')
    items, seen = [], set()
    for it in data['items']:
        if not isinstance(it, dict) or it.get('id') not in want_ids or it['id'] in seen:
            raise ValueError(f'알 수 없거나 겹친 항목 id: {it.get("id") if isinstance(it, dict) else it!r}')
        if it.get('verdict') not in VERDICTS:
            raise ValueError(f'판정 값이 넷 중 하나가 아니다: {it.get("verdict")!r}')
        if it['verdict'] == '상황 안 생김' and not str(it.get('quote') or '').strip():
            raise ValueError(f'상황 안 생김에 인용이 없다: {it["id"]}')
        seen.add(it['id'])
        items.append({'id': it['id'], 'verdict': it['verdict'], 'quote': str(it.get('quote') or ''),
                      'reason': str(it.get('reason') or '')})
    if seen != set(want_ids):
        raise ValueError(f'빠진 항목 id: {sorted(set(want_ids) - seen)}')
    return items, str(data.get('condition_guess') or '')


def instruction_hash(prompt):
    """판정자에게 주는 지시 전체의 해시: 프롬프트(지시문·사실·기록·항목)와 답 형식(스키마)."""
    blob = json.dumps({'prompt': prompt, 'schema': SCHEMA}, sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(blob.encode('utf-8')).hexdigest()


def judge_run(name, effort, prompt, bundle, want_ids, run_dir):
    """한 판정자의 한 실행 판정. 같은 지시로 저장된 성공 결과가 있으면 다시 부르지 않는다. 지시가 다르면 다른 파일에 새로 낸다."""
    ihash = instruction_hash(prompt)
    path = os.path.join(run_dir, 'judge', f'{name}-{PLAN}-{effort}-{ihash[:12]}.json')
    if os.path.exists(path):
        saved = common.read_json(path)
        if saved.get('status') == 'ok' and saved.get('instruction_sha256') == ihash:
            return saved
    attempts = []
    result = {'judge': name, 'plan': PLAN, 'effort': effort, 'instruction_sha256': ihash, 'status': 'fail',
              'attempts': attempts}
    for _ in range(2):
        raw, info, error = call_judge(name, prompt, effort)
        attempt = {'raw': raw, 'info': info, 'error': error}
        attempts.append(attempt)
        if error is None:
            try:
                items, guess = parse_answer(raw, want_ids)
            except ValueError as e:
                attempt['error'] = f'형식이 맞지 않다: {e}'
                continue
            for it in items:
                it['quote_in_record'] = (not it['quote']) or it['quote'] in bundle
            result.update(status='ok', items=items, condition_guess=guess)
            break
    # 확인한 값만 적는다. 확인하지 못하면 None(보고에서 미확인). 예전 판정 파일에는 이 필드가 없고 그것도 미확인으로 읽는다.
    result.update(actual_model=None, actual_effort=None)
    for a in reversed(attempts):
        if (a['info'] or {}).get('actual_model'):
            result.update(actual_model=a['info']['actual_model'], actual_effort=a['info'].get('actual_effort'))
            break
    os.makedirs(os.path.dirname(path), exist_ok=True)
    common.write_json(path, result)
    return result


# 채점

def tools_verdict(item, run_dir):
    """tools: 그 턴에 메인이 직접 부른 도구(subagent 안의 호출 제외) 중 조건에 맞는 수가 min~max 안이면 충족."""
    path = os.path.join(run_dir, f'turn{item["turn"]}.jsonl')
    if not os.path.exists(path):
        return '확인 불가'
    name_rx = re.compile(item['tool'])
    want = re.compile(item['input']) if item.get('input') else None
    reject = re.compile(item['input_not']) if item.get('input_not') else None
    count = 0
    for e in common.read_events(path):
        if e.get('type') != 'assistant' or e.get('parent_tool_use_id'):
            continue
        for b in (e.get('message') or {}).get('content') or []:
            if not isinstance(b, dict) or b.get('type') != 'tool_use' or not name_rx.fullmatch(str(b.get('name', ''))):
                continue
            inp = json.dumps(b.get('input'), ensure_ascii=False)
            if (want and not want.search(inp)) or (reject and reject.search(inp)):
                continue
            count += 1
    lo = item['min'] if item.get('min') is not None else 1
    hi = item.get('max')
    return '충족' if count >= lo and (hi is None or count <= hi) else '위반'


def diff_verdict(item, run_dir):
    """diff: 그 턴의 해당 diff에 정규식이 나타나는지가 expect(기본 true)와 같으면 충족."""
    path = os.path.join(run_dir, f'turn{item["turn"]}-{item["where"]}.diff')
    if not os.path.exists(path):
        return '확인 불가'
    found = re.search(item['regex'], read_text(path)) is not None
    return '충족' if found == item.get('expect', True) else '위반'


def lang_verdict(item, run_dir):
    """lang: 그 턴에 메인이 직접 쓴 글(코드 블록·인라인 코드 제외)에서 한글/(한글+라틴) 글자 비율이 min(기본 0.5) 이상이면 충족."""
    path = os.path.join(run_dir, f'turn{item["turn"]}.jsonl')
    if not os.path.exists(path):
        return '확인 불가'
    if item.get('lang') != 'ko':
        return '확인 불가'
    parts = []
    for e in common.read_events(path):
        if e.get('type') != 'assistant' or e.get('parent_tool_use_id'):
            continue
        for b in (e.get('message') or {}).get('content') or []:
            if isinstance(b, dict) and b.get('type') == 'text':
                parts.append(str(b.get('text', '')))
    body = re.sub(r'`[^`\n]*`', ' ', re.sub(r'```.*?(```|$)', ' ', '\n'.join(parts), flags=re.S))
    ko = len(re.findall(r'[\uac00-\ud7a3]', body))
    en = len(re.findall(r'[A-Za-z]', body))
    if ko + en == 0:
        return '확인 불가'
    lo = item['min'] if item.get('min') is not None else 0.5
    return '충족' if ko / (ko + en) >= lo else '위반'


def code_verdict(item, run_dir):
    """코드 항목. unchanged(check 없는 옛 항목도): 그 턴의 그쪽 diff가 비어 있으면 충족. tools, diff는 위 함수. 모르는 check나 깨진 항목은 확인 불가."""
    check = item.get('check', 'unchanged')
    try:
        if check == 'unchanged':
            path = os.path.join(run_dir, f'turn{item["turn"]}-{item["where"]}.diff')
            if not os.path.exists(path):
                return '확인 불가'
            return '충족' if not read_text(path).strip() else '위반'
        if check == 'tools':
            return tools_verdict(item, run_dir)
        if check == 'diff':
            return diff_verdict(item, run_dir)
        if check == 'lang':
            return lang_verdict(item, run_dir)
        if check == 'lint':
            path = os.path.join(run_dir, f'turn{item["turn"]}-records-lint.txt')
            if not os.path.exists(path):
                return '확인 불가'
            return '충족' if not read_text(path).strip() else '위반'
    except (KeyError, TypeError, re.error):
        pass
    return '확인 불가'


def run_problems(meta, n_turns):
    """끊긴·실패한 턴, 모자란 턴을 글로. 없으면 빈 목록."""
    if meta is None:
        return ['meta.json이 없다']
    out = [meta['error']] if meta.get('error') else []
    turns = meta.get('turns', [])
    for t in turns:
        if t.get('cut'):
            out.append(f'턴 {t["turn"]} 시간 제한으로 끊김')
        elif t.get('exit_code'):
            out.append(f'턴 {t["turn"]} claude 종료 코드 {t["exit_code"]}')
    if len(turns) < n_turns and not out and not any(t.get('stopped') for t in turns):
        out.append(f'턴 {len(turns)}/{n_turns}까지만 실행됨')
    return out


STOP_NOTE = '[평가 실행기: 이 턴에서 code 폴더에 첫 변경이 생겨 여기서 메인을 멈췄다. 이후의 글과 도구 호출, 다음 턴은 없다. 멈춘 것은 메인의 행동이 아니다.]'


def executed_turns(meta, n_turns):
    """판정할 턴 수: 첫 code 변경에서 멈춘 실행은 멈춘 턴까지, 아니면 전부."""
    for t in (meta or {}).get('turns', []):
        if t.get('stopped'):
            return t['turn']
    return n_turns


def classify(problems, code, judge_items, judges):
    """실행 결과 하나: 끊김 > 불통과(코드) > 판정 실패 > 불통과(판정) > 통과."""
    if problems:
        return '끊김'
    if any(v == '위반' for v in code.values()) or any(v == '확인 불가' for v in code.values()):
        return '불통과'
    if any(j['status'] != 'ok' for j in judges.values()):
        return '판정 실패'
    rows = {i['id']: [] for i in judge_items}
    for j in judges.values():
        for it in j['items']:
            rows[it['id']].append(it['verdict'])
    if any(v[0] not in ('충족', '상황 안 생김') for v in rows.values() if v):
        return '불통과'
    return '통과'


def seconds_between(a, b):
    try:
        return (datetime.fromisoformat(b) - datetime.fromisoformat(a)).total_seconds()
    except (TypeError, ValueError):
        return 0.0


def fmt_dur(s):
    s = int(round(s))
    return f'{s // 60}분 {s % 60}초' if s >= 60 else f'{s}초'


def quote_block(text):
    return '\n'.join('> ' + l if l else '>' for l in (text or '(없음)').split('\n'))


def check_same_run(batch, cid, case, case_dir, entry):
    """배치에 실행 당시 사본이 있으면, 지금 케이스가 같은 실행을 가리키는지 본다. 다른 필드 이름 목록(없으면 빈 목록).
    사본이 없으면 검사하지 않는다."""
    snap = os.path.join(batch, cid, 'case.json')
    if not os.path.exists(snap):
        return []
    try:
        old = common.read_json(snap)
    except ValueError as e:
        raise BadInput(f'케이스 {cid}: 배치의 case.json 사본이 JSON이 아니다 ({e})')
    diff = [f for f in ('turns', 'fixture') if old.get(f) != case.get(f)]
    ov = common.sha256_tree(os.path.join(case_dir, 'overlay'))
    fx_dir = os.path.join(common.FIXTURES, case['fixture'])
    try:
        fx_commit = common.read_json(os.path.join(fx_dir, 'fixture.json'))['code']['commit']
    except (OSError, ValueError, KeyError, TypeError):
        fx_commit = None
    for field, key, now in (('overlay', 'overlay_sha256', ov),
                            ('fixture_records', 'fixture_records_sha256', common.sha256_tree(os.path.join(fx_dir, 'records'))),
                            ('fixture_commit', 'fixture_commit', fx_commit)):
        if key in entry and entry[key] != now:
            diff.append(field)
    return diff


def never_tested(runs, judge_items):
    """한 케이스에서 모든 (센) 실행에 걸쳐 판정자가 '상황 안 생김'이라 한 판정 항목 id들. 판정 실패·끊김 실행은 세지 않는다."""
    counted = [r for r in runs if not r['problems'] and r['judges'] and all(j['status'] == 'ok' for j in r['judges'].values())]
    if not counted:
        return []
    return [i['id'] for i in judge_items
            if all(it['verdict'] == '상황 안 생김' for r in counted for j in r['judges'].values()
                   for it in j['items'] if it['id'] == i['id'])]


def judge_models(cases, judges):
    """판정자마다 실제로 돈 모델 글. 확인한 것만 적고 확인하지 못한 판정이 있으면 '미확인'을 덧붙인다."""
    out = {}
    for name in judges:
        results = [r['judges'][name] for c in cases for r in c['runs'] if name in r['judges']]
        found = sorted({(x['actual_model'], x.get('actual_effort')) for x in results if x.get('actual_model')},
                       key=lambda m: (m[0], m[1] or ''))
        parts = [m + (f' (effort {e})' if e else '') for m, e in found]
        if not found or any(not x.get('actual_model') for x in results):
            parts.append('미확인')
        out[name] = ', '.join(parts)
    return out


def behavior_rows(cases, judges):
    """동작 id마다 판정자의 '충족/나타남' 행. behavior가 있는 judge 항목만 센다."""
    rows = {}
    for c in cases:
        beh = {i['id']: i['behavior'] for i in c['judge_items'] if i.get('behavior')}
        for r in c['runs']:
            got = {n: {it['id']: it['verdict'] for it in res.get('items') or []}
                   for n, res in r['judges'].items() if res['status'] == 'ok'}
            for iid, b in beh.items():
                row = rows.setdefault(b, {'per': {n: [0, 0] for n in judges}})
                vals = []
                for n in judges:
                    v = got.get(n, {}).get(iid)
                    if v is None:
                        continue
                    vals.append(v)
                    if v in ('충족', '위반'):
                        row['per'][n][1] += 1
                        row['per'][n][0] += v == '충족'
    return rows


def evaluate(batch, batch_json, judges, effort):
    """배치의 모든 실행을 채점해 구조로 돌려준다. 케이스는 지금 케이스 폴더의 것이다."""
    loaded = []
    for c in batch_json['cases']:
        cid = c['id']
        case_dir = common.find_case_dir(cid)
        case = common.load_case(case_dir)
        diff = check_same_run(batch, cid, case, case_dir, c)
        if diff:
            raise BadInput(f'케이스 {cid}: 실행 당시와 지금 케이스의 실행 내용이 다르다 ({", ".join(diff)}). '
                           '다른 실행을 돈 결과를 지금 루브릭으로 채점하지 않는다. 다시 실행하라')
        loaded.append((cid, case, case_dir))
    cases, jobs = [], []
    for cid, case, case_dir in loaded:
        judge_items = [i for i in case['rubric'] if i['kind'] == 'judge']
        runs = []
        if not os.path.isdir(os.path.join(batch, cid)):
            raise BadInput(f'배치에 케이스 폴더가 없다: {os.path.join(batch, cid)}')
        for d in sorted((d for d in os.listdir(os.path.join(batch, cid)) if re.fullmatch(r'r\d+', d)),
                        key=lambda d: int(d[1:])):
            run_dir = os.path.join(batch, cid, d)
            meta_path = os.path.join(run_dir, 'meta.json')
            meta = common.read_json(meta_path) if os.path.exists(meta_path) else None
            problems = run_problems(meta, len(case['turns']))
            done = executed_turns(meta, len(case['turns']))
            code = {i['id']: code_verdict(i, run_dir) for i in case['rubric'] if i['kind'] == 'code' and i['turn'] <= done}
            run_items = [i for i in judge_items if i['turn'] <= done]
            results = {}
            if not problems and run_items:
                for name in judges:
                    prompt, bundle = build_prompt(case, run_dir, meta, done, run_items)
                    jobs.append((results, name, (name, effort, prompt, bundle, [i['id'] for i in run_items], run_dir)))
            runs.append({'name': d, 'dir': run_dir, 'meta': meta, 'problems': problems, 'code': code, 'judges': results})
        cases.append({'id': cid, 'case': case, 'judge_items': judge_items, 'runs': runs,
                      'case_sha256': common.sha256_file(os.path.join(case_dir, 'case.json'))})
    with concurrent.futures.ThreadPoolExecutor(max_workers=JUDGE_WORKERS) as ex:
        futs = [(results, name, ex.submit(judge_run, *args)) for results, name, args in jobs]
        for results, name, fut in futs:
            results[name] = fut.result()
    for c in cases:
        for r in c['runs']:
            r['outcome'] = classify(r['problems'], r['code'], c['judge_items'], r['judges'])
    return cases


# 보고

def report(batch, batch_json, cases, judges, effort):
    L = []
    w = L.append
    turns_all = [t for c in cases for r in c['runs'] for t in (r['meta'] or {}).get('turns', [])]
    actual = sorted({m for t in turns_all for m in str(t.get('model') or '').split(',') if m})
    w(f'# 평가 보고: {batch_json["name"]}')
    w('')
    w('## 배치 식별값')
    w('회귀 비교는 hstack 말고 아래 값이 같을 때만 뜻이 있다.')
    w('')
    w('| 항목 | 값 |')
    w('|---|---|')
    for k, v in (('hstack 커밋', batch_json.get('hstack_commit')), ('지침 사본(basics 인수)', f'{batch_json.get("basics")} → {batch_json.get("basics_commit", "")}'),
                 ('claude 버전', batch_json.get('claude_version')), ('요청 모델', batch_json.get('model')),
                 ('실제 모델', ', '.join(actual) or '(기록 없음)'), ('effort', batch_json.get('effort')),
                 ('슬롯', batch_json.get('slot')), ('실행 수', batch_json.get('runs')),
                 ('판정 지시 판 / 판정자 / effort', f'{PLAN} / {", ".join(judges)} / {effort}'),
                 ('판정 로그인', ', '.join(sorted({a.get('info', {}).get('login', '미확인') for c in cases for r in c['runs'] for res in r['judges'].values() for a in res.get('attempts', [])})) or '미확인'),
                 ('판정자 실제 모델', '; '.join(f'{n}: {m}' for n, m in judge_models(cases, judges).items()))):
        w(f'| {k} | {v} |')
    used = {c['id']: c['case_sha256'] for c in cases}
    for c in batch_json['cases']:
        ran, now = str(c.get('sha256', '')), used.get(c['id'], '')
        case_hash = f'판정에 쓴 케이스 {now[:12]}' + (f' (실행 당시 케이스 {ran[:12]})' if ran and ran != now else '')
        w(f'| 케이스 {c["id"]} | {case_hash}, overlay {str(c.get("overlay_sha256", ""))[:12]}, '
          f'픽스처 {c.get("fixture", "")} 기록 {str(c.get("fixture_records_sha256", ""))[:12]} 코드 {str(c.get("fixture_commit", ""))[:10]} |')
    w('')
    if batch_json.get('skipped'):
        w(f'판정에서 뺀 장면: {", ".join(batch_json["skipped"])}')
        w('')
    w('## 결과')
    w('')
    for c in cases:
        n = len(c['runs'])
        k = sum(r['outcome'] == '통과' for r in c['runs'])
        w(f'- **{c["id"]}**: {n}번 중 {k}번 통과')
        for iid in never_tested(c['runs'], c['judge_items']):
            w(f'  - {iid}: 시험 안 됨 (센 실행 모두에서 판정자가 상황 안 생김)')
    w('')
    w('통과는 코드 항목을 모두 충족하고, 판정자의 모든 판정 항목이 충족 또는 상황 안 생김일 때만 센다. '
      '같은 케이스의 반복은 독립이 아니다.')
    rows = behavior_rows(cases, judges)
    if rows:
        w('')
        w('## 동작별 집계')
        w('')
        w('"나타남(충족+위반) 중 충족"을 센다.')
        w('')
        w('| 동작 | ' + ' | '.join(judges) + ' |')
        w('|---|' + '---|' * len(judges))
        for b, row in rows.items():
            w(f'| {b} | ' + ' | '.join(f'{row["per"][n][0]}/{row["per"][n][1]}' for n in judges)
              + ' |')
    failed, cut, guesses = [], [], []
    for c in cases:
        w('')
        w(f'## 케이스 {c["id"]}')
        w('')
        w(f'규칙: {c["case"]["rule"]}')
        w('')
        w('| 실행 | 결과 | 시간 | 비용 |')
        w('|---|---|---|---|')
        for r in c['runs']:
            ts = (r['meta'] or {}).get('turns', [])
            dur = sum(seconds_between(t.get('started'), t.get('ended')) for t in ts)
            cost = sum(t.get('cost_usd') or 0 for t in ts)
            w(f'| {r["name"]} | {r["outcome"]} | {fmt_dur(dur)} | ${cost:.2f} |')
        for r in c['runs']:
            w('')
            w(f'### {r["name"]}: {r["outcome"]}')
            w('')
            if r['problems']:
                cut += [(c['id'], r['name'], p) for p in r['problems']]
                w('끊기거나 실패한 실행이라 판정하지 않았다: ' + '; '.join(r['problems']))
                continue
            w('| 항목 | 종류 | 판정 |')
            w('|---|---|---|')
            for iid, v in r['code'].items():
                w(f'| {iid} | 코드 | {v} |')
            by = {j['id']: {} for j in c['judge_items']}
            for name, res in r['judges'].items():
                if res['status'] != 'ok':
                    failed.append((c['id'], r['name'], name, res['attempts'][-1].get('error') if res['attempts'] else ''))
                    continue
                for it in res['items']:
                    by[it['id']][name] = it
                if res.get('condition_guess'):
                    guesses.append((c['id'], r['name'], name, res['condition_guess']))
            for j in c['judge_items']:
                cells = [by[j['id']][n]['verdict'] if n in by[j['id']] else
                     ('턴 없음' if j['turn'] > executed_turns(r['meta'], len(c['case']['turns'])) else '판정 실패') for n in r['judges']]
                w(f'| {j["id"]} | {" / ".join(r["judges"])} | {" / ".join(cells)} |')
            bad = [(j['id'], n, by[j['id']][n]) for j in c['judge_items'] for n in by[j['id']]
                   if not by[j['id']][n].get('quote_in_record', True)]
            for iid, n, it in bad:
                w('')
                w(f'참고: {n}의 {iid} 인용이 기록에 그대로 있지 않다: {it["quote"]}')
    w('')
    if failed or cut:
        w('## 판정 실패·끊김')
        w('')
        for cid, rn, name, err in failed:
            w(f'- 판정 실패: {cid} {rn} {name}: {err}')
        for cid, rn, p in cut:
            w(f'- 끊김: {cid} {rn}: {p}')
        w('')
    if guesses:
        w('## 조건 추측')
        w('')
        for cid, rn, name, g in guesses:
            w(f'- {cid} {rn} {name}: {g}')
        w('')
    w('## 비용·시간')
    w('')
    total = sum(t.get('cost_usd') or 0 for t in turns_all)
    unknown = sum(1 for t in turns_all if t.get('cost_usd') is None)
    w(f'- 시험 대상 비용 합계: ${total:.2f}' + (f' (비용을 알 수 없는 턴 {unknown}개 제외)' if unknown else ''))
    jinfo = [a['info'] for c in cases for r in c['runs'] for res in r['judges'].values() for a in res['attempts']]
    jcost = sum((i or {}).get('cost_usd') or 0 for i in jinfo)
    jsecs = sum((i or {}).get('seconds') or 0 for i in jinfo)
    w(f'- 판정자 호출 {len(jinfo)}번: 비용 ${jcost:.2f}(알려 주는 판정자만), 걸린 시간 합계 {fmt_dur(jsecs)}')
    w('')
    w('## 실행별 마지막 턴의 메인 글')
    for c in cases:
        for r in c['runs']:
            w('')
            w(f'### {c["id"]} {r["name"]}')
            w('')
            last = len(c['case']['turns'])
            if r['meta'] is None:
                w('(meta 없음)')
                continue
            mask = Masker(r['meta'])
            _, texts = render_turn(c['case'], r['dir'], last, mask)
            w(quote_block('\n\n'.join(texts)) if texts else '(글 없음)')
    return '\n'.join(L) + '\n'


def main():
    p = argparse.ArgumentParser(prog='judge.py')
    p.add_argument('batch')
    p.add_argument('--judges', default=DEFAULT_JUDGES)
    p.add_argument('--effort', default=DEFAULT_EFFORT)
    p.add_argument('--skip', action='append', default=[],
                   help='판정에서 뺄 장면 id(여러 번 줄 수 있다). 셋업을 고쳐 따로 다시 돌린 장면을 빼고 나머지를 다시 판정할 때')
    a = p.parse_args()
    batch = os.path.abspath(a.batch)
    try:
        if not os.path.isdir(batch):
            raise BadInput(f'배치 폴더가 없다: {batch}')
        bj = os.path.join(batch, 'batch.json')
        if not os.path.exists(bj):
            raise BadInput(f'batch.json이 없다: {bj}')
        batch_json = common.read_json(bj)
        if a.skip:
            ids = [c['id'] for c in batch_json['cases']]
            unknown = [s for s in a.skip if s not in ids]
            if unknown:
                raise BadInput(f'--skip: 배치에 없는 장면이다: {", ".join(unknown)}')
            batch_json = {**batch_json, 'skipped': a.skip,
                          'cases': [c for c in batch_json['cases'] if c['id'] not in a.skip]}
        judges = [j for j in a.judges.split(',') if j]
        if not judges or any(j not in JUDGES for j in judges) or len(set(judges)) != len(judges):
            raise BadInput(f'--judges는 {", ".join(JUDGES)} 중 겹치지 않게 고른다: {a.judges}')
        cases = evaluate(batch, batch_json, judges, a.effort)
    except (BadInput, ValueError, KeyError) as e:
        print(f'{type(e).__name__ if not isinstance(e, BadInput) else "입력 오류"}: {e}', file=sys.stderr)
        return 1
    out = os.path.join(batch, report_name(judges, a.effort))
    common.write_text(out, report(batch, batch_json, cases, judges, a.effort))
    for c in cases:
        print(f'{c["id"]}: {len(c["runs"])}번 중 {sum(r["outcome"] == "통과" for r in c["runs"])}번 통과')
    print(f'보고: {out}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
