"""records.py commands, called the way the main calls them: as a command line, on a temporary records root.
The tests set HSTACK_RECORDS to a temporary directory.
Run: python3 -m unittest records/test_records_cli.py"""
import json, os, re, subprocess, sys, tempfile, unittest

if __package__:
    from .test_close import FINDINGS
else:
    from test_close import FINDINGS

HERE = os.path.dirname(os.path.abspath(__file__))
CLI = os.path.join(HERE, 'records.py')
VERSION = json.load(open(os.path.join(HERE, '..', '.claude-plugin', 'plugin.json')))['version']
STAMP = r'\d{4}-\d{2}-\d{2} \d{2}:\d{2}'


class Cli(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix='records-')
        self.addCleanup(temp.cleanup)
        self.root = temp.name

    def run_cli(self, *args):
        return subprocess.run([sys.executable, CLI, *args], capture_output=True, text=True,
                              env={**os.environ, 'HSTACK_RECORDS': self.root}, cwd=getattr(self, 'cwd', None))

    def ok(self, *args):
        r = self.run_cli(*args)
        self.assertEqual(r.returncode, 0, f'{args}: {r.stdout}{r.stderr}')
        return r

    def read(self, *parts):
        with open(os.path.join(self.root, *parts), encoding='utf-8') as stream:
            return stream.read()

    def lint_clean(self, project):
        r = self.run_cli('lint', os.path.join(self.root, project))
        self.assertEqual(r.returncode, 0, r.stdout)

    def project_with_task(self):
        self.ok('new-project', 'bakery', 'Customers reserve fresh bread.')
        self.ok('new-task', 'bakery', 'reserve-cancel', 'Customers cancel a reservation')

    def close_task(self, project, task, outcome, result):
        args = ('close', project, task, outcome, result)
        token = json.loads(self.ok(*args, '--preview', '--findings', FINDINGS).stdout)['confirmation']
        self.ok(*args, '--confirm', token, '--findings', FINDINGS)


class Standalone(Cli):
    def test_start_needs_no_owner_or_onboarding_and_creates_no_claim(self):
        self.project_with_task()
        from unittest.mock import patch
        repo = os.path.join(self.root, 'source')
        tree = os.path.join(self.root, 'linked')
        subprocess.run(['git', 'init', '-q', repo], check=True)
        subprocess.run(['git', '-C', repo, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
                        'commit', '-qm', 'base', '--allow-empty'], check=True)
        subprocess.run(['git', '-C', repo, 'worktree', 'add', '-q', '--detach', tree], check=True)
        self.cwd = tree
        with patch.dict(os.environ, HERDR_ENV='1', HSTACK_OWNER=os.path.join(self.root, 'absent')):
            for _ in range(2):
                self.ok('start', 'bakery', 'reserve-cancel')
            self.assertEqual(self.read('bakery', 'tasks', 'reserve-cancel', 'log.md').count('started by hstack'), 1)
            self.assertIn('state: doing', self.read('bakery', 'tasks', 'reserve-cancel', 'task.md'))
            self.assertFalse(os.path.exists(os.path.join(
                self.root, 'bakery', 'tasks', 'reserve-cancel', 'workspace.json')))
            self.close_task('bakery', 'reserve-cancel', 'done', 'Verified reservation cancellation.')
            self.lint_clean('bakery')


class NewProject(Cli):
    def test_creates_product_and_version_that_pass_lint(self):
        self.ok('new-project', 'bakery', 'Customers reserve fresh bread.')
        product = self.read('bakery', 'product.md')
        self.assertIn('summary: "Customers reserve fresh bread."', product)
        self.assertEqual([line for line in product.splitlines() if line.startswith('## ')],
                         ['## Purpose', '## Users', '## Value', '## Principles'])
        self.assertEqual(self.read('bakery', 'hstack-version').strip(), VERSION)
        self.lint_clean('bakery')

    def test_project_name_is_the_repository_folder_name_as_it_is(self):
        for name in ['RoadToGlobalTech', 'new_flovy', 'Hippo']:
            self.ok('new-project', name, 'x')
            self.assertTrue(os.path.isfile(os.path.join(self.root, name, 'product.md')))
        for bad in ['', 'a/b', '..']:
            self.assertNotEqual(self.run_cli('new-project', bad, 'x').returncode, 0, repr(bad))

    def test_refuses_an_existing_project_and_keeps_it(self):
        self.ok('new-project', 'bakery', 'first')
        r = self.run_cli('new-project', 'bakery', 'second')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('first', self.read('bakery', 'product.md'))


class NewTask(Cli):
    def test_creates_task_and_log_that_pass_lint(self):
        self.project_with_task()
        task = self.read('bakery', 'tasks', 'reserve-cancel', 'task.md')
        self.assertTrue(task.startswith('---\nstate: todo\nclose-review: required\n---\n'), task)
        self.assertIn('# Customers cancel a reservation', task)
        log = self.read('bakery', 'tasks', 'reserve-cancel', 'log.md').splitlines()
        self.assertEqual(len(log), 1)
        self.assertRegex(log[0], r'^- \[' + STAMP + r'\] \S')
        self.lint_clean('bakery')

    def test_refuses_names_that_are_not_english_kebab_case(self):
        self.ok('new-project', 'bakery', 'x')
        for bad in ['예약-취소', 'Reserve_Cancel', 'reserve cancel', '-x']:
            r = self.run_cli('new-task', 'bakery', bad, 'title')
            self.assertNotEqual(r.returncode, 0, bad)
        self.assertFalse(os.path.exists(os.path.join(self.root, 'bakery', 'tasks')) and os.listdir(os.path.join(self.root, 'bakery', 'tasks')))

    def test_refuses_an_existing_task_and_a_missing_project(self):
        self.project_with_task()
        self.assertNotEqual(self.run_cli('new-task', 'bakery', 'reserve-cancel', 'again').returncode, 0)
        self.assertIn('# Customers cancel a reservation', self.read('bakery', 'tasks', 'reserve-cancel', 'task.md'))
        self.assertNotEqual(self.run_cli('new-task', 'nowhere', 'x', 'y').returncode, 0)


class Log(Cli):
    def test_appends_a_timestamped_line(self):
        self.project_with_task()
        self.ok('log', 'bakery', 'reserve-cancel', 'Cancel deadline set to 2 hours before pickup.')
        lines = self.read('bakery', 'tasks', 'reserve-cancel', 'log.md').splitlines()
        self.assertEqual(len(lines), 2)
        self.assertRegex(lines[1], r'^- \[' + STAMP + r'\] Cancel deadline set to 2 hours before pickup\.$')
        self.lint_clean('bakery')

    def test_refuses_multi_line_text_and_a_missing_task(self):
        self.project_with_task()
        self.assertNotEqual(self.run_cli('log', 'bakery', 'reserve-cancel', 'a\nb').returncode, 0)
        self.assertNotEqual(self.run_cli('log', 'bakery', 'nope', 'x').returncode, 0)
        self.assertEqual(len(self.read('bakery', 'tasks', 'reserve-cancel', 'log.md').splitlines()), 1)


class Close(Cli):
    def test_done_sets_state_adds_history_and_log(self):
        self.project_with_task()
        self.close_task('bakery', 'reserve-cancel', 'done', 'Customers cancel up to 2 hours before. Checked: ran both cases.')
        task = self.read('bakery', 'tasks', 'reserve-cancel', 'task.md')
        self.assertIn('state: done', task)
        self.assertNotIn('state: todo', task)
        history = self.read('bakery', 'history.md').splitlines()
        self.assertEqual(len(history), 1)
        self.assertRegex(history[0], r'^- \[' + STAMP + r'\] done: reserve-cancel — Customers cancel up to 2 hours before\. '
                         r'Checked: ran both cases\. \[task\]\(tasks/reserve-cancel/task\.md\) <!-- close:[\w-]+ -->$')
        self.assertIn('done', self.read('bakery', 'tasks', 'reserve-cancel', 'log.md').splitlines()[-1])
        self.lint_clean('bakery')

    def test_cancelled_works_the_same_way(self):
        self.project_with_task()
        self.close_task('bakery', 'reserve-cancel', 'cancelled', 'The shop stopped reservations.')
        self.assertIn('state: cancelled', self.read('bakery', 'tasks', 'reserve-cancel', 'task.md'))
        self.assertIn('] cancelled: reserve-cancel — The shop stopped reservations.', self.read('bakery', 'history.md'))
        self.lint_clean('bakery')

    def test_refuses_other_outcomes_and_already_closed_tasks(self):
        self.project_with_task()
        self.assertNotEqual(self.run_cli('close', 'bakery', 'reserve-cancel', 'finished', 'x').returncode, 0)
        self.close_task('bakery', 'reserve-cancel', 'done', 'x')
        self.assertNotEqual(self.run_cli('close', 'bakery', 'reserve-cancel', 'done', 'again').returncode, 0)
        self.assertEqual(len(self.read('bakery', 'history.md').splitlines()), 1)


class Decide(Cli):
    def test_appends_a_decision_line(self):
        self.project_with_task()
        self.ok('decide', 'bakery', 'Shop owners are users too — they check orders on a tablet.')
        self.assertRegex(self.read('bakery', 'history.md').splitlines()[-1],
                         r'^- \[' + STAMP + r'\] decision: Shop owners are users too — they check orders on a tablet\.$')
        self.lint_clean('bakery')


class List(Cli):
    def test_lists_work_items_with_state_and_title_and_filters_by_state(self):
        self.project_with_task()
        self.ok('new-task', 'bakery', 'owner-screen', 'Owners see cancellations')
        self.ok('log', 'bakery', 'owner-screen', 'started')
        self.close_task('bakery', 'reserve-cancel', 'done', 'x')
        self.ok('new-project', 'blog', 'y')
        self.ok('new-task', 'blog', 'first-post', 'Write the first post')
        out = self.ok('list').stdout
        self.assertIn('bakery/reserve-cancel', out)
        self.assertIn('Owners see cancellations', out)
        self.assertIn('blog/first-post', out)
        todo = self.ok('list', '--state', 'todo').stdout
        self.assertIn('bakery/owner-screen', todo)
        self.assertNotIn('reserve-cancel', todo)
        only = self.ok('list', 'blog').stdout
        self.assertIn('blog/first-post', only)
        self.assertNotIn('bakery', only)


class LintFiles(Cli):
    def test_lint_on_one_file_checks_only_that_file(self):
        self.project_with_task()
        # another file in the same project is broken; linting only the task log must not report it
        open(os.path.join(self.root, 'bakery', 'product.md'), 'w').write('broken')
        log = os.path.join(self.root, 'bakery', 'tasks', 'reserve-cancel', 'log.md')
        self.assertEqual(self.run_cli('lint', log).returncode, 0)
        open(log, 'a').write('free text\n')
        r = self.run_cli('lint', log)
        self.assertEqual(r.returncode, 2)
        self.assertIn('log.md', r.stdout)
        self.assertNotIn('product.md', r.stdout)

    def test_lint_on_one_task_file_checks_it(self):
        self.project_with_task()
        task = os.path.join(self.root, 'bakery', 'tasks', 'reserve-cancel', 'task.md')
        open(task, 'a').write('\n## Notes (2026-03-05)\n')
        r = self.run_cli('lint', task)
        self.assertEqual(r.returncode, 2)
        self.assertIn('task.md', r.stdout)


if __name__ == '__main__':
    unittest.main()


class RecordsRoot(Cli):
    def ignored(self, path):
        return subprocess.run(['git', '-C', self.root, 'check-ignore', '-q', path]).returncode == 0

    def test_a_new_records_root_keeps_raw_output_and_heavy_files_out_of_git(self):
        self.ok('new-project', 'bakery', 'Customers reserve fresh bread.')
        for path in ['bakery/tasks/x/.raw/run.jsonl', 'bakery/tasks/x/research/q/.raw/out.txt', 'bakery/tasks/x/files/shot.png', '.DS_Store']:
            self.assertTrue(self.ignored(path), path)
        for path in ['bakery/product.md', 'bakery/tasks/x/task.md', 'bakery/tasks/x/research/q/sol.md']:
            self.assertFalse(self.ignored(path), path)

    def test_an_existing_records_root_keeps_its_own_ignore_file(self):
        subprocess.run(['git', '-C', self.root, 'init', '-q'], check=True)
        open(os.path.join(self.root, '.gitignore'), 'w').write('custom/\n')
        self.ok('new-project', 'bakery', 'Customers reserve fresh bread.')
        self.assertEqual(self.read('.gitignore'), 'custom/\n')


class MigratedNames(Cli):
    """Migration keeps old work item folder names (links point to them); commands on an existing item take that name."""
    def setUp(self):
        super().setUp()
        self.ok('new-project', 'bakery', 'Customers reserve fresh bread.')
        self.work = '예약-취소'
        folder = os.path.join(self.root, 'bakery', 'tasks', self.work)
        os.makedirs(folder)
        open(os.path.join(folder, 'task.md'), 'w', encoding='utf-8').write('---\nstate: todo\n---\n\n# Customers cancel a reservation\n\n## Why\n\n## Spec\n')
        open(os.path.join(folder, 'log.md'), 'w', encoding='utf-8').write('- [2026-12-06 15:00] Migrated from hstack 0.18 records; task.md holds the state carried over.\n')

    def test_log_and_close_take_an_existing_migrated_name(self):
        self.ok('log', 'bakery', self.work, 'Checked the cancel button.')
        self.close_task('bakery', self.work, 'done', 'Cancelling works.')
        self.assertIn('state: done', self.read('bakery', 'tasks', self.work, 'task.md'))
        self.assertIn(f'done: {self.work}', self.read('bakery', 'history.md'))
        self.assertIn('Checked the cancel button.', self.read('bakery', 'tasks', self.work, 'log.md'))

    def test_a_new_work_item_still_needs_an_english_kebab_name(self):
        r = self.run_cli('new-task', 'bakery', '새-작업', 'A new item')
        self.assertNotEqual(r.returncode, 0)
