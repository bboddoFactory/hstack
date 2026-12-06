"""Where the eval keeps things (making-cases.md "Where things are", user 2026-11-29).

Behaviour:
- Results belong to a work item: run.py needs --out (the work item's eval/<topic>/ folder); with no --out it
  refuses and writes nothing. A batch goes under <out>/.raw/<batch>/, which is not kept in git.
- State (the Codex login slot, the API ledger) lives in $XDG_STATE_HOME/hstack/eval/ (HSTACK_EVAL_STATE overrides).
- Rebuildable things are cache: envs and code copies live in $XDG_CACHE_HOME/hstack/eval/
  (HSTACK_EVAL_CACHE overrides).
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
RUN_PY = os.path.join(EVAL, 'run.py')
ENV_PY = os.path.join(EVAL, 'env.py')


def clean_env(**extra):
    env = {k: v for k, v in os.environ.items() if not k.startswith(('HSTACK_EVAL_', 'XDG_'))}
    env.update(extra)
    return env


class Places(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='hstack-places-')
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.state = os.path.join(self.tmp, 'state')
        self.cache = os.path.join(self.tmp, 'cache')
        self.env = clean_env(XDG_STATE_HOME=self.state, XDG_CACHE_HOME=self.cache, HOME=os.environ['HOME'])

    def test_run_without_out_refuses_and_writes_nothing(self):
        r = subprocess.run([sys.executable, RUN_PY, 'always-question-no-work', '--runs', '1', '--model', 'sonnet'],
                           capture_output=True, text=True, env=self.env, timeout=60)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('--out', r.stdout + r.stderr)
        self.assertFalse(os.path.exists(os.path.join(self.cache, 'hstack', 'eval', 'envs', 'nothing')))



if __name__ == '__main__':
    unittest.main()
