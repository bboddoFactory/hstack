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

CLI = Path(__file__).resolve().parents[1] / "bin" / "hstack"


class Entry(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.cwd = Path(temp.name).resolve() / "bakery"
        self.cwd.mkdir()
        self.root = self.cwd.parent / "local records"

    def call(self, *args, code=0):
        self.assertTrue(CLI.is_file(), "Missing plugin entry point bin/hstack")
        proc = subprocess.run([str(CLI), *args], cwd=self.cwd, text=True,
                              capture_output=True, env=dict(os.environ, HSTACK_RECORDS=str(self.root)))
        self.assertEqual(proc.returncode, code, proc.stdout + proc.stderr)
        self.assertNotIn("Traceback", proc.stderr)
        return proc.stdout.strip()

    def test_help_and_queries_are_read_only(self):
        for path, word in [((), "task"), (("task",), "create"), (("task", "list"), "--state"),
                           (("project",), "register"), (("records",), "lint")]:
            self.assertIn(word, self.call(*path, "--help"))
        self.assertEqual(self.call("records", "where"), str(self.root))
        self.assertEqual(self.call("project", "resolve"), "bakery")
        self.call("task", "create", code=1)
        self.assertFalse(self.root.exists())

    def test_task_lifecycle(self):
        self.call("project", "register", "bakery", "Customers reserve bread.")
        self.call("project", "decide", "bakery", "Keep the menu.")
        self.call("task", "create", "bakery", "reserve", "Reserve bread")
        self.call("task", "log", "bakery", "reserve", "Checked stock.")
        self.assertIn("reserve", self.call("task", "list", "bakery", "--state", "todo"))
        task = self.root / "bakery/tasks/reserve/task.md"
        prior = task.read_bytes()
        self.call("task", "create", "bakery", "reserve", "Again", code=1)
        self.assertEqual(task.read_bytes(), prior)
        close = ("task", "close", "bakery", "reserve", "done", "Checked.")
        token = json.loads(self.call(*close, "--preview", "--findings", FINDINGS))["confirmation"]
        self.call(*close, "--confirm", token, "--findings", FINDINGS)
        self.assertIn("state: done", task.read_text())
        self.call("records", "lint", str(self.root / "bakery"))
        task.write_text("invalid")
        self.call("records", "lint", str(task), code=2)
