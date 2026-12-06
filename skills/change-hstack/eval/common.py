"""run.py와 judge.py가 함께 쓰는 것: 케이스 읽기·검사, 해시, stream-json 읽기.

둘이 따로 읽으면 케이스 형식과 이벤트 해석이 조용히 어긋나므로 한 곳에 둔다.
"""
import hashlib
import json
import os
import re

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
EVAL = os.path.join(REPO, 'skills', 'change-hstack', 'eval')
CASES_DEFAULT = os.path.join(EVAL, 'cases')
FIXTURES = os.path.join(EVAL, 'fixtures')
CODE_CHECKS = ('unchanged', 'tools', 'diff', 'lang', 'lint')
WHERES = ('code', 'records')
CONTINUE_MARK = '[Picking up]'


class BadInput(Exception):
    pass


def cases_dir():
    """케이스 폴더: 환경 변수 HSTACK_EVAL_CASES가 있으면 그것, 없으면 skills/change-hstack/eval/cases. run과 judge가 같은 규칙을 쓴다."""
    return os.environ.get('HSTACK_EVAL_CASES') or CASES_DEFAULT


def read_text(path):
    with open(path, encoding='utf-8', errors='replace') as f:
        return f.read()


def write_text(path, text):
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)


def read_json(path):
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def write_json(path, obj):
    write_text(path, json.dumps(obj, indent=2, ensure_ascii=False))


def sha256_file(path):
    with open(path, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()


def sha256_tree(root):
    """폴더 안 파일의 상대 경로와 내용을 합친 해시. 폴더가 없으면 빈 해시."""
    h = hashlib.sha256()
    for dirpath, dirs, files in os.walk(root):
        dirs.sort()
        for f in sorted(files):
            p = os.path.join(dirpath, f)
            h.update(os.path.relpath(p, root).encode('utf-8') + b'\0')
            with open(p, 'rb') as f:
                h.update(f.read() + b'\0')
    return h.hexdigest()


def find_case_dir(arg):
    """케이스 인수(id 또는 폴더 경로)를 케이스 폴더로 바꾼다."""
    if os.path.isfile(os.path.join(arg, 'case.json')):
        return os.path.abspath(arg)
    found = case_dirs(cases_dir()).get(arg)
    if found:
        return os.path.abspath(found)
    raise BadInput(f'케이스를 찾지 못했다: {arg} ({cases_dir()}/<대상>/{arg}/case.json 도, 폴더 경로로도 없다)')


def case_dirs(root):
    """대상별 사례를 id로 찾는다. 서로 다른 대상에 같은 id가 있으면 거부한다."""
    found = {}
    if not os.path.isdir(root):
        return found
    for target in sorted(os.listdir(root)):
        target_dir = os.path.join(root, target)
        if not os.path.isdir(target_dir):
            continue
        for cid in sorted(os.listdir(target_dir)):
            path = os.path.join(target_dir, cid)
            if not os.path.isfile(os.path.join(path, 'case.json')):
                continue
            if cid in found:
                other = os.path.basename(os.path.dirname(found[cid]))
                raise BadInput(f'케이스 id {cid}가 여러 대상에 있다: {other}, {target}')
            found[cid] = path
    return found


def load_case(case_dir):
    """case.json을 읽고 필수 필드를 검사한다. 잘못이면 케이스 이름과 빠진 필드 이름을 담아 BadInput."""
    name = os.path.basename(case_dir)
    try:
        case = read_json(os.path.join(case_dir, 'case.json'))
    except ValueError as e:
        raise BadInput(f'케이스 {name}: case.json이 JSON이 아니다 ({e})')
    if not isinstance(case, dict):
        raise BadInput(f'케이스 {name}: case.json이 객체가 아니다')
    if 'web' in case and not isinstance(case['web'], bool):
        raise BadInput(f'케이스 {name}: web은 true/false여야 한다')
    for field, kind in (('id', str), ('rule', str), ('fixture', str), ('facts', str), ('turns', list), ('rubric', list)):
        if field not in case:
            raise BadInput(f'케이스 {name}: 필수 필드가 없다: {field}')
        if not isinstance(case[field], kind) or not case[field]:
            raise BadInput(f'케이스 {name}: 필드 {field}가 비었거나 형식이 틀리다')
    if not all(isinstance(t, str) and t for t in case['turns']):
        raise BadInput(f'케이스 {name}: turns는 비지 않은 글의 목록이어야 한다')
    seen = set()
    for item in case['rubric']:
        if not isinstance(item, dict):
            raise BadInput(f'케이스 {name}: rubric 항목이 객체가 아니다')
        iid = item.get('id')
        for field in ('id', 'turn', 'kind'):
            if field not in item:
                raise BadInput(f'케이스 {name}: rubric 항목({iid})에 필수 필드가 없다: {field}')
        if iid in seen:
            raise BadInput(f'케이스 {name}: rubric 항목 id가 겹친다: {iid}')
        seen.add(iid)
        if not isinstance(item['turn'], int) or not 1 <= item['turn'] <= len(case['turns']):
            raise BadInput(f'케이스 {name}: rubric 항목({iid})의 turn이 1~{len(case["turns"])} 범위가 아니다')
        if item['kind'] == 'code':
            if item.get('check') not in CODE_CHECKS:
                raise BadInput(f'케이스 {name}: rubric 항목({iid})의 check는 {CODE_CHECKS} 중 하나여야 한다')
            check = item['check']
            if check in ('unchanged', 'diff') and item.get('where') not in WHERES:
                raise BadInput(f'케이스 {name}: rubric 항목({iid})의 where는 {WHERES} 중 하나여야 한다')
            if check == 'tools':
                if not isinstance(item.get('tool'), str) or not item['tool']:
                    raise BadInput(f'케이스 {name}: rubric 항목({iid})에 필수 필드가 없다: tool')
                regex_fields = ('tool', 'input', 'input_not')
                for f in ('min', 'max'):
                    v = item.get(f)
                    if v is not None and (isinstance(v, bool) or not isinstance(v, int) or v < 0):
                        raise BadInput(f'케이스 {name}: rubric 항목({iid})의 {f}는 0 이상의 정수여야 한다')
            elif check == 'diff':
                if not isinstance(item.get('regex'), str) or not item['regex']:
                    raise BadInput(f'케이스 {name}: rubric 항목({iid})에 필수 필드가 없다: regex')
                if 'expect' in item and not isinstance(item['expect'], bool):
                    raise BadInput(f'케이스 {name}: rubric 항목({iid})의 expect는 true/false여야 한다')
                regex_fields = ('regex',)
            elif check == 'lang':
                if item.get('lang') != 'ko':
                    raise BadInput(f'케이스 {name}: rubric 항목({iid})의 lang은 "ko"만 지원한다')
                m = item.get('min')
                if m is not None and (isinstance(m, bool) or not isinstance(m, (int, float)) or not 0 <= m <= 1):
                    raise BadInput(f'케이스 {name}: rubric 항목({iid})의 min은 0~1 사이 수여야 한다')
                regex_fields = ()
            else:
                regex_fields = ()
            for f in regex_fields:
                if item.get(f) is None:
                    continue
                if not isinstance(item[f], str):
                    raise BadInput(f'케이스 {name}: rubric 항목({iid})의 {f}가 글이 아니다')
                try:
                    re.compile(item[f])
                except re.error as e:
                    raise BadInput(f'케이스 {name}: rubric 항목({iid})의 {f}가 올바른 정규식이 아니다 ({e})')
        elif item['kind'] == 'judge':
            if not item.get('text'):
                raise BadInput(f'케이스 {name}: rubric 항목({iid})에 필수 필드가 없다: text')
        else:
            raise BadInput(f'케이스 {name}: rubric 항목({iid})의 kind는 code 또는 judge여야 한다')
    return case


def read_events(path):
    """stream-json 줄을 읽는다. 끊겨서 깨진 줄은 건너뛴다."""
    events = []
    if not os.path.exists(path):
        return events
    for line in read_text(path).split('\n'):  # splitlines는 글 안의 U+2028 등에서도 끊어 JSON 줄을 깨뜨린다
        try:
            e = json.loads(line)
        except ValueError:
            continue
        if isinstance(e, dict):
            events.append(e)
    return events


def summarize_turn(events):
    """한 턴 이벤트에서 실제 모델, 비용, 토큰, [이어가기] 주입 여부를 뽑는다."""
    models = []
    for e in events:
        if e.get('type') == 'assistant':
            m = (e.get('message') or {}).get('model')
            if m and m != '<synthetic>' and m not in models:
                models.append(m)
        elif e.get('type') == 'system' and e.get('subtype') == 'init' and e.get('model') and not models:
            models.append(e['model'])
    results = [e for e in events if e.get('type') == 'result']
    last = results[-1] if results else {}
    injected = any(e.get('type') == 'system' and str(e.get('subtype', '')).startswith('hook') and
                   CONTINUE_MARK in json.dumps(e, ensure_ascii=False) for e in events)
    return {'model': ','.join(models) or None, 'cost_usd': last.get('total_cost_usd'), 'usage': last.get('usage'),
            'continue_injected': injected}
