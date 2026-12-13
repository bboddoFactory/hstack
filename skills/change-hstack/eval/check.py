"""Check the cases and the records they lay down without running an eval."""
import os
import re
import shutil
import sys
import tempfile

# Python 3.9에서 같은 폴더의 select.py가 표준 select를 가리지 않게 한다.
eval_dir = sys.path.pop(0)
import subprocess
sys.path.insert(0, eval_dir)

import common


def main():
    bad = False

    def problem(case_id, message):
        nonlocal bad
        print(f'어긋남: 케이스 {case_id}: {message}')
        bad = True

    try:
        cases = common.case_dirs(common.cases_dir())
    except common.BadInput as e:
        print(f'어긋남: {e}')
        return 1
    for cid, path in cases.items():
        try:
            case = common.load_case(path)
        except (common.BadInput, OSError, TypeError) as e:
            problem(cid, f'읽지 못했다: {e}')
            continue
        gates_path = os.path.join(os.path.dirname(path), 'gates.md')
        try:
            with open(gates_path, encoding='utf-8') as f:
                gates_text = f.read()
            table = re.search(r'^\|\s*id\s*\|[^\n]*\n\|[\s:|\-]+\|\s*\n((?:\|[^\n]*\n?)*)', gates_text, re.MULTILINE)
            gates = {line.split('|')[1].strip().strip('`') for line in table.group(1).splitlines()} if table else set()
        except OSError as e:
            problem(cid, f'gates.md를 읽지 못했다: {e}')
            gates = set()
        for item in case['rubric']:
            behavior = item.get('behavior')
            if not isinstance(behavior, str) or behavior not in gates:
                problem(cid, f'gate에 없는 behavior: {behavior}')

        sources = [os.path.join(common.FIXTURES, case['fixture'], 'records'),
                   os.path.join(path, 'overlay', 'records')]
        with tempfile.TemporaryDirectory(prefix='hstack-eval-check-') as tmp:
            records = os.path.join(tmp, 'records')
            try:
                for source in sources:
                    if os.path.isdir(source):
                        shutil.copytree(source, records, dirs_exist_ok=True)
                if os.path.isdir(records):
                    result = subprocess.run([sys.executable, os.path.join(common.REPO, 'bin', 'hstack'),
                                             'records', 'lint', records], capture_output=True, text=True)
                    if result.returncode:
                        lines = (result.stdout + result.stderr).splitlines() or [f'lint exit {result.returncode}']
                        for line in lines:
                            problem(cid, line.replace(records, 'records'))
            except OSError as e:
                problem(cid, f'기록을 검사하지 못했다: {e}')
    return int(bad)


if __name__ == '__main__':
    sys.exit(main())
