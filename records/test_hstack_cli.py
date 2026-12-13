"""bin/hstack in front of records.py: the same result through both, help that never acts, the project name, failures.
The old commands' own rules are in test_records_cli.py, test_lint_records.py, test_records_root.py, test_records_migrate.py.
Run: python3 -m unittest records/test_hstack_cli.py"""
import json
import os
import uuid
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
OLD = [sys.executable, str(REPO / 'records' / 'records.py')]
NEW = [str(REPO / 'bin' / 'hstack')]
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
        return self.call([*NEW, *args], **kwargs)

    def tree(self, folder):
        generated = r'\d{4}-\d{2}-\d{2} \d{2}:\d{2}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|[0-9a-f]{64}'
        return {str(p.relative_to(folder)): re.sub(generated, '<generated>', p.read_text())
                for p in sorted(folder.rglob('*')) if p.is_file() and '.git' not in p.relative_to(folder).parts}


class SameAsRecordsPy(Temp):
    def test_every_operation_gives_the_same_output_exit_code_and_files(self):
        lint_target = object()
        steps = [
            (['where'], ['records', 'where'], [], 0),
            (['new-project'], ['project', 'register'], ['bakery', 'Customers reserve bread.'], 0),
            (['new-project'], ['project', 'register'], ['bakery', 'again'], 1),
            (['new-project'], ['project', 'register'], ['a/b', 'x'], 1),
            (['decide'], ['project', 'decide'], ['bakery', 'Keep the menu.'], 0),
            (['decide'], ['project', 'decide'], ['nowhere', 'x'], 1),
            (['new-task'], ['task', 'create'], ['bakery', 'reserve', 'Reserve bread'], 0),
            (['new-task'], ['task', 'create'], ['bakery', 'owner-screen', 'Owners see orders'], 0),
            (['new-task'], ['task', 'create'], ['bakery', 'Bad_Name', 'x'], 1),
            (['log'], ['task', 'log'], ['bakery', 'reserve', 'Checked stock.'], 0),
            (['log'], ['task', 'log'], ['bakery', 'reserve', 'two\nlines'], 1),
            (['close'], ['task', 'close'], ['bakery', 'reserve', 'finished', 'x'], 1),
            (['close'], ['task', 'close'], ['bakery', 'reserve', 'done', 'Checked.'], 0),
            (['close'], ['task', 'close'], ['bakery', 'reserve', 'cancelled', 'x'], 1),
            (['list'], ['task', 'list'], [], 0),
            (['list'], ['task', 'list'], ['--state', 'todo', 'bakery'], 0),
            (['list'], ['task', 'list'], ['--state'], 1),
            (['list'], ['task', 'list'], ['--state', 'open'], 1),
            (['lint'], ['records', 'lint'], [lint_target], 0),
            (['migrate'], ['records', 'migrate'], ['bakery'], 0),
            (['migrate'], ['records', 'migrate'], ['nowhere', '--dry-run'], 1),
            (['migrate'], ['records', 'migrate'], ['bakery', '--force'], 1),
        ]
        old_root = self.tmp / 'old' / 'records'
        for old, new, args, code in steps:
            with self.subTest(new=new, args=args):
                results = []
                for base, command, root in ((OLD, old, old_root), (NEW, new, self.root)):
                    words = [*base, *command, *(str(root / 'bakery') if a is lint_target else a for a in args)]
                    if old == ['close'] and code == 0:
                        preview = self.call([*words, '--preview', '--findings', FINDINGS], root)
                        self.assertEqual(preview.returncode, 0, preview.stderr)
                        token = json.loads(preview.stdout)['confirmation']
                        words.extend(('--confirm', token, '--findings', FINDINGS))
                    r = self.call(words, root)
                    results.append((r.returncode, r.stdout.replace(str(root), '<root>'), r.stderr.replace(str(root), '<root>')))
                self.assertEqual(results[0], results[1])
                self.assertEqual(results[1][0], code, results[1])
        trees = [self.tree(root) for root in (old_root, self.root)]
        ids = []
        for tree, root in zip(trees, (old_root, self.root)):
            key = 'bakery/project.json'
            metadata = json.loads((root / key).read_text())
            ids.append(uuid.UUID(metadata.pop('id')))
            tree[key] = metadata
        self.assertNotEqual(*ids)
        self.assertEqual(*trees)
        self.assertIn('bakery/history.md', self.tree(self.root))

    def test_lint_reports_a_problem_once_and_exits_2(self):
        self.hstack('project', 'register', 'bakery', 'x')
        product = self.root / 'bakery' / 'product.md'
        product.write_text('broken')
        old = self.call([*OLD, 'lint', str(product)])
        new = self.hstack('records', 'lint', str(product))
        self.assertEqual((new.returncode, new.stdout), (2, old.stdout))
        self.assertEqual(len(new.stdout.splitlines()), len(set(new.stdout.splitlines())))

    def test_migrate_dry_run_writes_nothing_and_the_real_run_moves_the_project(self):
        old = self.tmp / 'old-hstack' / 'bakery'
        old.mkdir(parents=True)
        (old / 'product.md').write_text('# Bakery\n')
        for args in (['init', '-q'], ['add', '-A'], ['commit', '-qm', 'old']):
            subprocess.run([*GIT, '-C', str(old.parent), *args], check=True)
        env = {'HSTACK_OLD_RECORDS': str(old.parent)}
        dry = self.hstack('records', 'migrate', 'bakery', '--dry-run', **env)
        self.assertEqual(dry.returncode, 0, dry.stderr)
        self.assertIn('would migrate', dry.stdout)
        self.assertTrue((old / 'product.md').is_file())
        self.assertFalse(self.root.exists())
        real = self.hstack('records', 'migrate', 'bakery', **env)
        self.assertEqual(real.returncode, 0, real.stderr)
        self.assertTrue((self.root / 'bakery' / 'product.md').is_file())
        again = self.hstack('records', 'migrate', 'bakery', **env)
        self.assertEqual((again.returncode, again.stdout), (0, 'project "bakery" is already migrated\n'))


class HelpAndRefusal(Temp):
    def test_help_after_complete_arguments_does_not_act(self):
        self.hstack('project', 'register', 'bakery', 'x')
        self.hstack('task', 'create', 'bakery', 'reserve', 'Reserve bread')
        before = self.tree(self.root)
        for args in (['task', 'close', 'bakery', 'reserve', 'done', '--help'], ['task', 'close', 'bakery', 'reserve', 'done', 'x', '-h'],
                     ['project', 'decide', 'bakery', '--help'], ['task', 'log', 'bakery', 'reserve', '--help']):
            r = self.hstack(*args)
            self.assertEqual(r.returncode, 0, args)
            self.assertIn(f'hstack {args[0]} {args[1]} <project>', r.stdout)
        self.assertEqual(self.tree(self.root), before)

    def test_wrong_calls_exit_1_with_the_new_names_and_write_nothing(self):
        for args in ([], ['task'], ['tasks'], ['task', 'start'], ['project', 'register', 'bakery'], ['records', 'lint'],
                     ['records', 'where', 'x'], ['project', 'resolve', 'x'], ['new-task', 'bakery', 'x', 'y']):
            r = self.hstack(*args)
            self.assertEqual((r.returncode, r.stdout), (1, ''), args)
            self.assertIn('hstack ', r.stderr)
            self.assertNotIn('new-project', r.stderr)
        self.assertFalse(self.root.exists())


class ProjectName(Temp):
    def names(self, folder):
        new = self.hstack('project', 'resolve', cwd=folder)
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
        self.hstack('project', 'register', 'bakery', 'x')
        self.hstack('task', 'create', 'bakery', 'reserve', 'Reserve bread')
        (self.root / 'bakery' / 'tasks' / 'reserve' / 'task.md').write_bytes(b'state: todo private words \xff')
        r = self.hstack('task', 'list')
        self.assertEqual(r.returncode, 1)
        self.assertRegex(r.stderr, r'^hstack task list failed: UnicodeDecodeError at records\.py:\d+\n$')
        r = self.hstack('task', 'close', 'bakery', 'reserve', 'done', 'x',
                        '--confirm', '0' * 64, '--findings', FINDINGS)
        self.assertEqual(r.returncode, 1)
        self.assertNotIn('private words', r.stderr)
        self.assertIn('task.md must be UTF-8 Markdown', r.stderr)

    def test_a_path_that_cannot_be_written_is_named(self):
        blocked = self.tmp / 'file'
        blocked.write_text('')
        r = self.hstack('project', 'register', 'bakery', 'x', root=blocked / 'records')
        self.assertEqual(r.returncode, 1)
        self.assertIn(str(blocked), r.stderr)
        self.assertNotIn('Traceback', r.stderr)


if __name__ == '__main__':
    unittest.main()
