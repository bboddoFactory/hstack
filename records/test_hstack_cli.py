"""Standalone records CLI checks."""
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import unittest

if __package__:
    from .test_close import FINDINGS
else:
    from test_close import FINDINGS

REPO = Path(__file__).resolve().parents[1]
CLI = [sys.executable, str(REPO / 'records' / 'records.py')]
GIT = ['git', '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid']


class Temp(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.tmp = Path(temp.name).resolve()
        self.root = self.tmp / 'new' / 'records'

    def call(self, command, root=None, cwd=None, **env):
        return subprocess.run(command, cwd=cwd or self.tmp, capture_output=True, text=True,
                              env={**os.environ, 'HSTACK_RECORDS': str(root or self.root), **env})

    def hstack(self, *args, **kwargs):
        return self.call([*CLI, *args], **kwargs)

    def tree(self, folder):
        generated = r'\d{4}-\d{2}-\d{2} \d{2}:\d{2}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-f]{64}'
        return {str(p.relative_to(folder)): re.sub(generated, '<generated>', p.read_text())
                for p in sorted(folder.rglob('*')) if p.is_file() and '.git' not in p.relative_to(folder).parts}


class RecordActions(Temp):
    def test_lint_reports_a_problem_once_and_exits_2(self):
        self.hstack('new-project', 'bakery', 'x')
        product = self.root / 'bakery' / 'product.md'
        product.write_text('broken')
        new = self.hstack('lint', str(product))
        self.assertEqual(new.returncode, 2)
        self.assertIn(str(product), new.stdout)
        self.assertEqual(len(new.stdout.splitlines()), len(set(new.stdout.splitlines())))

    def test_migrate_dry_run_writes_nothing_and_the_real_run_moves_the_project(self):
        old = self.tmp / 'old-hstack' / 'bakery'
        old.mkdir(parents=True)
        (old / 'product.md').write_text('# Bakery\n')
        for args in (['init', '-q'], ['add', '-A'], ['commit', '-qm', 'old']):
            subprocess.run([*GIT, '-C', str(old.parent), *args], check=True)
        env = {'HSTACK_OLD_RECORDS': str(old.parent)}
        dry = self.hstack('migrate', 'bakery', '--dry-run', **env)
        self.assertEqual(dry.returncode, 0, dry.stderr)
        self.assertIn('would migrate', dry.stdout)
        self.assertTrue((old / 'product.md').is_file())
        self.assertFalse(self.root.exists())
        real = self.hstack('migrate', 'bakery', **env)
        self.assertEqual(real.returncode, 0, real.stderr)
        self.assertTrue((self.root / 'bakery' / 'product.md').is_file())
        again = self.hstack('migrate', 'bakery', **env)
        self.assertEqual((again.returncode, again.stdout), (0, 'project "bakery" is already migrated\n'))


class HelpAndRefusal(Temp):
    def test_help_after_complete_arguments_does_not_act(self):
        self.hstack('new-project', 'bakery', 'x')
        self.hstack('new-task', 'bakery', 'reserve', 'Reserve bread')
        before = self.tree(self.root)
        for args in (['close', 'bakery', 'reserve', 'done', '--help'], ['close', 'bakery', 'reserve', 'done', 'x', '-h'],
                     ['decide', 'bakery', '--help'], ['log', 'bakery', 'reserve', '--help']):
            r = self.hstack(*args)
            self.assertEqual(r.returncode, 0, args)
            self.assertIn(f'records.py {args[0]} <project>', ' '.join(r.stdout.split()))
        self.assertEqual(self.tree(self.root), before)

    def test_wrong_calls_exit_1_with_the_new_names_and_write_nothing(self):
        for args in ([], ['task'], ['tasks'], ['start'], ['new-project', 'bakery'], ['lint'],
                     ['where', 'x'], ['resolve', 'x'], ['new-task', 'bakery', 'x', 'y']):
            r = self.hstack(*args)
            self.assertEqual((r.returncode, r.stdout), (1, ''), args)
            self.assertNotIn('Traceback', r.stderr)
        self.assertFalse(self.root.exists())


class ProjectName(Temp):
    def names(self, folder):
        new = self.hstack('resolve', cwd=folder)
        wrapper = self.call(['sh', str(REPO / 'records' / 'project-id.sh')], cwd=folder)
        self.assertEqual(new.returncode, 0, new.stderr)
        self.assertEqual(new.stdout, wrapper.stdout)
        return new.stdout

    def test_plain_folder_repository_subfolder_and_linked_worktree(self):
        plain = self.tmp / '개인용 폴더'
        plain.mkdir()
        self.assertEqual(self.names(plain), '개인용 폴더\n')
        repo = self.tmp / 'bakery'
        (repo / 'src').mkdir(parents=True)
        for args in (['init', '-q'], ['commit', '-qm', 'x', '--allow-empty'], ['worktree', 'add', '-q', '--detach', str(self.tmp / 'feature')]):
            subprocess.run([*GIT, '-C', str(repo), *args], check=True)
        for folder in (repo, repo / 'src', self.tmp / 'feature'):
            self.assertEqual(self.names(folder), 'bakery\n')


class Failure(Temp):
    def test_an_unexpected_error_is_one_safe_diagnostic(self):
        self.hstack('new-project', 'bakery', 'x')
        self.hstack('new-task', 'bakery', 'reserve', 'Reserve bread')
        (self.root / 'bakery' / 'tasks' / 'reserve' / 'task.md').write_bytes(b'state: todo private words \xff')
        r = self.hstack('list')
        self.assertEqual(r.returncode, 1)
        self.assertRegex(r.stderr, r'^records.py list failed: UnicodeDecodeError at records\.py:\d+\n$')
        r = self.hstack('close', 'bakery', 'reserve', 'done', 'x',
                        '--confirm', '0' * 64, '--findings', FINDINGS)
        self.assertEqual(r.returncode, 1)
        self.assertNotIn('private words', r.stderr)
        self.assertIn('task.md must be UTF-8 Markdown', r.stderr)

    def test_a_path_that_cannot_be_written_is_named(self):
        blocked = self.tmp / 'file'
        blocked.write_text('')
        r = self.hstack('new-project', 'bakery', 'x', root=blocked / 'records')
        self.assertEqual(r.returncode, 1)
        self.assertIn(str(blocked), r.stderr)
        self.assertNotIn('Traceback', r.stderr)


if __name__ == '__main__':
    unittest.main()
