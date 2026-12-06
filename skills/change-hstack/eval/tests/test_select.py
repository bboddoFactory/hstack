"""바뀐 지침에 닿는 장면을 고르는 명령(eval/select.py)의 행동 테스트. 모델을 부르지 않는다.

약속:
- case.json의 "guards"는 그 장면이 재는 지침의 목록이다. 항목은 {"file": 저장소 안 경로, "text": 그 줄의 문장 일부}이고,
  text가 없으면 그 파일 전체를 잰다.
- `python3 eval/select.py --repo <hstack 저장소> --base <ref> [--head <ref>]`는 두 판 사이에서 바뀐 줄(지운 줄, 더한 줄)에
  text가 들어 있거나, text 없는 항목의 파일이 바뀐 장면을 고른다. 출력은 한 줄에 장면 하나: "<장면 id>\t<닿은 지침>".
- guards가 없는 장면은 고를 수 없으니 "guards 없음"으로 따로 알린다.
- head 판의 파일에서 text를 찾을 수 없는 항목(줄이 바뀌어 연결이 끊긴 것)은 "연결 끊김"으로 따로 알린다.
실행: 저장소 루트에서 python3 -m unittest skills/change-hstack/eval/tests/test_select.py
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))))
SELECT = os.path.join(REPO, 'skills', 'change-hstack', 'eval', 'select.py')


def git(cwd, *args):
    return subprocess.run(['git', '-C', cwd, *args], capture_output=True, text=True, check=True).stdout.strip()


class Select(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='hstack-select-')
        self.hs = os.path.join(self.tmp, 'hstack')
        os.makedirs(os.path.join(self.hs, 'skills', 'brief'))
        self.write('basics.md', '# basics\n\n- 같은 실수를 두 번째로 고치게 되면 장치를 제안한다.\n- log에 적었으면 답 끝에 한 줄로 알린다.\n')
        self.write('skills/brief/SKILL.md', '# 브리핑\n\n지금 어디인가를 말한다.\n')
        git(self.hs, 'init', '-q')
        git(self.hs, 'add', '-A')
        git(self.hs, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'base')
        self.base = git(self.hs, 'rev-parse', 'HEAD')
        self.cases = os.path.join(self.tmp, 'cases')
        self.case('장면-장치', [{'file': 'basics.md', 'text': '같은 실수를 두 번째로'}])
        self.case('장면-log', [{'file': 'basics.md', 'text': 'log에 적었으면 답 끝에'}])
        self.case('장면-브리핑', [{'file': 'skills/brief/SKILL.md'}])
        self.case('장면-없음', None)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def write(self, rel, text):
        with open(os.path.join(self.hs, rel), 'w', encoding='utf-8') as f:
            f.write(text)

    def case(self, cid, guards):
        d = os.path.join(self.cases, 'always', cid)  # cases/<target>/<id>
        os.makedirs(d)
        c = {'id': cid, 'rule': 'r', 'facts': 'f', 'turns': ['t'], 'rubric': [], 'fixture': 'otterwiki'}
        if guards is not None:
            c['guards'] = guards
        json.dump(c, open(os.path.join(d, 'case.json'), 'w', encoding='utf-8'), ensure_ascii=False)

    def commit(self):
        git(self.hs, 'add', '-A')
        git(self.hs, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'change')

    def select(self):
        r = subprocess.run([sys.executable, SELECT, '--repo', self.hs, '--base', self.base, '--cases', self.cases],
                           capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        return r.stdout

    def picked(self, out):
        return {line.split('\t')[0] for line in out.split('\n## ')[0].splitlines() if '\t' in line}

    def test_changed_line_picks_its_case_only(self):
        self.write('basics.md', '# basics\n\n- 같은 실수를 두 번째로 고치게 되면 test나 lint로 막는 장치를 제안한다.\n- log에 적었으면 답 끝에 한 줄로 알린다.\n')
        self.commit()
        self.assertEqual(self.picked(self.select()), {'장면-장치'})

    def test_change_in_a_sub_line_of_the_same_item_picks_the_case(self):
        # 여러 줄짜리 항목: guard 문장은 첫 줄에 있고, 바뀐 것은 들여 쓴 아랫줄이다. 항목 하나가 지침 하나다.
        self.write('basics.md', '# basics\n\n- 같은 실수를 두 번째로 고치게 되면 장치를 제안한다.\n  1) 가장 작은 장치\n- log에 적었으면 답 끝에 한 줄로 알린다.\n')
        self.commit()
        self.base = git(self.hs, 'rev-parse', 'HEAD')
        self.write('basics.md', '# basics\n\n- 같은 실수를 두 번째로 고치게 되면 장치를 제안한다.\n  1) 가장 작은 장치. 예: lint 규칙\n- log에 적었으면 답 끝에 한 줄로 알린다.\n')
        self.commit()
        self.assertEqual(self.picked(self.select()), {'장면-장치'})

    def test_file_guard_picks_on_any_change_in_file(self):
        self.write('skills/brief/SKILL.md', '# 브리핑\n\n지금 어디인가와 열려 있는 일을 말한다.\n')
        self.commit()
        self.assertEqual(self.picked(self.select()), {'장면-브리핑'})

    def test_case_without_guards_is_reported(self):
        self.commit()
        out = self.select()
        self.assertIn('guards 없음', out)
        self.assertIn('장면-없음', out.split('guards 없음', 1)[1])

    def test_guard_text_missing_in_head_is_reported_as_broken(self):
        self.write('basics.md', '# basics\n\n- 같은 실수를 두 번째로 고치게 되면 장치를 제안한다.\n- 기록했으면 마지막에 알린다.\n')
        self.commit()
        out = self.select()
        self.assertIn('장면-log', self.picked(out))  # 바뀐 줄(지운 줄)에 들어 있으니 고른다
        self.assertIn('연결 끊김', out)
        self.assertIn('장면-log', out.split('연결 끊김', 1)[1])


if __name__ == '__main__':
    unittest.main()
