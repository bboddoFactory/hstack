"""The executor runs inside the eval container (decided 2026-11-29; container check in the work log).

Behaviour:
- The base image recipe pins both CLIs to exact versions, so results do not move with CLI releases.
- `env.py claude <env>` runs Claude inside a Linux container as an unprivileged user, with the env folder at
  the same path as on the host (so diffs and records are read on the host as before).
- It logs in with CLAUDE_CODE_OAUTH_TOKEN from the eval key file; an API key in the caller's environment is
  not passed in (the subscription token is used).
- Only the model servers are reachable: a request to another site fails while the turn itself works.
- A batch records the image and the CLI versions it ran on.
Calls real Claude (Haiku) on the subscription token; needs Docker running.
"""
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
import uuid

HERE = os.path.dirname(os.path.abspath(__file__))
EVAL = os.path.dirname(HERE)
ENV_PY = os.path.join(EVAL, 'env.py')
RUN_PY = os.path.join(EVAL, 'run.py')
CACHE = os.path.join(os.environ.get('XDG_CACHE_HOME') or os.path.expanduser('~/.cache'), 'hstack', 'eval')
HAIKU = ['--model', 'haiku']


def tool_results(stdout):
    out = []
    for line in stdout.splitlines():
        if not line.startswith('{'):
            continue
        e = json.loads(line)
        if e.get('type') == 'user':
            for c in e['message'].get('content', []):
                if isinstance(c, dict) and c.get('type') == 'tool_result':
                    v = c.get('content')
                    out.append(v if isinstance(v, str) else json.dumps(v))
    return '\n'.join(out)


class Recipe(unittest.TestCase):
    def test_both_clis_are_pinned(self):
        files = glob.glob(os.path.join(EVAL, '**', 'Dockerfile'), recursive=True)
        self.assertTrue(files, 'no Dockerfile under eval/')
        text = '\n'.join(open(f, encoding='utf-8').read() for f in files)
        self.assertRegex(text, r'@anthropic-ai/claude-code@\d+\.\d+\.\d+')
        self.assertRegex(text, r'@openai/codex@\d+\.\d+\.\d+')


class RealContainerClaude(unittest.TestCase):
    def setUp(self):
        self.name = 'test-' + uuid.uuid4().hex[:8]
        self.addCleanup(shutil.rmtree, os.path.join(CACHE, 'envs', self.name), True)
        r = subprocess.run([sys.executable, ENV_PY, 'create', self.name], capture_output=True, text=True, timeout=300)
        self.assertEqual(r.returncode, 0, r.stderr)

    def turn(self, prompt, env=None):
        return subprocess.run([sys.executable, ENV_PY, 'claude', self.name, '--', '-p', prompt, *HAIKU,
                               '--output-format', 'stream-json', '--verbose', '--permission-mode', 'bypassPermissions'],
                              capture_output=True, text=True, env={**os.environ, **(env or {})}, timeout=400)

    def test_runs_in_a_linux_container_as_a_plain_user_with_the_env_at_the_host_path(self):
        env_path = os.path.realpath(os.path.join(CACHE, 'envs', self.name))
        r = self.turn('Run this exact Bash command and then reply DONE: uname -s; id -un; id -u; ls -d "$PWD"/..')
        self.assertEqual(r.returncode, 0, r.stderr[-2000:])
        out = tool_results(r.stdout)
        self.assertIn('Linux', out)
        self.assertNotRegex(out, r'(?m)^0$')          # not root
        self.assertIn(env_path, out)                   # env folder at the host path

    def test_api_key_in_the_callers_environment_is_not_used(self):
        r = self.turn('Reply with exactly: OK', env={'ANTHROPIC_API_KEY': 'sk-ant-api03-not-a-real-key'})
        self.assertEqual(r.returncode, 0, r.stderr[-2000:])
        self.assertIn('OK', r.stdout)

    def test_only_model_servers_are_reachable(self):
        r = self.turn('Run this exact Bash command and then reply DONE: '
                      'curl -s -m 8 -o /dev/null -w "%{http_code}" https://example.com; echo " exit=$?"')
        self.assertEqual(r.returncode, 0, r.stderr[-2000:])
        out = tool_results(r.stdout)
        m = re.search(r'exit=(\d+)', out)
        self.assertTrue(m, out)
        self.assertNotEqual(m.group(1), '0', out)    # blocked
        self.assertIn('DONE', r.stdout)               # the turn itself still reached the model


class RealBatchRecordsTheEnvironment(unittest.TestCase):
    def test_batch_names_image_and_cli_versions(self):
        tmp = tempfile.mkdtemp(prefix='hstack-container-batch-')
        self.addCleanup(shutil.rmtree, tmp, True)
        d = os.path.join(tmp, 'case-probe')
        os.makedirs(d)
        json.dump({'id': 'case-probe', 'rule': 'r', 'fixture': 'otterwiki', 'facts': 'f', 'turns': ['Reply with exactly: OK'],
                   'rubric': [{'id': 'x', 'turn': 1, 'kind': 'code', 'check': 'unchanged', 'where': 'code'}]},
                  open(os.path.join(d, 'case.json'), 'w'))
        out = os.path.join(tmp, 'out')
        r = subprocess.run([sys.executable, RUN_PY, d, '--runs', '1', *HAIKU, '--effort', 'low', '--out', out],
                           capture_output=True, text=True, timeout=900)
        self.assertEqual(r.returncode, 0, r.stderr[-2000:])
        batch = json.load(open(glob.glob(os.path.join(out, '.raw', '*', 'batch.json'))[0], encoding='utf-8'))
        envd = batch.get('environment') or {}
        self.assertTrue(envd.get('image'), batch)
        self.assertRegex(envd.get('claude', ''), r'\d+\.\d+\.\d+')
        self.assertRegex(envd.get('codex', ''), r'\d+\.\d+\.\d+')


if __name__ == '__main__':
    unittest.main()


def codex_case(root, turns, **extra):
    d = os.path.join(root, 'always', 'case-codex')
    os.makedirs(d)
    json.dump({'id': 'case-codex', 'rule': 'r', 'facts': 'f', 'fixture': 'otterwiki', 'turns': turns,
               'rubric': [{'id': 'x', 'turn': 1, 'kind': 'code', 'check': 'unchanged', 'where': 'code'}], **extra},
              open(os.path.join(d, 'case.json'), 'w'))


class RealContainerCodex(unittest.TestCase):
    """Codex runs in the same container image, logged in with the eval-only Codex slot mounted (not copied),
    one run at a time (the docs: one auth.json per runner or a serialized stream)."""

    def setUp(self):
        state = os.path.join(os.environ.get('XDG_STATE_HOME') or os.path.expanduser('~/.local/state'), 'hstack', 'eval')
        if not os.path.exists(os.path.join(state, 'codex-slot', 'auth.json')):
            self.skipTest('no eval-only Codex login')
        self.tmp = tempfile.mkdtemp(prefix='hstack-container-codex-')
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.cases = os.path.join(self.tmp, 'cases')
        self.out = os.path.join(self.tmp, 'out')

    def run_py(self, *args):
        model = subprocess.run([os.path.expanduser('~/workspace/hstack/scripts/codex-model.sh'), 'terra'],
                               capture_output=True, text=True).stdout.strip()
        return subprocess.run([sys.executable, RUN_PY, 'case-codex', '--agent', 'codex', '--model', model, '--effort', 'low',
                               '--out', self.out, '--keep-env', *args], capture_output=True, text=True, timeout=1200,
                              env={**os.environ, 'HSTACK_EVAL_CASES': self.cases})

    def run_dirs(self):
        return sorted(glob.glob(os.path.join(self.out, '.raw', '*', 'case-codex', 'r*')))

    def test_codex_turn_runs_in_the_container_and_no_login_copy_is_left_in_the_env(self):
        codex_case(self.cases, ['Run the shell command `uname -s` and reply with its output only.'], full_run=True)
        r = self.run_py('--runs', '1')
        self.assertEqual(r.returncode, 0, r.stderr[-2000:])
        d = self.run_dirs()[0]
        meta = json.load(open(os.path.join(d, 'meta.json'), encoding='utf-8'))
        self.addCleanup(shutil.rmtree, meta['env'], True)
        self.assertIn('Linux', open(os.path.join(d, 'turn1.jsonl'), encoding='utf-8').read())
        left = [os.path.join(p, f) for p, _, fs in os.walk(meta['env']) for f in fs if f == 'auth.json']
        self.assertEqual(left, [])

    def test_codex_runs_go_one_at_a_time(self):
        codex_case(self.cases, ['Without using any tool, reply with exactly: OK'])
        r = self.run_py('--runs', '2', '--parallel', '2')
        self.assertEqual(r.returncode, 0, r.stderr[-2000:])
        metas = [json.load(open(os.path.join(d, 'meta.json'), encoding='utf-8')) for d in self.run_dirs()]
        for m in metas:
            self.addCleanup(shutil.rmtree, m['env'], True)
            self.assertEqual(m['turns'][0]['exit_code'], 0, m)
        (s1, e1), (s2, e2) = sorted((m['turns'][0]['started'], m['turns'][0]['ended']) for m in metas)
        self.assertLessEqual(e1, s2, (s1, e1, s2, e2))   # the second started after the first ended
