"""check.sh checks the eval cases (making-cases.md "Where things are").

Behaviour:
- A case.json that cannot be loaded is reported with its case id.
- A rubric item whose behavior id is not a gate in its target's gates.md is reported with the case id and that id.
- The records a case lays down (its fixture's records with the case's overlay/records on top) must pass
  records lint; a failure is reported with the case id.
- Sound cases give no eval line, and check.sh then ends with 0.
Each test runs check.sh on a clean clone of this repository with one change committed.
"""
import json
import os
import shutil
import subprocess
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
CASE = 'always-question-no-work'          # a sound case on a sound fixture


class CheckEval(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='hstack-check-eval-')
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.hs = os.path.join(self.tmp, 'hs')
        subprocess.run(['git', 'clone', '-q', REPO, self.hs], check=True)
        self.git('config', 'user.email', 't@example.com')
        self.git('config', 'user.name', 't')
        self.cases = os.path.join(self.hs, 'skills', 'change-hstack', 'eval', 'cases')
        # Only one sound case stays, so other cases' state cannot leak into these tests.
        for target in os.listdir(self.cases):
            tdir = os.path.join(self.cases, target)
            for cid in os.listdir(tdir):
                if cid != CASE and os.path.isdir(os.path.join(tdir, cid)):
                    shutil.rmtree(os.path.join(tdir, cid))
        self.case_dir = os.path.join(self.cases, 'always', CASE)
        self.commit()

    def git(self, *a):
        subprocess.run(['git', '-C', self.hs, *a], check=True, capture_output=True)

    def commit(self):
        self.git('add', '-A')
        self.git('commit', '-q', '--allow-empty', '-m', 'change')

    def check(self):
        r = subprocess.run(['sh', os.path.join(self.hs, 'skills', 'change-hstack', 'scripts', 'check.sh')],
                           capture_output=True, text=True, env={**os.environ, 'HSTACK_HOME': self.hs}, timeout=120)
        return r.returncode, r.stdout + r.stderr

    def case_json(self):
        p = os.path.join(self.case_dir, 'case.json')
        return p, json.load(open(p, encoding='utf-8'))

    def eval_lines(self, out, cid):
        return [l for l in out.splitlines() if cid in l]

    def test_sound_cases_give_no_eval_line(self):
        code, out = self.check()
        self.assertEqual(self.eval_lines(out, CASE), [], out)
        self.assertEqual(code, 0, out)

    def test_broken_case_json_is_reported(self):
        p, _ = self.case_json()
        open(p, 'w', encoding='utf-8').write('{"id": ')
        self.commit()
        code, out = self.check()
        self.assertTrue(self.eval_lines(out, CASE), out)
        self.assertNotEqual(code, 0)

    def test_behavior_not_in_gates_is_reported(self):
        p, case = self.case_json()
        case['rubric'][0]['behavior'] = 'no-such-gate'
        json.dump(case, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        self.commit()
        code, out = self.check()
        lines = self.eval_lines(out, CASE)
        self.assertTrue(any('no-such-gate' in l for l in lines), out)
        self.assertNotEqual(code, 0)

    def test_laid_records_must_pass_records_lint(self):
        rec = os.path.join(self.case_dir, 'overlay', 'records', 'tasks', 'page-tags')
        os.makedirs(rec, exist_ok=True)
        open(os.path.join(rec, '작업.md'), 'w', encoding='utf-8').write('# old work file\n')   # old-format name
        self.commit()
        code, out = self.check()
        self.assertTrue(self.eval_lines(out, CASE), out)
        self.assertNotEqual(code, 0)

    def test_overlay_records_are_checked_on_top_of_the_fixture(self):
        # An overlay holding one task is not a whole project; laid on its fixture it is.
        _, case = self.case_json()
        p = os.path.join(self.case_dir, 'case.json')
        case['fixture'] = 'otterwiki-projects'
        json.dump(case, open(p, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        shutil.copytree(os.path.join(self.hs, 'skills', 'change-hstack', 'eval', 'fixtures', 'otterwiki-projects',
                                     'records', 'tasks', 'page-tags'),
                        os.path.join(self.case_dir, 'overlay', 'records', 'tasks', 'page-tags'))
        self.commit()
        code, out = self.check()
        self.assertEqual(self.eval_lines(out, CASE), [], out)
        self.assertEqual(code, 0, out)


if __name__ == '__main__':
    unittest.main()
