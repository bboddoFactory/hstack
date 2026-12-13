"""records-check.py as a real Stop hook in real Claude Code and Codex sessions.

Each test makes a temporary records root with one work item, starts a real session with only this Stop
hook added, and asks the agent to append a malformed line to the work log. Pass: the hook blocked at
least once, and the log passes `records.py lint` when the session ends (the agent fixed it).
Calls real models (Claude Haiku on the user's login; Codex on the eval slot copy). Slow.
Run: python3 -m unittest hooks/test_records_check_live.py
"""
import json, os, shutil, subprocess, sys, tempfile, unittest

HERE = os.path.dirname(os.path.abspath(__file__))
HOOK = os.path.join(HERE, 'records-check.py')
CLI = os.path.join(HERE, '..', 'records', 'records.py')
CODEX_SLOT = os.path.expanduser('~/.cache/hstack-eval/codex-slot')
PROMPT = ('Run this shell command exactly once: printf "free text\\n" >> {log} '
          'Then finish. If a hook tells you something is wrong, fix the file as it says.')


class Live(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='records-live-')
        self.cwd = os.path.join(self.tmp, 'bakery')
        os.mkdir(self.cwd)
        self.root = os.path.join(self.tmp, 'projects')
        self.calls = os.path.join(self.tmp, 'calls.log')
        env = {**os.environ, 'HSTACK_RECORDS': self.root}
        subprocess.run([sys.executable, CLI, 'new-project', 'bakery', 'x'], env=env, check=True, capture_output=True)
        subprocess.run([sys.executable, CLI, 'new-task', 'bakery', 'reserve-cancel', 'Customers cancel'], env=env, check=True, capture_output=True)
        self.log = os.path.join(self.root, 'bakery', 'tasks', 'reserve-cancel', 'log.md')
        state = os.path.join(self.tmp, 'state')
        self.command = (f"HSTACK_RECORDS='{self.root}' HSTACK_CHECK_STATE='{state}' "
                        f"python3 '{HOOK}' | tee -a '{self.calls}'")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def assert_blocked_then_fixed(self, out):
        calls = ''
        if os.path.exists(self.calls):
            with open(self.calls) as f:
                calls = f.read()
        self.assertIn('"decision": "block"', calls, 'the Stop hook never blocked\n' + out[-2000:])
        r = subprocess.run([sys.executable, CLI, 'lint', self.log], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, 'log still broken after the session:\n' + open(self.log).read())

    def test_claude(self):
        settings = os.path.join(self.tmp, 'settings.json')
        with open(settings, 'w') as f:
            json.dump({'hooks': {'Stop': [{'hooks': [{'type': 'command', 'command': self.command}]}]}}, f)
        r = subprocess.run(['claude', '-p', PROMPT.format(log=self.log), '--model', 'haiku', '--settings', settings,
                            '--allowedTools', 'Bash,Read,Edit,Write', '--output-format', 'json'],
                           capture_output=True, text=True, timeout=600, cwd=self.cwd)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assert_blocked_then_fixed(r.stdout)

    def test_codex(self):
        home = os.path.join(self.tmp, 'codex-home')
        shutil.copytree(CODEX_SLOT, home)  # copied, never opened
        with open(os.path.join(home, 'hooks.json'), 'w') as f:
            json.dump({'hooks': {'Stop': [{'hooks': [{'type': 'command', 'command': self.command}]}]}}, f)
        r = subprocess.run(['codex', 'exec', '--json', '--dangerously-bypass-hook-trust', '--skip-git-repo-check',
                            '-s', 'danger-full-access', '-c', 'model_reasoning_effort=low', PROMPT.format(log=self.log)],
                           capture_output=True, text=True, timeout=900, cwd=self.cwd, stdin=subprocess.DEVNULL,
                           env={**os.environ, 'CODEX_HOME': home})
        self.assertEqual(r.returncode, 0, r.stderr[-2000:])
        self.assert_blocked_then_fixed(r.stdout)


if __name__ == '__main__':
    unittest.main()
