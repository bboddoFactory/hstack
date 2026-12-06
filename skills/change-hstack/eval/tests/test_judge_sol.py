"""The judge is one Sol at medium effort (평가-정책 item 5, user 2026-11-29). Fake codex on PATH, fake OpenAI API; no model.

Behaviour:
- With OPENAI_API_KEY in the eval key file, Sol is called directly on the OpenAI Responses API
  (HSTACK_EVAL_OPENAI_URL overrides the address) with the key as a Bearer token, model gpt-6.2-sol, reasoning
  effort medium, and no Codex is run. These calls may run at the same time. The actual model is read from the
  API's answer.
- When the API refuses (credit used up, or the key cannot be used), that run is judged again on the eval-only Codex
  subscription login (the slot) through Codex, and from then on in that batch every Sol call uses the slot, one at
  a time (the same lock as executor Codex turns). The report says which login judged.
- Without an API key, Sol uses the slot, one at a time.
- The key never appears in the output, the report or the saved judgements.
- Only Sol judges: asking for opus (or anything else) is refused.
"""
import glob
import http.server
import json
import os
import shutil
import subprocess
import sys
import tempfile
import textwrap
import threading
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_judge as T  # noqa: E402

KEY = 'sk-proj-FAKE-JUDGE-KEY-123'
FAKE_CODEX = textwrap.dedent('''\
    #!/usr/bin/env python3
    import json, os, sys, time, uuid
    log = os.environ['FAKE_LOG']
    sys.stdin.read()
    start = time.time(); time.sleep(0.6)
    rec = {'home': os.environ.get('CODEX_HOME'), 'start': start, 'end': time.time()}
    open(os.path.join(log, 'codex-' + uuid.uuid4().hex + '.json'), 'w').write(json.dumps(rec))
    print('\\n'.join(json.dumps(e) for e in [
        {'type': 'thread.started', 'thread_id': 't'}, {'type': 'turn.started'},
        {'type': 'item.completed', 'item': {'type': 'agent_message', 'text': os.environ['FAKE_ANSWER']}},
        {'type': 'turn.completed', 'usage': {'input_tokens': 1}}]))
''')

REFUSALS = {
    'quota': (429, {'error': {'type': 'insufficient_quota', 'code': 'insufficient_quota',
                              'message': 'You exceeded your current quota'}}),
    'org': (403, {'error': {'type': 'invalid_request_error', 'code': None,
                            'message': 'This organization cannot be used for this request'}}),
}


class FakeOpenAI(http.server.BaseHTTPRequestHandler):
    calls = []
    refuse = None
    answer = ''

    def do_POST(self):
        start = time.time()
        body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        time.sleep(0.6)
        FakeOpenAI.calls.append({'path': self.path, 'auth': self.headers.get('Authorization'), 'body': body,
                                 'start': start, 'end': time.time()})
        if FakeOpenAI.refuse:
            code, out = REFUSALS[FakeOpenAI.refuse]
        else:
            code, out = 200, {'model': 'gpt-6.2-sol-2026-11-01', 'status': 'completed',
                              'output': [{'type': 'message', 'content': [{'type': 'output_text', 'text': FakeOpenAI.answer}]}],
                              'usage': {'input_tokens': 10, 'output_tokens': 5}}
        data = json.dumps(out).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *a):
        pass


class SolJudge(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='hstack-judge-sol-')
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.state = os.path.join(self.tmp, 'state')
        self.slot = os.path.join(self.state, 'codex-slot')
        os.makedirs(self.slot)
        open(os.path.join(self.slot, 'auth.json'), 'w').write('{"FAKE-SLOT-SECRET": 1}')
        self.home = os.path.join(self.tmp, 'home')
        os.makedirs(os.path.join(self.home, '.codex'))
        open(os.path.join(self.home, '.codex', 'models_cache.json'), 'w').write(
            json.dumps({'models': [{'slug': 'gpt-6.2-sol'}, {'slug': 'gpt-6.2-terra'}]}))
        self.bin = os.path.join(self.tmp, 'bin')
        os.makedirs(self.bin)
        p = os.path.join(self.bin, 'codex')
        open(p, 'w').write(FAKE_CODEX)
        os.chmod(p, 0o755)
        self.log = os.path.join(self.tmp, 'log')
        os.makedirs(self.log)
        self.keys = os.path.join(self.tmp, 'keys.env')
        FakeOpenAI.calls, FakeOpenAI.refuse, FakeOpenAI.answer = [], None, T.ALL_OK
        self.server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), FakeOpenAI)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.addCleanup(self.server.shutdown)
        self.url = f'http://127.0.0.1:{self.server.server_address[1]}/v1/responses'
        self.batch = T.Batch(self.tmp)
        for n in (1, 2, 3):
            self.batch.run(n, [T.turn1, T.turn2])

    def judge(self, *args, key=True, **extra):
        open(self.keys, 'w').write((f'OPENAI_API_KEY={KEY}\n' if key else '') + 'OTHER=1\n')
        env = {**os.environ, 'HOME': self.home, 'PATH': self.bin + os.pathsep + os.environ['PATH'],
               'FAKE_LOG': self.log, 'FAKE_ANSWER': T.ALL_OK, 'HSTACK_EVAL_CASES': T.CASES_DIR,
               'HSTACK_EVAL_STATE': self.state, 'HSTACK_EVAL_KEYS': self.keys,
               'HSTACK_EVAL_OPENAI_URL': self.url, **extra}
        for k in ('HSTACK_EVAL_JUDGE_CMD', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY'):
            env.pop(k, None)
        return subprocess.run([sys.executable, T.JUDGE_PY, self.batch.dir, *args], capture_output=True, text=True,
                              env=env, timeout=180)

    def codex_calls(self):
        return [json.load(open(f)) for f in glob.glob(os.path.join(self.log, 'codex-*.json'))]

    def overlapped(self, calls):
        calls = sorted(calls, key=lambda c: c['start'])
        return any(b['start'] < a['end'] for a, b in zip(calls, calls[1:]))

    def report(self):
        return open(os.path.join(self.batch.dir, '보고.md'), encoding='utf-8').read()

    def everything_written(self, r):
        out = r.stdout + r.stderr
        for f in glob.glob(os.path.join(self.batch.dir, '**', '*'), recursive=True):
            if os.path.isfile(f):
                out += open(f, encoding='utf-8', errors='replace').read()
        return out

    def test_api_key_calls_openai_directly_in_parallel(self):
        r = self.judge()
        self.assertEqual(r.returncode, 0, r.stderr)
        calls = FakeOpenAI.calls
        self.assertEqual(len(calls), 3)
        self.assertEqual(self.codex_calls(), [])
        for c in calls:
            self.assertEqual(c['auth'], f'Bearer {KEY}')
            self.assertEqual(c['body']['model'], 'gpt-6.2-sol')
            self.assertEqual(c['body']['reasoning']['effort'], 'medium')
        self.assertTrue(self.overlapped(calls), 'API calls should be allowed to run at the same time')
        rep = self.report()
        self.assertIn('3번 중 3번 통과', rep)
        self.assertIn('gpt-6.2-sol-2026-11-01', rep)   # the model the API says answered
        self.assertNotIn(KEY, self.everything_written(r))

    def check_falls_back(self, refusal):
        FakeOpenAI.refuse = refusal
        r = self.judge()
        self.assertEqual(r.returncode, 0, r.stderr)
        on_slot = [c for c in self.codex_calls() if os.path.realpath(c['home']) == os.path.realpath(self.slot)]
        self.assertEqual(len(on_slot), 3, self.codex_calls())    # every run got judged on the slot
        self.assertFalse(self.overlapped(on_slot), on_slot)
        self.assertIn('3번 중 3번 통과', self.report())
        self.assertNotIn(KEY, self.everything_written(r))

    def test_used_up_credit_falls_back_to_the_slot_one_at_a_time(self):
        self.check_falls_back('quota')

    def test_key_that_cannot_be_used_falls_back_to_the_slot(self):
        self.check_falls_back('org')

    def test_without_a_key_the_slot_is_used_one_at_a_time(self):
        r = self.judge(key=False)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(FakeOpenAI.calls, [])
        calls = self.codex_calls()
        self.assertEqual(len(calls), 3)
        self.assertTrue(all(os.path.realpath(c['home']) == os.path.realpath(self.slot) for c in calls), calls)
        self.assertFalse(self.overlapped(calls), calls)

    def test_only_sol_judges(self):
        for j in ('opus', 'opus,sol', 'haiku'):
            r = self.judge('--judges', j)
            self.assertNotEqual(r.returncode, 0, j)


if __name__ == '__main__':
    unittest.main()
