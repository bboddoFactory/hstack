"""Exercise the distributed hstack entry point from outside its checkout."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

if __package__:
    from .test_close import FINDINGS
else:
    from test_close import FINDINGS

CLI = Path(__file__).resolve().parents[1] / "records" / "records.py"


class Entry(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.cwd = Path(temp.name).resolve() / "bakery"
        self.cwd.mkdir()
        self.root = self.cwd.parent / "local records"

    def call(self, *args, code=0):
        self.assertTrue(CLI.is_file(), "Missing plugin entry point records/records.py")
        proc = subprocess.run([str(CLI), *args], cwd=self.cwd, text=True,
                              capture_output=True, env=dict(os.environ, HSTACK_RECORDS=str(self.root)))
        self.assertEqual(proc.returncode, code, proc.stdout + proc.stderr)
        self.assertNotIn("Traceback", proc.stderr)
        return proc.stdout.strip()

    def test_help_and_queries_are_read_only(self):
        self.assertIn("new-task", self.call("--help"))
        self.assertEqual(self.call("where"), str(self.root))
        self.assertEqual(self.call("resolve"), "bakery")
        self.call("new-task", code=1)
        self.assertFalse(self.root.exists())

    def test_task_lifecycle(self):
        self.call("new-project", "bakery", "Customers reserve bread.")
        self.call("decide", "bakery", "Keep the menu.")
        self.call("new-task", "bakery", "reserve", "Reserve bread")
        self.call("log", "bakery", "reserve", "Checked stock.")
        self.assertIn("reserve", self.call("list", "bakery", "--state", "todo"))
        task = self.root / "bakery/tasks/reserve/task.md"
        prior = task.read_bytes()
        self.call("new-task", "bakery", "reserve", "Again", code=1)
        self.assertEqual(task.read_bytes(), prior)
        close = ("close", "bakery", "reserve", "done", "Checked.")
        token = json.loads(self.call(*close, "--preview", "--findings", FINDINGS))["confirmation"]
        self.call(*close, "--confirm", token, "--findings", FINDINGS)
        self.assertIn("state: done", task.read_text())
        self.call("lint", str(self.root / "bakery"))
        task.write_text("invalid")
        self.call("lint", str(task), code=2)
