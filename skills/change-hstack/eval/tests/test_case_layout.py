"""Cases live in one folder per target: cases/<target>/<id>/case.json, with the target's gates in cases/<target>/gates.md.

Behaviour (making-cases.md "Where things are"):
- run.py and judge.py take a case id and find it under any target folder.
- An id that appears under two targets is refused; the caller must not get one of them silently.
- A case placed directly in cases/<id>/ (no target) is not a case.
- gates.md and other files in a target folder are not cases.
- select.py picks cases from every target folder.
No model is called.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
EVAL = os.path.dirname(HERE)
sys.path.insert(0, EVAL)
import common  # noqa: E402

RUN_PY = os.path.join(EVAL, 'run.py')
SELECT = os.path.join(EVAL, 'select.py')


def write_case(root, target, cid, **extra):
    d = os.path.join(root, target, cid) if target else os.path.join(root, cid)
    os.makedirs(d)
    case = {'id': cid, 'rule': 'r', 'fixture': 'otterwiki', 'facts': 'f', 'turns': ['t'], 'rubric': [], **extra}
    json.dump(case, open(os.path.join(d, 'case.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    return d


class FindCase(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp(prefix='hstack-layout-')
        self.addCleanup(shutil.rmtree, self.root, True)
        self.old = os.environ.get('HSTACK_EVAL_CASES')
        os.environ['HSTACK_EVAL_CASES'] = self.root
        self.addCleanup(self.restore)

    def restore(self):
        if self.old is None:
            os.environ.pop('HSTACK_EVAL_CASES', None)
        else:
            os.environ['HSTACK_EVAL_CASES'] = self.old

    def test_finds_a_case_under_its_target(self):
        d = write_case(self.root, 'always', 'always-one')
        write_case(self.root, 'records', 'records-one')
        self.assertEqual(os.path.realpath(common.find_case_dir('always-one')), os.path.realpath(d))

    def test_refuses_an_id_under_two_targets(self):
        write_case(self.root, 'always', 'same-id')
        write_case(self.root, 'records', 'same-id')
        with self.assertRaises(common.BadInput) as e:
            common.find_case_dir('same-id')
        self.assertIn('always', str(e.exception))
        self.assertIn('records', str(e.exception))

    def test_a_case_without_a_target_is_not_found(self):
        write_case(self.root, None, 'flat-case')
        with self.assertRaises(common.BadInput):
            common.find_case_dir('flat-case')

    def test_gates_file_is_not_a_case(self):
        os.makedirs(os.path.join(self.root, 'always'))
        open(os.path.join(self.root, 'always', 'gates.md'), 'w').write('# gates\n')
        with self.assertRaises(common.BadInput):
            common.find_case_dir('gates.md')

    def test_run_refuses_an_id_under_two_targets_before_running(self):
        write_case(self.root, 'always', 'same-id')
        write_case(self.root, 'records', 'same-id')
        r = subprocess.run([sys.executable, RUN_PY, 'same-id', '--runs', '1', '--model', 'sonnet', '--out', os.path.join(self.root, 'out')], capture_output=True, text=True,
                           env={**os.environ, 'HSTACK_EVAL_CASES': self.root}, timeout=60)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('same-id', r.stdout + r.stderr)
        self.assertNotIn('Traceback', r.stderr)


class SelectReadsTargets(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='hstack-layout-select-')
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.hs = os.path.join(self.tmp, 'hs')
        os.makedirs(os.path.join(self.hs, 'always'))
        git = lambda *a: subprocess.run(['git', '-C', self.hs, *a], check=True, capture_output=True)
        git('init', '-q')
        git('config', 'user.email', 't@example.com')
        git('config', 'user.name', 't')
        open(os.path.join(self.hs, 'always', 'rule.md'), 'w').write('- Confirm before deleting.\n')
        git('add', '-A')
        git('commit', '-q', '-m', 'base')
        self.base = subprocess.run(['git', '-C', self.hs, 'rev-parse', 'HEAD'], capture_output=True, text=True).stdout.strip()
        open(os.path.join(self.hs, 'always', 'rule.md'), 'w').write('- Confirm before deleting anything.\n')
        git('commit', '-q', '-am', 'change')
        self.cases = os.path.join(self.tmp, 'cases')
        guard = [{'file': 'always/rule.md', 'text': 'Confirm before deleting'}]
        write_case(self.cases, 'always', 'always-delete', guards=guard)
        write_case(self.cases, 'records', 'records-delete', guards=guard)
        open(os.path.join(self.cases, 'always', 'gates.md'), 'w').write('# gates\n')

    def test_picks_cases_from_every_target(self):
        r = subprocess.run([sys.executable, SELECT, '--repo', self.hs, '--base', self.base, '--cases', self.cases],
                           capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn('always-delete', r.stdout)
        self.assertIn('records-delete', r.stdout)
        self.assertNotIn('gates.md', r.stdout)


if __name__ == '__main__':
    unittest.main()
