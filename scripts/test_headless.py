"""Exercise the exact delegation examples without a real provider or Herdr."""
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class HeadlessExamples(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix='review space ')
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.report = self.folder / 'sol.md'
        (self.folder / 'request.md').write_text('Review this fixture.')
        (self.folder / 'models_cache.json').write_text(json.dumps({'models': [{'slug': 'gpt-6-sol'}]}))
        self.env = dict(PATH=str(self.folder) + os.pathsep + os.environ['PATH'],
                        HOME=tmp.name, CODEX_HOME=tmp.name, HERDR_ENV='1', HSTACK_OWNER='/absent',
                        hstack_root=str(ROOT), workdir=tmp.name, question_dir=tmp.name,
                        report_file=str(self.report), request_file=str(self.folder / 'request.md'),
                        effort='high', seat='sol', family='sol')
        for name in ('codex', 'claude'):
            cli = self.folder / name
            cli.write_text("""#!/bin/sh
printf '%s\\n' "$@" > observed
if read -r extra; then exit 7; fi
case "$*" in *"$report_file"*) ;; *) exit 8;; esac
case "$*" in *"$request_file"*) ;; *) exit 9;; esac
[ "$simulate" = missing ] || printf 'done\\n' > "$report_file"
[ "$simulate" != fail ]
""")
            cli.chmod(0o700)

    def invoke(self, cli, **overrides):
        docs = (ROOT / 'docs/agent-calls.md').read_text()
        examples = re.findall(r'```sh\n(.*?)\n```', docs, re.S)
        code, = [block for block in examples if cli + ' ' in block]
        return subprocess.run(['sh', '-c', code], cwd=self.folder, env={**self.env, **overrides},
                              input='open stdin\n', capture_output=True, text=True, timeout=5)

    def test_direct_calls(self):
        for cli, family, expected in [('codex', 'sol', 'gpt-6-sol'), ('claude', 'sonnet', 'sonnet')]:
            with self.subTest(cli=cli):
                result = self.invoke(cli, family=family, seat=family)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn(expected, (self.folder / 'observed').read_text().splitlines())
                self.assertEqual(self.report.read_text(), 'done\n')
                self.report.unlink()

    def test_failure_with_report(self):
        self.assertNotEqual(self.invoke('codex', simulate='fail').returncode, 0)
        self.assertTrue(self.report.exists())

    def test_missing_report(self):
        self.assertNotEqual(self.invoke('codex', simulate='missing').returncode, 0)

    def test_failed_model_lookup(self):
        self.assertNotEqual(self.invoke('codex', family='missing').returncode, 0)
        self.assertFalse((self.folder / 'observed').exists())

    def test_preserve_report(self):
        self.report.write_text('old')
        self.assertNotEqual(self.invoke('codex').returncode, 0)
        self.assertEqual(self.report.read_text(), 'old')
