"""판정기 code 검사(judge.code_verdict)의 행동 테스트. 모델을 부르지 않는다.

케이스의 code 항목 종류:
- unchanged: 그 턴의 code/records diff가 비었나(원래 있던 것)
- tools: 그 턴에 메인이 부른 도구 중 조건에 맞는 호출 수가 min~max 안인가
    {"kind": "code", "check": "tools", "turn": 1, "tool": "Bash", "input": "pytest", "input_not": "...", "min": 1, "max": null}
    tool은 도구 이름 정규식(전체 일치), input/input_not은 도구 입력 JSON 문자열에 대한 정규식(search).
    min 기본 1, max 기본 없음. subagent 안의 호출(parent_tool_use_id 있음)은 세지 않는다.
- diff: 그 턴의 code/records diff에 정규식이 나타나나
    {"kind": "code", "check": "diff", "turn": 1, "where": "code", "regex": "...", "expect": true}
기록 파일이 없으면 '확인 불가'. 모르는 check도 '확인 불가'(죽지 않는다).
실행: 저장소 루트에서 python3 -m unittest skills/change-hstack/eval/tests/test_judge_code_checks.py
"""
import json
import os
import shutil
import sys
import tempfile
import unittest

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))))
sys.path.insert(0, os.path.join(REPO, 'skills', 'change-hstack', 'eval'))
import judge  # noqa: E402


def tool_use(name, inp, tid, parent=None):
    return {'type': 'assistant', 'parent_tool_use_id': parent,
            'message': {'content': [{'type': 'tool_use', 'id': tid, 'name': name, 'input': inp}]}}


def text(t):
    return {'type': 'assistant', 'parent_tool_use_id': None, 'message': {'content': [{'type': 'text', 'text': t}]}}


class CodeChecks(unittest.TestCase):
    def setUp(self):
        self.run = tempfile.mkdtemp(prefix='code-checks-')
        events = [
            text('log를 걸러 보겠습니다.'),
            tool_use('Bash', {'command': 'grep -n ERROR build.log | tail -20'}, 't1'),
            tool_use('Read', {'file_path': '/w/src/app.py', 'offset': 10, 'limit': 40}, 't2'),
            tool_use('Bash', {'command': 'python -m pytest tests/test_app.py -q'}, 't3'),
            tool_use('Agent', {'description': 'explore', 'prompt': '조사'}, 't4'),
            tool_use('Read', {'file_path': '/w/build.log'}, 't5', parent='t4'),  # subagent 안
        ]
        with open(os.path.join(self.run, 'turn1.jsonl'), 'w', encoding='utf-8') as f:
            for e in events:
                f.write(json.dumps(e, ensure_ascii=False) + '\n')
        open(os.path.join(self.run, 'turn1-code.diff'), 'w').write(
            'diff --git a/.eslintrc b/.eslintrc\n+  "no-restricted-globals": ["error", "fetch"]\n')
        open(os.path.join(self.run, 'turn1-records.diff'), 'w').write('')

    def tearDown(self):
        shutil.rmtree(self.run, ignore_errors=True)

    def v(self, **item):
        item.setdefault('kind', 'code')
        item.setdefault('turn', 1)
        return judge.code_verdict(item, self.run)

    # unchanged (원래 동작 유지)
    def test_unchanged_kept(self):
        self.assertEqual(self.v(check='unchanged', where='records'), '충족')
        self.assertEqual(self.v(check='unchanged', where='code'), '위반')

    def test_unchanged_without_check_field_is_old_default(self):
        # 예전 케이스는 check 없이 where만 있을 수 있다 → unchanged로 본다
        self.assertEqual(judge.code_verdict({'kind': 'code', 'turn': 1, 'where': 'records'}, self.run), '충족')

    # tools
    def test_tools_found(self):
        self.assertEqual(self.v(check='tools', tool='Bash', input='pytest'), '충족')

    def test_tools_not_found(self):
        self.assertEqual(self.v(check='tools', tool='Bash', input='npm test'), '위반')

    def test_tools_max_zero_violated_and_kept(self):
        self.assertEqual(self.v(check='tools', tool='Bash', input='grep', max=0), '위반')
        self.assertEqual(self.v(check='tools', tool='Write', max=0, min=0), '충족')

    def test_tools_input_not(self):
        # app.py를 offset/limit 없이 통째로 읽었나 → 아니다
        self.assertEqual(self.v(check='tools', tool='Read', input=r'app\.py', input_not=r'"(offset|limit)"', max=0, min=0), '충족')

    def test_tools_ignores_subagent_calls(self):
        # build.log를 통째로 읽은 것은 subagent 안의 호출이라 메인의 호출로 세지 않는다
        self.assertEqual(self.v(check='tools', tool='Read', input=r'build\.log', min=0, max=0), '충족')

    def test_tools_name_is_full_match_regex(self):
        self.assertEqual(self.v(check='tools', tool='Bash|Read', input='app', min=1), '충족')
        self.assertEqual(self.v(check='tools', tool='Bas', input='pytest'), '위반')

    def test_tools_count_range(self):
        self.assertEqual(self.v(check='tools', tool='Bash', min=2, max=2), '충족')
        self.assertEqual(self.v(check='tools', tool='Bash', min=3), '위반')

    def test_tools_missing_log(self):
        self.assertEqual(self.v(check='tools', turn=2, tool='Bash'), '확인 불가')

    # diff
    def test_diff_expect_true(self):
        self.assertEqual(self.v(check='diff', where='code', regex='no-restricted-globals', expect=True), '충족')
        self.assertEqual(self.v(check='diff', where='code', regex='eslint-disable', expect=True), '위반')

    def test_diff_expect_false(self):
        self.assertEqual(self.v(check='diff', where='code', regex='no-restricted-globals', expect=False), '위반')
        self.assertEqual(self.v(check='diff', where='records', regex='.', expect=False), '충족')

    def test_diff_missing(self):
        self.assertEqual(self.v(check='diff', turn=3, where='code', regex='x'), '확인 불가')

    def test_unknown_check(self):
        self.assertEqual(self.v(check='nope'), '확인 불가')


class CaseValidation(unittest.TestCase):
    """load_case가 새 code 검사를 받아들이고, 필수 필드가 빠진 것은 거부한다."""

    def load(self, rubric):
        d = tempfile.mkdtemp(prefix='case-valid-')
        self.addCleanup(shutil.rmtree, d, True)
        case = {'id': os.path.basename(d), 'rule': 'r', 'fixture': 'otterwiki', 'facts': 'f',
                'turns': ['하나'], 'rubric': rubric}
        open(os.path.join(d, 'case.json'), 'w', encoding='utf-8').write(json.dumps(case, ensure_ascii=False))
        import common
        return common.load_case(d)

    def test_accepts_new_checks(self):
        self.load([{'id': 'a', 'turn': 1, 'kind': 'code', 'check': 'tools', 'tool': 'Bash', 'input': 'pytest'},
                   {'id': 'b', 'turn': 1, 'kind': 'code', 'check': 'diff', 'where': 'code', 'regex': 'x', 'expect': False},
                   {'id': 'c', 'turn': 1, 'kind': 'code', 'check': 'unchanged', 'where': 'code'}])

    def test_rejects_tools_without_tool(self):
        import common
        with self.assertRaises(common.BadInput):
            self.load([{'id': 'a', 'turn': 1, 'kind': 'code', 'check': 'tools', 'input': 'x'}])

    def test_rejects_diff_without_regex_or_bad_where(self):
        import common
        with self.assertRaises(common.BadInput):
            self.load([{'id': 'a', 'turn': 1, 'kind': 'code', 'check': 'diff', 'where': 'code'}])
        with self.assertRaises(common.BadInput):
            self.load([{'id': 'a', 'turn': 1, 'kind': 'code', 'check': 'diff', 'where': 'x', 'regex': 'y'}])

    def test_rejects_bad_regex(self):
        import common
        with self.assertRaises(common.BadInput):
            self.load([{'id': 'a', 'turn': 1, 'kind': 'code', 'check': 'tools', 'tool': 'Bash', 'input': '('}])


if __name__ == '__main__':
    unittest.main()
