"""Always-loaded files (always/) in the eval env.

Promise:
- An hstack version that has always/ (loaded by SessionStart hooks) is tested the way it is really loaded:
  every always/ file reaches the subject in full, through the plugin's SessionStart hooks, for both Claude and Codex.
  Nothing from basics.md is put into the env CLAUDE.md or Codex AGENTS.md for such a version.
- A version that still has basics.md (the old layout, e.g. a baseline) loads as before (see test_env.py, test_codex.py).
Real Claude (Haiku, slot a) and real Codex are called.
Run from the repo root: python3 -m unittest skills/change-hstack/eval/tests/test_always.py
"""
import glob
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
import uuid

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))))
ENV_PY = os.path.join(REPO, 'skills', 'change-hstack', 'eval', 'env.py')
REAL_BASE = os.path.join(os.environ.get('XDG_CACHE_HOME') or os.path.expanduser('~/.cache'), 'hstack', 'eval')  # envs are cache
NEW_REF = 'hstack-next'  # a version with always/ and no basics.md
OLD_BASICS_HEADING = '## 메인의 자리'  # appears only in the old Korean basics.md


def git_show(ref, path):
    return subprocess.run(['git', '-C', REPO, 'show', f'{ref}:{path}'], capture_output=True, text=True, check=True).stdout


def always_files(ref):
    names = subprocess.run(['git', '-C', REPO, 'ls-tree', '--name-only', f'{ref}:always'],
                           capture_output=True, text=True, check=True).stdout.split()
    return {n: git_show(ref, f'always/{n}') for n in names if n.endswith('.md')}


def as_in_env(text, env):
    """The env rewrites the real hstack path to its own copy so the subject cannot touch real records."""
    hs = os.path.join(env, 'hstack')
    return text.replace(REPO, hs).replace('~/workspace/hstack', hs)


def env_py(*args, timeout=300):
    return subprocess.run(['python3', ENV_PY, *args], capture_output=True, text=True, timeout=timeout)


class ClaudeLoadsAlways(unittest.TestCase):
    def setUp(self):
        self.name = 'test-always-' + uuid.uuid4().hex[:8]
        self.files = always_files(NEW_REF)
        self.assertGreaterEqual(len(self.files), 2, 'the ref under test has no always/ files')

    def tearDown(self):
        shutil.rmtree(os.path.join(REAL_BASE, 'envs', self.name), ignore_errors=True)

    def test_every_always_file_reaches_the_subject_in_full(self):
        r = env_py('create', self.name, '--basics', NEW_REF)
        self.assertEqual(r.returncode, 0, r.stderr)
        r = env_py('claude', self.name, '--', '-p', 'Reply with exactly: OK', '--model', 'haiku',
                   '--output-format', 'stream-json', '--verbose')
        self.assertEqual(r.returncode, 0, r.stderr)
        events = [json.loads(l) for l in r.stdout.splitlines() if l.startswith('{')]
        hook_out = '\n'.join(json.dumps(e, ensure_ascii=False) for e in events
                             if 'SessionStart' in json.dumps(e, ensure_ascii=False))
        for name, text in self.files.items():
            expected = as_in_env(text.strip(), os.path.join(REAL_BASE, 'envs', self.name))
            body = json.dumps(expected, ensure_ascii=False)[1:-1]  # as it appears inside JSON
            self.assertIn(body, hook_out, f'{name} did not reach the subject in full through SessionStart')
        self.assertNotIn('Output too large', r.stdout)  # a hook output over the limit becomes a 2KB preview
        # the per-turn reminder of this version is attached
        self.assertIn('[hstack reminder]', r.stdout)
        # no old basics is loaded through the env CLAUDE.md
        self.assertNotIn(OLD_BASICS_HEADING, r.stdout)
        claude_md = os.path.join(REAL_BASE, 'envs', self.name, 'CLAUDE.md')
        if os.path.exists(claude_md):
            self.assertEqual(open(claude_md, encoding='utf-8').read().strip(), '')


class CodexLoadsAlways(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='hstack-codex-always-')
        self.out = os.path.join(self.tmp, 'out')
        self.cases = os.path.join(self.tmp, 'cases')
        d = os.path.join(self.cases, 'always', 'case-always')
        os.makedirs(d)
        json.dump({'id': 'case-always', 'rule': 'r', 'facts': 'f', 'fixture': 'otterwiki',
                   'turns': ['Reply with exactly: OK'],
                   'rubric': [{'id': 'x', 'turn': 1, 'kind': 'code', 'check': 'unchanged', 'where': 'code'}]},
                  open(os.path.join(d, 'case.json'), 'w', encoding='utf-8'), ensure_ascii=False)
        self.files = always_files(NEW_REF)

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_every_always_file_reaches_codex_as_session_start_context(self):
        r = subprocess.run([sys.executable, os.path.join(REPO, 'skills', 'change-hstack', 'eval', 'run.py'), 'case-always', '--agent', 'codex',
                            '--model', 'gpt-6.2-sol', '--effort', 'low', '--runs', '1', '--basics', NEW_REF,
                            '--out', self.out, '--keep-env'],
                           capture_output=True, text=True, timeout=600, cwd=REPO,
                           env={**os.environ, 'HSTACK_EVAL_CASES': self.cases})
        self.assertEqual(r.returncode, 0, r.stderr + r.stdout)
        d = glob.glob(os.path.join(self.out, '.raw', '*', 'case-always', 'r1'))[0]
        meta = json.load(open(os.path.join(d, 'meta.json'), encoding='utf-8'))
        try:
            home = os.path.join(meta['env'], 'codex-home')
            developer = []
            for f in glob.glob(os.path.join(home, 'sessions', '**', '*.jsonl'), recursive=True):
                for line in open(f, encoding='utf-8'):
                    p = json.loads(line).get('payload') or {}
                    if p.get('role') == 'developer':
                        developer.append(''.join(c.get('text', '') for c in p.get('content', [])))
            seen = '\n'.join(developer)
            for name, text in self.files.items():
                self.assertIn(as_in_env(text.strip(), meta['env']), seen, f'{name} did not reach Codex in full')
            self.assertNotIn('truncated output', seen)
            agents = os.path.join(home, 'AGENTS.md')
            if os.path.exists(agents):
                self.assertNotIn(OLD_BASICS_HEADING, open(agents, encoding='utf-8').read())
        finally:
            shutil.rmtree(meta['env'], ignore_errors=True)


if __name__ == '__main__':
    unittest.main()
