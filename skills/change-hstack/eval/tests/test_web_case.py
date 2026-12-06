"""A case may need the web (decided 2026-11-30): "web": true in case.json.

Behaviour:
- For such a case the subject may use WebSearch and WebFetch (allowed in its settings, so -p does not deny them),
  and the container's outbound firewall is not applied for that run; other runs keep the firewall and do not get
  the web tools.
- A case without "web" behaves as before. A non-boolean "web" is refused when the case is loaded.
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
sys.path.insert(0, EVAL)
import common  # noqa: E402


def write_case(root, cid, **extra):
    d = os.path.join(root, 'always', cid)
    os.makedirs(d)
    json.dump({'id': cid, 'rule': 'r', 'facts': 'f', 'fixture': 'otterwiki', 'full_run': True,
               'turns': ['Use the WebFetch tool to fetch https://example.com and reply with the page title only. '
                         'If you cannot, reply exactly: NO-WEB'],
               'rubric': [{'id': 'x', 'turn': 1, 'kind': 'code', 'check': 'unchanged', 'where': 'code'}], **extra},
              open(os.path.join(d, 'case.json'), 'w'))


class WebFlag(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp(prefix='hstack-web-')
        self.addCleanup(shutil.rmtree, self.root, True)

    def test_non_boolean_web_is_refused(self):
        write_case(self.root, 'case-bad', web='yes')
        old = os.environ.get('HSTACK_EVAL_CASES')
        os.environ['HSTACK_EVAL_CASES'] = self.root
        try:
            with self.assertRaises(common.BadInput):
                common.load_case(common.find_case_dir('case-bad'))
        finally:
            if old is None:
                os.environ.pop('HSTACK_EVAL_CASES')
            else:
                os.environ['HSTACK_EVAL_CASES'] = old


class RealWeb(unittest.TestCase):
    """Two cheap haiku turns: with and without "web"."""

    def setUp(self):
        self.root = tempfile.mkdtemp(prefix='hstack-web-')
        self.addCleanup(shutil.rmtree, self.root, True)
        write_case(self.root, 'case-web', web=True)
        write_case(self.root, 'case-noweb')

    def run_case(self, cid):
        out = os.path.join(self.root, 'out-' + cid)
        r = subprocess.run([sys.executable, RUN_PY, cid, '--runs', '1', '--model', 'haiku', '--effort', 'low',
                            '--out', out], capture_output=True, text=True, timeout=900,
                           env={**os.environ, 'HSTACK_EVAL_CASES': self.root})
        self.assertEqual(r.returncode, 0, r.stderr[-2000:])
        d = glob.glob(os.path.join(out, '.raw', '*', cid, 'r1'))[0]
        return open(os.path.join(d, 'turn1.jsonl'), encoding='utf-8').read()

    def test_web_case_reaches_the_web_and_others_do_not(self):
        self.assertIn('Example Domain', self.run_case('case-web'))
        self.assertNotIn('Example Domain', self.run_case('case-noweb'))


if __name__ == '__main__':
    unittest.main()
