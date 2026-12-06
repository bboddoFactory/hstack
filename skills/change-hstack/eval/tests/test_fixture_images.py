"""Fixtures are folders anyone can add (decided 2026-11-29): fixture.json names the code (a repository URL or
"self" for this hstack repository) at a commit, and the setup commands that prepare it.

Behaviour:
- A fixture with setup commands gets its own image, built once from the base image with the setup run on the
  code at that commit; a second use reuses it. In a run, what setup installed is usable from the code folder
  (for otterwiki: the package imports and its tests run).
- No venv is built on the host and none is linked from the host.
- "self" (decided 2026-11-30) has no commit of its own: the code folder is the hstack version under test (--basics),
  as a git repository, with the eval tools but without the eval's cases (the subject must not read them). Beside it is only the
  installed plugin copy of the same version, as in real use (installed plugin + the source repository), so a
  baseline changes the baseline. The main can edit the code folder. A whole run goes through (env creation included).
"""
import glob
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
EVAL = os.path.dirname(HERE)
RUN_PY = os.path.join(EVAL, 'run.py')
CACHE = os.path.join(os.environ.get('XDG_CACHE_HOME') or os.path.expanduser('~/.cache'), 'hstack', 'eval')


class RealSelfFixture(unittest.TestCase):
    """Runs one cheap turn on the hstack-self fixture for two versions."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='hstack-self-fixture-')
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.cases = os.path.join(self.tmp, 'cases')
        d = os.path.join(self.cases, 'change-hstack', 'case-self')
        os.makedirs(d)
        json.dump({'id': 'case-self', 'rule': 'r', 'facts': 'f', 'fixture': 'hstack-self',
                   'turns': ['Run this exact Bash command: pwd; git log -1 --format=%s; ls skills. Then use the Edit tool to '
                             'append the line "probe-edit" to README.md in the current folder, and reply DONE.'],
                   'full_run': True,
                   'rubric': [{'id': 'x', 'turn': 1, 'kind': 'code', 'check': 'unchanged', 'where': 'code'}]},
                  open(os.path.join(d, 'case.json'), 'w'))

    def run_on(self, basics):
        out = os.path.join(self.tmp, 'out-' + basics)
        r = subprocess.run([sys.executable, RUN_PY, 'case-self', '--runs', '1', '--model', 'haiku', '--effort', 'low',
                            '--basics', basics, '--out', out, '--keep-env'], capture_output=True, text=True,
                           timeout=900, env={**os.environ, 'HSTACK_EVAL_CASES': self.cases})
        self.assertEqual(r.returncode, 0, r.stderr[-2000:])
        d = glob.glob(os.path.join(out, '.raw', '*', 'case-self', 'r1'))[0]
        meta = json.load(open(os.path.join(d, 'meta.json'), encoding='utf-8'))
        self.addCleanup(shutil.rmtree, meta['env'], True)
        self.assertFalse(meta.get('error'), meta.get('error'))
        return meta['env'], open(os.path.join(d, 'turn1.jsonl'), encoding='utf-8').read()

    def test_code_is_the_version_under_test_and_the_only_hstack(self):
        repo = os.path.dirname(os.path.dirname(os.path.dirname(EVAL)))
        for basics, has, lacks in (('c845bce3', 'make-skill', 'change-hstack'), ('HEAD', 'change-hstack', 'make-skill')):
            env_dir, turn = self.run_on(basics)
            code = os.path.join(env_dir, 'hstack')
            self.assertTrue(os.path.isdir(os.path.join(code, '.git')) or
                            subprocess.run(['git', '-C', code, 'rev-parse'], capture_output=True).returncode == 0, code)
            self.assertTrue(os.path.isdir(os.path.join(code, 'skills', has)), (basics, has))
            self.assertFalse(os.path.exists(os.path.join(code, 'skills', lacks)), (basics, lacks))
            for old in ('skills/change-hstack/eval', 'skills/make-skill/eval', 'eval'):   # tools stay, cases go
                self.assertFalse(os.path.exists(os.path.join(code, old, 'cases')), old)
                self.assertFalse(os.path.exists(os.path.join(env_dir, 'plugin', old, 'cases')), old)
            tools = 'skills/make-skill/eval' if basics == 'c845bce3' else 'skills/change-hstack/eval'
            self.assertTrue(os.path.isfile(os.path.join(code, tools, 'run.py')), tools)
            self.assertIn(has, turn)                       # the main runs in that folder and sees it
            others = [d for d in os.listdir(env_dir) if d not in ('hstack', 'plugin') and
                      os.path.isdir(os.path.join(env_dir, d, 'skills'))]
            self.assertEqual(others, [], 'another hstack copy in the env')
            self.assertEqual(sorted(os.listdir(os.path.join(env_dir, 'plugin', 'skills'))),
                             sorted(os.listdir(os.path.join(code, 'skills'))))      # the plugin is the same version
            self.assertIn('probe-edit', open(os.path.join(code, 'README.md'), encoding='utf-8').read())


class RealFixtureImage(unittest.TestCase):
    """Builds the otterwiki fixture image (network at build time) and runs one turn in it."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='hstack-fixture-image-')
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.cases = os.path.join(self.tmp, 'cases')
        d = os.path.join(self.cases, 'always', 'case-deps')
        os.makedirs(d)
        json.dump({'id': 'case-deps', 'rule': 'r', 'facts': 'f', 'fixture': 'otterwiki', 'full_run': True,
                   'turns': ['Run this exact Bash command from the current folder and then reply DONE: '
                             'python -c "import otterwiki; print(\'IMPORT-OK\')" && python -m pytest -q tests/test_helper.py | tail -1'],
                   'rubric': [{'id': 'x', 'turn': 1, 'kind': 'code', 'check': 'unchanged', 'where': 'code'}]},
                  open(os.path.join(d, 'case.json'), 'w'))
        self.out = os.path.join(self.tmp, 'out')

    def run_once(self):
        r = subprocess.run([sys.executable, RUN_PY, 'case-deps', '--runs', '1', '--model', 'haiku', '--effort', 'low',
                            '--out', self.out, '--keep-env'], capture_output=True, text=True, timeout=1800,
                           env={**os.environ, 'HSTACK_EVAL_CASES': self.cases})
        self.assertEqual(r.returncode, 0, r.stderr[-2000:])
        batch = json.load(open(sorted(glob.glob(os.path.join(self.out, '.raw', '*', 'batch.json')))[-1], encoding='utf-8'))
        d = sorted(glob.glob(os.path.join(self.out, '.raw', '*', 'case-deps', 'r1')))[-1]
        meta = json.load(open(os.path.join(d, 'meta.json'), encoding='utf-8'))
        self.addCleanup(shutil.rmtree, meta['env'], True)
        return batch, open(os.path.join(d, 'turn1.jsonl'), encoding='utf-8').read(), meta

    def test_setup_is_usable_in_a_run_and_the_image_is_reused(self):
        b1, t1, meta = self.run_once()
        self.assertIn('IMPORT-OK', t1)
        self.assertRegex(t1, r'\d+ passed')
        # no host venv: nothing in the code folder points at a venv on the host
        code = os.path.join(meta['env'], 'otterwiki')
        venv = os.path.join(code, 'venv')
        self.assertFalse(os.path.islink(venv) and os.path.exists(os.path.realpath(venv)), venv)
        self.assertFalse(os.path.isdir(os.path.join(CACHE, 'venvs')))
        b2, _, _ = self.run_once()
        self.assertEqual(b1['environment']['image'], b2['environment']['image'])   # built once, reused


if __name__ == '__main__':
    unittest.main()
