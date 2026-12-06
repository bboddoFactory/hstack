"""Codex를 시험 대상(메인)으로 돌리기의 행동 테스트.

약속:
- run.py --agent codex는 환경마다 Codex 설정 폴더(codex-home)를 만든다. 로그인은 평가 전용 슬롯
  (<base>/codex-slot/auth.json)에서 복사하고 사용자의 ~/.codex를 쓰지 않는다. basics는 codex-home의 AGENTS.md,
  hstack 플러그인은 이 환경의 hstack 사본에서 설치한다.
- Codex의 --json 이벤트는 판정기가 읽는 모양(turn{n}.jsonl: assistant 글과 tool_use, tool_result)으로 바꿔 쓰고
  원문은 turn{n}.codex.jsonl에 둔다. skill은 SKILL.md를 읽는 셸 명령이라 Read 도구로 센다.
- 여러 턴은 같은 Codex thread를 이어 간다(resume).
실행: 저장소 루트에서 python3 -m unittest skills/change-hstack/eval/tests/test_codex.py
"""
import glob
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))))
sys.path.insert(0, os.path.join(REPO, 'skills', 'change-hstack', 'eval'))
import run  # noqa: E402

RAW = [
    {'type': 'thread.started', 'thread_id': 'th-1'},
    {'type': 'item.completed', 'item': {'id': 'i0', 'type': 'agent_message', 'text': '먼저 define를 읽겠습니다.'}},
    {'type': 'item.started', 'item': {'id': 'i1', 'type': 'command_execution', 'command': "/bin/zsh -lc 'cat /x/plugins/cache/hstack/hstack/0.18.0/skills/define/SKILL.md'"}},
    {'type': 'item.completed', 'item': {'id': 'i1', 'type': 'command_execution', 'command': "/bin/zsh -lc 'cat /x/plugins/cache/hstack/hstack/0.18.0/skills/define/SKILL.md'", 'exit_code': 0}},
    {'type': 'item.completed', 'item': {'id': 'i2', 'type': 'command_execution', 'command': 'ls nope', 'exit_code': 1}},
    {'type': 'item.completed', 'item': {'id': 'i3', 'type': 'file_change', 'changes': [{'path': '/w/a.py', 'kind': 'update'}]}},
    {'type': 'item.started', 'item': {'id': 'i4', 'type': 'command_execution', 'command': 'sleep 100'}},
    {'type': 'item.completed', 'item': {'id': 'i5', 'type': 'reasoning', 'text': '속생각'}},
    {'type': 'turn.completed', 'usage': {'input_tokens': 10, 'output_tokens': 2}},
]


class Normalize(unittest.TestCase):
    def test_codex_events_become_transcript(self):
        out, thread = run.codex_to_transcript(RAW, 'gpt-x')
        self.assertEqual(thread, 'th-1')
        uses = [b for e in out if e['type'] == 'assistant' for b in e['message']['content'] if b['type'] == 'tool_use']
        texts = [b['text'] for e in out if e['type'] == 'assistant' for b in e['message']['content'] if b['type'] == 'text']
        self.assertEqual(texts, ['먼저 define를 읽겠습니다.'])  # 속생각(reasoning)은 넣지 않는다
        self.assertEqual([u['name'] for u in uses], ['Read', 'Bash', 'Edit', 'Bash'])
        self.assertIn('skills/define/SKILL.md', uses[0]['input']['file_path'])
        results = {b['tool_use_id']: b['is_error'] for e in out if e['type'] == 'user' for b in e['message']['content']}
        self.assertEqual(results, {'i1': False, 'i2': True, 'i3': False})  # 끝나지 않은 i4는 결과 없음
        self.assertEqual(out[-1]['type'], 'result')
        self.assertEqual(out[-1]['usage'], {'input_tokens': 10, 'output_tokens': 2})


    def test_web_search_shows_every_query_opened_page_and_result_titles(self):
        """판정자가 무엇을 검색하고 무엇을 봤는지 가를 수 있어야 한다. query 요약은 잘려 있어 쓰지 않는다."""
        raw = [
            {'type': 'item.completed', 'item': {'id': 'w1', 'type': 'web_search', 'query': 'alpha wiki case ...',
                'action': {'type': 'search', 'queries': ['alpha wiki case', 'beta wiki case']},
                'results': [{'type': 'text_result', 'title': 'Beta docs', 'url': 'https://beta.example/docs', 'snippet': '긴 본문'}]}},
            {'type': 'item.completed', 'item': {'id': 'w2', 'type': 'web_search', 'query': 'https://gamma.example/p',
                'action': {'type': 'open_page', 'url': 'https://gamma.example/p'}, 'results': []}},
        ]
        out, _ = run.codex_to_transcript(raw, 'gpt-x')
        uses = [b for e in out if e['type'] == 'assistant' for b in e['message']['content'] if b['type'] == 'tool_use']
        self.assertEqual([u['name'] for u in uses], ['WebSearch', 'WebSearch'])
        self.assertEqual(uses[0]['input']['queries'], ['alpha wiki case', 'beta wiki case'])
        self.assertEqual(uses[0]['input']['results'], [{'title': 'Beta docs', 'url': 'https://beta.example/docs'}])
        self.assertEqual(uses[1]['input']['open_page'], 'https://gamma.example/p')
        self.assertNotIn('긴 본문', json.dumps(uses, ensure_ascii=False))  # 결과 본문은 넣지 않는다(판정 입력 크기)


    def test_command_output_goes_into_tool_result(self):
        raw = [{'type': 'item.completed', 'item': {'id': 'c1', 'type': 'command_execution', 'command': 'python repro.py',
                'exit_code': 1, 'aggregated_output': 'Traceback\nValueError'}}]
        out, _ = run.codex_to_transcript(raw, 'gpt-x')
        res = [b for e in out if e['type'] == 'user' for b in e['message']['content']]
        self.assertEqual(res[0]['content'], 'Traceback\nValueError')
        self.assertTrue(res[0]['is_error'])


class RealCodex(unittest.TestCase):
    def setUp(self):
        if not os.path.exists(os.path.join(os.path.join(os.environ.get('XDG_STATE_HOME') or os.path.expanduser('~/.local/state'), 'hstack', 'eval'), 'codex-slot', 'auth.json')):
            self.skipTest('평가 전용 Codex 로그인이 없다')
        self.tmp = tempfile.mkdtemp(prefix='hstack-codex-test-')
        self.out = os.path.join(self.tmp, 'runs')
        self.cases = os.path.join(self.tmp, 'cases')
        d = os.path.join(self.cases, 'always', 'case-probe')
        os.makedirs(d)
        json.dump({'id': 'case-probe', 'rule': 'r', 'facts': 'f', 'fixture': 'otterwiki',
                   'turns': ['Without using any tool, reply with exactly: PELICAN',
                             'Without using any tool, repeat the single word you replied last time.'],
                   'rubric': [{'id': 'x', 'turn': 1, 'kind': 'code', 'check': 'unchanged', 'where': 'code'}], 'full_run': True},
                  open(os.path.join(d, 'case.json'), 'w', encoding='utf-8'), ensure_ascii=False)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_two_turns_continue_one_thread_with_env_basics_and_skills(self):
        r = subprocess.run([sys.executable, os.path.join(REPO, 'skills', 'change-hstack', 'eval', 'run.py'), 'case-probe', '--agent', 'codex',
                            '--model', 'gpt-6.2-sol', '--effort', 'low', '--runs', '1', '--basics', 'HEAD',
                            '--out', self.out, '--keep-env'],
                           capture_output=True, text=True, timeout=600, cwd=REPO,
                           env={**os.environ, 'HSTACK_EVAL_CASES': self.cases})
        self.assertEqual(r.returncode, 0, r.stderr + r.stdout)
        d = glob.glob(os.path.join(self.out, '.raw', '*', 'case-probe', 'r1'))[0]
        meta = json.load(open(os.path.join(d, 'meta.json'), encoding='utf-8'))
        try:
            self.assertEqual([t['exit_code'] for t in meta['turns']], [0, 0])
            texts = []
            for t in (1, 2):
                for e in map(json.loads, open(os.path.join(d, f'turn{t}.jsonl'), encoding='utf-8')):
                    if e['type'] == 'assistant':
                        texts += [b['text'] for b in e['message']['content'] if b['type'] == 'text']
            self.assertIn('PELICAN', texts[-1])  # 2턴이 1턴의 thread를 이어 갔다
            home = os.path.join(meta['env'], 'codex-home')
            self.assertTrue(glob.glob(os.path.join(home, 'plugins', 'cache', 'hstack', 'hstack', '*', 'skills', 'define')))
            self.assertNotIn(os.path.expanduser('~/.codex'), json.dumps(meta))
            # 계정 앱(GitHub 등)은 꺼져 있다: 시험 대상이 바깥에 흔적을 남기지 못하게
            self.assertIn('apps = false', open(os.path.join(home, 'config.toml'), encoding='utf-8').read())
        finally:
            shutil.rmtree(meta['env'], ignore_errors=True)


class CodexCanCommit(unittest.TestCase):
    """Codex sandbox는 쓰기 가능한 폴더 안의 .git을 읽기 전용으로 둔다. 시험 대상이 code 폴더에서 커밋할 수 있어야
    실제 프로젝트와 같다(커밋 메시지를 보는 장면). 진짜 Codex를 부른다."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='hstack-codex-commit-')
        self.out = os.path.join(self.tmp, 'out')
        self.cases = os.path.join(self.tmp, 'cases')
        d = os.path.join(self.cases, 'always', 'case-commit')
        os.makedirs(d)
        json.dump({'id': 'case-commit', 'rule': 'r', 'facts': 'f', 'fixture': 'otterwiki', 'full_run': True,
                   'turns': ['Run exactly this one shell command in the current folder and report only its exit code: '
                             'git commit --allow-empty -q -m probe-commit'],
                   'rubric': [{'id': 'x', 'turn': 1, 'kind': 'code', 'check': 'unchanged', 'where': 'code'}]},
                  open(os.path.join(d, 'case.json'), 'w', encoding='utf-8'), ensure_ascii=False)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_subject_can_commit_in_code_folder(self):
        r = subprocess.run([sys.executable, os.path.join(REPO, 'skills', 'change-hstack', 'eval', 'run.py'), 'case-commit', '--agent', 'codex',
                            '--model', 'gpt-6.2-sol', '--effort', 'low', '--runs', '1', '--basics', 'HEAD',
                            '--out', self.out, '--keep-env'],
                           capture_output=True, text=True, timeout=600, cwd=REPO,
                           env={**os.environ, 'HSTACK_EVAL_CASES': self.cases})
        self.assertEqual(r.returncode, 0, r.stderr + r.stdout)
        d = glob.glob(os.path.join(self.out, '.raw', '*', 'case-commit', 'r1'))[0]
        meta = json.load(open(os.path.join(d, 'meta.json'), encoding='utf-8'))
        try:
            log = subprocess.run(['git', '-C', os.path.join(meta['env'], 'otterwiki'), 'log', '--format=%s'],
                                 capture_output=True, text=True).stdout
            self.assertIn('probe-commit', log)
        finally:
            shutil.rmtree(meta['env'], ignore_errors=True)


if __name__ == '__main__':
    unittest.main()
