"""실제 판정자 호출 경로(call_claude, call_codex)의 안쪽 테스트. 가짜 claude·codex 실행 파일을 PATH 앞에 둔다.

모델을 부르지 않는다. 확인하는 것: 부르는 명령 인수, 부모 세션 환경 변수 거르기, 분리된 CODEX_HOME,
Codex 이벤트에 도구 호출이 있으면 답이 무효, 로그인 파일 내용이 어디에도 새지 않는다.
실행: 저장소 루트에서 python3 -m unittest skills/change-hstack/eval/tests/test_judge_calls.py
"""
import glob
import json
import os
import shutil
import subprocess
import sys
import tempfile
import textwrap
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_judge as T  # noqa: E402

FAKE_CLAUDE = textwrap.dedent('''\
    #!/usr/bin/env python3
    import json, os, sys, uuid
    log = os.environ['FAKE_LOG']
    n = uuid.uuid4().hex  # calls may run in parallel; a count-based name lets them overwrite each other
    with open(os.path.join(log, f'claude-{n}.json'), 'w') as f:
        json.dump({'argv': sys.argv[1:], 'env': {k: v for k, v in os.environ.items() if k.startswith('CLAUDE')},
                   'stdin_head': sys.stdin.read()[:40]}, f)
    answer = json.loads(os.environ['FAKE_ANSWER'])
    print(json.dumps({'type': 'result', 'is_error': False, 'result': '', 'structured_output': answer,
                      'total_cost_usd': 0.5, 'modelUsage': {'claude-opus-5-5': {}}}))
''')
FAKE_CODEX = textwrap.dedent('''\
    #!/usr/bin/env python3
    import json, os, sys, uuid
    log = os.environ['FAKE_LOG']
    n = uuid.uuid4().hex  # calls may run in parallel; a count-based name lets them overwrite each other
    with open(os.path.join(log, f'codex-{n}.json'), 'w') as f:
        json.dump({'argv': sys.argv[1:], 'codex_home': os.environ.get('CODEX_HOME'),
                   'stdin_head': sys.stdin.read()[:40]}, f)
    home = os.environ.get('CODEX_HOME')
    if home and os.environ.get('FAKE_CODEX_MODE') != 'nosession' and '--ephemeral' not in sys.argv:
        d = os.path.join(home, 'sessions', '2026', '11', '21')
        os.makedirs(d, exist_ok=True)
        with open(os.path.join(d, 'rollout-2026-11-21T00-00-00-thread-abc.jsonl'), 'w') as f:
            f.write(json.dumps({'type': 'session_meta', 'payload': {'id': 'thread-abc'}}) + '\\n')
            f.write(json.dumps({'type': 'turn_context', 'payload': {'model': 'gpt-6.2-sol-real', 'effort': 'medium'}}) + '\\n')
    ev = [{'type': 'thread.started', 'thread_id': 'thread-abc'}, {'type': 'turn.started'},
          {'type': 'item.completed', 'item': {'type': 'error', 'message': 'deprecated 안내'}}]
    if os.environ.get('FAKE_CODEX_MODE') == 'tool':
        ev.append({'type': 'item.started', 'item': {'type': 'command_execution', 'command': 'ls'}})
    ev += [{'type': 'item.completed', 'item': {'type': 'agent_message', 'text': os.environ['FAKE_ANSWER']}},
           {'type': 'turn.completed', 'usage': {'input_tokens': 1}}]
    print('\\n'.join(json.dumps(e) for e in ev))
''')


def write(path, text):
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)


def read(path):
    with open(path, encoding='utf-8') as f:
        return f.read()


class RealCallPaths(unittest.TestCase):

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='hstack-judgecall-test-')
        self.home = os.path.join(self.tmp, 'home')
        os.makedirs(os.path.join(self.home, '.codex'))
        write(os.path.join(self.home, '.codex', 'auth.json'), '{"FAKE-SECRET": 1}')
        self.state = os.path.join(self.home, '.local', 'state', 'hstack', 'eval')
        self.slot = os.path.join(self.state, 'codex-slot')
        os.makedirs(self.slot)
        write(os.path.join(self.slot, 'auth.json'), '{"FAKE-SLOT-SECRET": 1}')
        write(os.path.join(self.home, '.codex', 'models_cache.json'),
              json.dumps({'models': [{'slug': 'gpt-6-sol'}, {'slug': 'gpt-6.2-sol'}, {'slug': 'gpt-6.2-terra'}]}))
        self.bin = os.path.join(self.tmp, 'bin')
        os.makedirs(self.bin)
        for name, body in (('claude', FAKE_CLAUDE), ('codex', FAKE_CODEX)):
            write(os.path.join(self.bin, name), body)
            os.chmod(os.path.join(self.bin, name), 0o755)
        self.log = os.path.join(self.tmp, 'log')
        os.makedirs(self.log)
        self.batch = T.Batch(self.tmp)
        self.batch.run(1, [T.turn1, T.turn2])

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def judge(self, *args, **extra):
        env = {**os.environ, 'HOME': self.home, 'PATH': self.bin + os.pathsep + os.environ['PATH'],
               'FAKE_LOG': self.log, 'FAKE_ANSWER': T.ALL_OK, 'HSTACK_EVAL_CASES': T.CASES_DIR,
               'HSTACK_EVAL_STATE': self.state, 'HSTACK_EVAL_KEYS': os.path.join(self.tmp, 'no-keys.env'), **extra}
        for k in ('HSTACK_EVAL_JUDGE_CMD', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY'):
            env.pop(k, None)
        return subprocess.run([sys.executable, T.JUDGE_PY, self.batch.dir, *args], capture_output=True, text=True, env=env,
                              timeout=120)

    def calls(self, kind):
        return [json.loads(read(os.path.join(self.log, f))) for f in sorted(os.listdir(self.log)) if f.startswith(kind)]

    def report(self):
        return read(os.path.join(self.batch.dir, '보고.md'))

    def test_commands_env_and_isolated_codex_home(self):
        r = self.judge()
        self.assertEqual(r.returncode, 0, r.stderr)
        (x,) = self.calls('codex')
        self.assertEqual(x['argv'][x['argv'].index('-m') + 1], 'gpt-6.2-sol')
        self.assertIn('model_reasoning_effort=medium', x['argv'])
        self.assertEqual(x['argv'][x['argv'].index('--sandbox') + 1], 'read-only')
        self.assertIn('--output-schema', x['argv'])
        # Codex 판정자는 평가 전용 로그인(codex-slot)을 그대로 쓴다. 사용자 ~/.codex/auth.json을 어디에도 복사하지 않는다.
        self.assertEqual(x['codex_home'], self.slot)
        self.assertNotIn('--ephemeral', x['argv'])  # 세션 기록을 남겨 실제 모델을 읽는다
        copies = [f for f in glob.glob(os.path.join(self.home, '.cache', '**', 'auth.json'), recursive=True)
                  if 'FAKE-SECRET' in read(f)]
        self.assertEqual(copies, [])
        self.assertEqual(sorted(os.listdir(os.path.join(self.home, '.codex'))), ['auth.json', 'models_cache.json'])
        self.assertIn('1번 중 1번 통과', self.report())
        out = r.stdout + r.stderr + self.report()
        self.assertNotIn('FAKE-SECRET', out)
        self.assertNotIn('FAKE-SLOT-SECRET', out)

    def test_codex_judge_without_eval_login_fails_without_copying(self):
        os.remove(os.path.join(self.slot, 'auth.json'))
        self.judge()
        self.assertEqual(self.calls('codex'), [])  # 로그인이 없으면 Codex를 부르지 않는다
        self.assertFalse(os.path.exists(os.path.join(self.slot, 'auth.json')))  # 사용자 로그인으로 채우지 않는다
        judged = glob.glob(os.path.join(self.batch.dir, '*', 'r1', 'judge', 'sol-*.json'))
        self.assertTrue(judged)
        self.assertIn('codex login', read(judged[0]))

    def test_unknown_judge_is_refused(self):
        r = self.judge('--judges', 'haiku')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('haiku', r.stderr)

    def model_line(self):
        (line,) = [l for l in self.report().splitlines() if l.startswith('| 판정자 실제 모델')]
        return line

    def test_actual_judge_models_are_read_and_saved(self):
        # Sol's actual model is read from the judge's Codex session record, not the requested name.
        r = self.judge()
        self.assertEqual(r.returncode, 0, r.stderr)
        line = self.model_line()
        self.assertIn('sol: gpt-6.2-sol-real (effort medium)', line)
        self.assertNotIn('미확인', line)
        saved = [json.loads(read(f)) for f in glob.glob(os.path.join(self.batch.dir, T.CASE_ID, 'r1', 'judge', 'sol-*.json'))]
        self.assertEqual([(x['actual_model'], x['actual_effort']) for x in saved], [('gpt-6.2-sol-real', 'medium')])

    def test_sol_model_is_unverified_without_session_file(self):
        r = self.judge(FAKE_CODEX_MODE='nosession')
        self.assertEqual(r.returncode, 0, r.stderr)
        line = self.model_line()
        self.assertIn('sol: 미확인', line)
        self.assertNotIn('gpt-6.2-sol', line)  # 요청한 이름을 실제처럼 쓰지 않는다
        self.assertIn('1번 중 1번 통과', self.report())

    def test_old_judgement_file_without_model_reads_as_unverified(self):
        r = self.judge()
        self.assertEqual(r.returncode, 0, r.stderr)
        for f in glob.glob(os.path.join(self.batch.dir, T.CASE_ID, 'r1', 'judge', 'sol-*.json')):
            data = json.loads(read(f))
            del data['actual_model'], data['actual_effort']
            write(f, json.dumps(data, ensure_ascii=False))
        r = self.judge()  # 같은 지시라 저장된 판정을 다시 쓴다
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(len(self.calls('codex')), 1)
        self.assertIn('sol: 미확인', self.model_line())

    def test_codex_tool_call_invalidates_answer(self):
        r = self.judge(FAKE_CODEX_MODE='tool')
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(len(self.calls('codex')), 2)  # 한 번 다시 부르고
        self.assertIn('판정 실패', self.report())  # 그래도 도구를 부르면 통과로 세지 않는다
        self.assertIn('1번 중 0번 통과', self.report())


if __name__ == '__main__':
    unittest.main()
