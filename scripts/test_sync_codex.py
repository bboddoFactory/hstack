"""sync-codex-basics.py, called as a command with CODEX_HOME on a temporary folder: it writes the shared
rules into AGENTS.md and registers hstack's hooks in hooks.json, keeping every other hook.
Run: python3 -m unittest scripts/test_sync_codex.py"""
import json, os, subprocess, sys, tempfile, unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, 'sync-codex-basics.py')
ROOT = os.path.dirname(HERE)


class SyncHooks(unittest.TestCase):
    def setUp(self):
        self.home = tempfile.mkdtemp(prefix='codex-home-')
        self.hooks = os.path.join(self.home, 'hooks.json')
        json.dump({'hooks': {'SessionStart': [{'hooks': [{'type': 'command', 'command': 'bash other-session.sh'}]}],
                             'Stop': [{'hooks': [{'type': 'command', 'command': 'python3 other-stop.py'}]}]}}, open(self.hooks, 'w'))

    def run_sync(self, *args):
        return subprocess.run([sys.executable, SCRIPT, *args], capture_output=True, text=True,
                              env={**os.environ, 'CODEX_HOME': self.home})

    def commands(self, event):
        data = json.load(open(self.hooks))
        return [h['command'] for g in data['hooks'].get(event, []) for h in g['hooks']]

    def test_registers_the_reminder_and_the_records_check_and_keeps_other_hooks(self):
        r = self.run_sync()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual([c for c in self.commands('UserPromptSubmit') if 'hooks/remind.sh' in c], [f"bash '{ROOT}/hooks/remind.sh'"])
        stop = self.commands('Stop')
        self.assertIn('python3 other-stop.py', stop)
        self.assertEqual(len([c for c in stop if 'hooks/records-check.py' in c]), 1, stop)
        self.assertIn(f"{ROOT}/hooks/records-check.py", [c for c in stop if 'records-check' in c][0])
        self.assertEqual(self.commands('SessionStart'), ['bash other-session.sh'])

    def test_running_twice_registers_each_hook_once_and_check_then_passes(self):
        self.run_sync(); self.run_sync()
        self.assertEqual(len([c for c in self.commands('Stop') if 'records-check.py' in c]), 1)
        self.assertEqual(len([c for c in self.commands('UserPromptSubmit') if 'remind.sh' in c]), 1)
        self.assertEqual(self.run_sync('--check').returncode, 0)

    def test_check_reports_a_missing_records_check(self):
        self.run_sync()
        data = json.load(open(self.hooks))
        data['hooks']['Stop'] = [g for g in data['hooks']['Stop'] if not any('records-check' in h['command'] for h in g['hooks'])]
        json.dump(data, open(self.hooks, 'w'))
        self.assertEqual(self.run_sync('--check').returncode, 1)
