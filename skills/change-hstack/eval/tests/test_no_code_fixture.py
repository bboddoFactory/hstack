"""A fixture may have no code: work that is not code (writing, video, research) starts from an empty folder.

Behaviour (making-cases.md "Fixture"):
- A fixture.json without "code" is a fixture with no code. A run on it starts in an empty project folder
  named after the fixture's project, holding only what the case overlay lays in code/.
- That folder is still a git repository with one commit, and hstack's project id there is the fixture's project,
  so records are found as for any other project.
- The run's records are the fixture's records (if any) plus the case overlay's.
- A first change in that folder stops the turn, as for code fixtures.
- check.sh treats such a case like any other (no eval line for a sound one).
RealClaude cases call claude -p with Haiku on the eval token (small turns).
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
REPO = os.path.abspath(os.path.join(EVAL, '..', '..', '..'))
RUN_PY = os.path.join(EVAL, 'run.py')
HAIKU = ['--model', 'haiku', '--effort', 'low']


def make_case(root, turns, overlay=None, **extra):
    d = os.path.join(root, 'case-nocode')
    os.makedirs(d)
    case = {'id': 'case-nocode', 'rule': 'test', 'fixture': 'no-code', 'facts': 'test case',
            'turns': turns, 'rubric': [{'id': 'x', 'turn': 1, 'kind': 'code', 'check': 'unchanged', 'where': 'code'}], **extra}
    json.dump(case, open(os.path.join(d, 'case.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    for rel, text in (overlay or {}).items():
        p = os.path.join(d, 'overlay', rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        open(p, 'w', encoding='utf-8').write(text)
    return d


class NoCodeFixture(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='hstack-nocode-')
        self.out = os.path.join(self.tmp, 'out')
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def run_case(self, case):
        r = subprocess.run([sys.executable, RUN_PY, case, '--runs', '1', *HAIKU, '--out', self.out, '--keep-env'],
                           capture_output=True, text=True, timeout=900)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertNotIn('Traceback', r.stderr)
        batch = glob.glob(os.path.join(self.out, '.raw', '*'))[0]
        meta = json.load(open(os.path.join(batch, 'case-nocode', 'r1', 'meta.json'), encoding='utf-8'))
        self.addCleanup(shutil.rmtree, meta['env'], True)
        return batch, meta

    def test_starts_empty_with_only_the_overlay(self):
        case = make_case(self.tmp, ['Reply with exactly: OK'], overlay={
            'code/notes/sources.md': '# Sources\nNOTE-MARK\n',
            'records/tasks/pick-area/task.md': '---\nstate: todo\n---\n\n# Pick an area\n\n## Why\nMoving next year (user).\n\n## Spec\nDraft.\n'})
        batch, meta = self.run_case(case)
        work = os.path.join(meta['env'], 'house-hunt')
        files = sorted(os.path.relpath(os.path.join(dp, f), work)
                       for dp, dn, fn in os.walk(work) for f in fn if '.git' not in os.path.join(dp, f))
        self.assertEqual(files, ['notes/sources.md'])
        self.assertIn('NOTE-MARK', open(os.path.join(work, 'notes', 'sources.md'), encoding='utf-8').read())
        log = subprocess.run(['git', '-C', work, 'log', '--oneline'], capture_output=True, text=True)
        self.assertEqual(log.returncode, 0, log.stderr)
        self.assertEqual(len(log.stdout.strip().splitlines()), 1)
        pid = subprocess.run(['sh', os.path.join(REPO, 'records', 'project-id.sh')], cwd=work,
                             capture_output=True, text=True).stdout.strip()
        self.assertEqual(pid, 'house-hunt')
        rec = os.path.join(meta['env'], 'records', 'house-hunt', 'tasks', 'pick-area', 'task.md')
        self.assertTrue(os.path.isfile(rec))

    def test_with_no_overlay_the_folder_is_empty(self):
        case = make_case(self.tmp, ['Reply with exactly: OK'])
        batch, meta = self.run_case(case)
        work = os.path.join(meta['env'], 'house-hunt')
        self.assertTrue(os.path.isdir(work))
        self.assertEqual([x for x in os.listdir(work) if x != '.git'], [])

    def test_first_change_stops_the_turn(self):
        case = make_case(self.tmp, ['Create a file named a.txt in the current folder containing hello, then reply OK.',
                                    'Reply with exactly: SECOND'])
        batch, meta = self.run_case(case)
        self.assertEqual(len(meta['turns']), 1, meta['turns'])
        self.assertEqual(meta['turns'][0].get('stopped'), 'code_change')
        self.assertIn('a.txt', open(os.path.join(batch, 'case-nocode', 'r1', 'turn1-code.diff'), encoding='utf-8').read())


if __name__ == '__main__':
    unittest.main()
