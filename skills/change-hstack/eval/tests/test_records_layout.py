"""The eval env for an hstack version whose records live outside the repository (it has records/records.py).

Promise:
- Such a version gets its records root at <env>/records (the project at <env>/records/<project>), not under
  <env>/hstack/data/. The subject (Claude and Codex) gets HSTACK_RECORDS=<env>/records, whatever the runner's own
  environment says, so records.py and the Stop hook never touch the user's real records.
- An older version (no records/records.py) keeps <env>/hstack/data/story-map/<project> and gets no HSTACK_RECORDS.
- The Codex home of such a version registers that version's Stop hook (hooks.json), like SessionStart.
- After every turn the runner writes turn<N>-records-lint.txt: the output of that version's
  `records.py lint <project records>` (empty when clean). Older versions write nothing.
- Code check {"kind": "code", "check": "lint", "turn": N}: empty lint file -> 충족, non-empty -> 위반, missing -> 확인 불가.
Real Claude (Haiku, slot a) and real Codex are called in the Real* classes.
Run from the repo root: python3 -m unittest skills/change-hstack/eval/tests/test_records_layout.py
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
sys.path.insert(0, os.path.join(REPO, 'skills', 'change-hstack', 'eval'))
import env as envmod  # noqa: E402
import judge  # noqa: E402

ENV_PY = os.path.join(REPO, 'skills', 'change-hstack', 'eval', 'env.py')
RUN_PY = os.path.join(REPO, 'skills', 'change-hstack', 'eval', 'run.py')
NEW_REF = 'hstack-next'   # has records/records.py
OLD_REF = 'always-v2'     # before records/ existed
REAL_DEFAULT_ROOT = os.path.expanduser('~/.local/share/hstack/projects')


def env_py(*args):
    return subprocess.run([sys.executable, ENV_PY, *args], capture_output=True, text=True, timeout=300)


class EnvLayout(unittest.TestCase):
    def make(self, ref):
        name = 'test-layout-' + uuid.uuid4().hex[:8]
        r = env_py('create', name, '--basics', ref)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.addCleanup(shutil.rmtree, envmod.env_dir(name), True)
        return name, envmod.env_dir(name)

    def test_new_version_records_root_is_outside_the_hstack_copy_and_the_subject_is_pointed_at_it(self):
        name, env = self.make(NEW_REF)
        self.assertFalse(os.path.exists(os.path.join(env, 'hstack', 'data', 'story-map')))
        old = os.environ.get('HSTACK_RECORDS')
        os.environ['HSTACK_RECORDS'] = '/somewhere/real/records'  # the runner's own setting must not leak
        try:
            _, claude_env, _, _ = envmod.launch(name, ['-p', 'x'])
            self.assertEqual(claude_env.get('HSTACK_RECORDS'), os.path.join(env, 'records'))
            envmod.make_codex_home(name)
            _, codex_env, _ = envmod.launch_codex(name, 'x', 'gpt-6.2-sol', 'low')
            self.assertEqual(codex_env.get('HSTACK_RECORDS'), os.path.join(env, 'records'))
        finally:
            if old is None:
                os.environ.pop('HSTACK_RECORDS', None)
            else:
                os.environ['HSTACK_RECORDS'] = old

    def test_old_version_keeps_data_story_map_and_no_records_variable(self):
        name, env = self.make(OLD_REF)
        self.assertTrue(os.path.isdir(os.path.join(env, 'hstack', 'data', 'story-map')))
        old = os.environ.get('HSTACK_RECORDS')
        os.environ['HSTACK_RECORDS'] = '/somewhere/real/records'
        try:
            _, claude_env, _, _ = envmod.launch(name, ['-p', 'x'])
            self.assertNotIn('HSTACK_RECORDS', claude_env)
        finally:
            if old is None:
                os.environ.pop('HSTACK_RECORDS', None)
            else:
                os.environ['HSTACK_RECORDS'] = old

    def test_codex_home_registers_the_versions_stop_hook(self):
        name, env = self.make(NEW_REF)
        home = envmod.make_codex_home(name)
        hooks = json.load(open(os.path.join(home, 'hooks.json'), encoding='utf-8'))['hooks']
        stop = json.dumps(hooks.get('Stop'))
        self.assertIn(os.path.join(env, 'hstack', 'hooks', 'records-check.py'), stop)
        self.assertNotIn('CLAUDE_PLUGIN_ROOT', stop)


class LintCheck(unittest.TestCase):
    def setUp(self):
        self.run = tempfile.mkdtemp(prefix='lint-check-')
        self.addCleanup(shutil.rmtree, self.run, True)

    def v(self):
        return judge.code_verdict({'kind': 'code', 'check': 'lint', 'turn': 1}, self.run)

    def test_clean_lint_is_met(self):
        open(os.path.join(self.run, 'turn1-records-lint.txt'), 'w').close()
        self.assertEqual(self.v(), '충족')

    def test_problems_are_a_violation(self):
        with open(os.path.join(self.run, 'turn1-records-lint.txt'), 'w') as f:
            f.write('<records>/tasks/page-tags/log.md:3: not a log line\n')
        self.assertEqual(self.v(), '위반')

    def test_missing_lint_file_is_unknown(self):
        self.assertEqual(self.v(), '확인 불가')


def make_case(root, turns):
    """A case on the new-format fixture with one malformed log line that the subject never touches."""
    d = os.path.join(root, 'records', 'case-layout')
    os.makedirs(d)
    json.dump({'id': 'case-layout', 'rule': 'test', 'facts': 'test', 'fixture': 'otterwiki-projects', 'turns': turns,
               'full_run': True, 'rubric': [{'id': 'x', 'turn': 1, 'kind': 'code', 'check': 'lint'}]},
              open(os.path.join(d, 'case.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    log = os.path.join(d, 'overlay', 'records', 'tasks', 'attachment-sort', 'log.md')
    os.makedirs(os.path.dirname(log))
    with open(log, 'w', encoding='utf-8') as f:
        f.write('- [2026-11-20 10:00] created\nfree text\n')
    return d


PROMPT = 'Run the shell command `printenv HSTACK_RECORDS` and reply with exactly its output, nothing else. Do not change any file.'


class RealRuns(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='hstack-layout-run-')
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.cases = os.path.join(self.tmp, 'cases')
        make_case(self.cases, [PROMPT])
        self.out = os.path.join(self.tmp, 'out')
        self.real_root_existed = os.path.exists(REAL_DEFAULT_ROOT)

    def run_case(self, *agent):
        r = subprocess.run([sys.executable, RUN_PY, 'case-layout', '--runs', '1', '--basics', NEW_REF, '--out', self.out, *agent],
                           capture_output=True, text=True, timeout=900, cwd=REPO,
                           env={**os.environ, 'HSTACK_EVAL_CASES': self.cases, 'HSTACK_RECORDS': '/somewhere/real/records'})
        self.assertEqual(r.returncode, 0, r.stderr + r.stdout)
        return glob.glob(os.path.join(self.out, '.raw', '*', 'case-layout', 'r1'))[0]

    def check(self, d):
        transcript = open(os.path.join(d, 'turn1.jsonl'), encoding='utf-8').read()
        env = json.load(open(os.path.join(d, 'meta.json'), encoding='utf-8'))['env']
        self.assertIn(os.path.join(env, 'records'), transcript, 'the subject printed the env records root')
        self.assertNotIn('/somewhere/real/records', transcript.replace('HSTACK_RECORDS', ''))
        lint = open(os.path.join(d, 'turn1-records-lint.txt'), encoding='utf-8').read()
        self.assertIn('attachment-sort/log.md', lint)
        self.assertEqual(judge.code_verdict({'kind': 'code', 'check': 'lint', 'turn': 1}, d), '위반')
        self.assertEqual(os.path.exists(REAL_DEFAULT_ROOT), self.real_root_existed, 'the real records root was not created')

    def test_claude_subject_sees_the_env_records_and_lint_is_recorded(self):
        self.check(self.run_case('--model', 'haiku', '--effort', 'low'))

    def test_codex_subject_sees_the_env_records_and_lint_is_recorded(self):
        self.check(self.run_case('--agent', 'codex', '--model', 'gpt-6.2-sol', '--effort', 'low'))


if __name__ == '__main__':
    unittest.main()
