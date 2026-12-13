"""records-check.py as a Stop hook: given the hook's stdin JSON, it checks current-project records changed
since the session's last check, and asks the agent to fix them by printing {"decision": "block", ...}.
Run: python3 -m unittest hooks/test_records_check.py"""
import shutil, json, os, subprocess, sys, tempfile, time, unittest

HERE = os.path.dirname(os.path.abspath(__file__))
HOOK = os.path.join(HERE, 'records-check.py')
CLI = os.path.join(HERE, '..', 'records', 'records.py')


class StopHook(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp(prefix='records-root-')
        self.state = tempfile.mkdtemp(prefix='records-state-')
        self.addCleanup(shutil.rmtree, self.root)
        self.addCleanup(shutil.rmtree, self.state)
        self.cwd = os.path.join(self.state, 'bakery')
        os.mkdir(self.cwd)
        self.env = {**os.environ, 'HSTACK_RECORDS': self.root, 'HSTACK_CHECK_STATE': self.state}
        subprocess.run([sys.executable, CLI, 'new-project', 'bakery', 'x'], env=self.env, check=True, capture_output=True)
        subprocess.run([sys.executable, CLI, 'new-task', 'bakery', 'reserve-cancel', 'Customers cancel'], env=self.env, check=True, capture_output=True)
        self.first_check()

    def hook(self, active=False, sid='s1'):
        r = subprocess.run([sys.executable, HOOK], input=json.dumps({'session_id': sid, 'cwd': self.cwd, 'stop_hook_active': active}),
                           capture_output=True, text=True, env=self.env)
        self.assertEqual(r.returncode, 0, r.stderr)
        return json.loads(r.stdout) if r.stdout.strip() else None

    def first_check(self):
        self.hook()  # the session's first check sets the starting point
        time.sleep(1.1)

    def path(self, *parts):
        return os.path.join(self.root, 'bakery', *parts)

    def test_project_boundary(self):
        subprocess.run([sys.executable, CLI, 'new-project', 'other', 'x'], env=self.env, check=True, capture_output=True)
        with open(os.path.join(self.root, 'other', 'product.md'), 'w') as f:
            f.write('broken')
        self.assertIsNone(self.hook())
        with open(self.path('product.md'), 'w') as f:
            f.write('broken')
        self.assertIn('bakery', self.hook()['reason'])

    def test_same_name_bound_folders_keep_stop_checks_separate(self):
        second = os.path.join(self.state, 'second', 'bakery')
        os.makedirs(second)
        for cwd, key in [(self.cwd, 'bakery'), (second, 'other')]:
            subprocess.run([sys.executable, CLI, 'new-project', key, 'x', '--here'],
                           cwd=cwd, env=self.env, check=True, capture_output=True)
        other_product = os.path.join(self.root, 'other', 'product.md')
        with open(other_product, 'w') as f:
            f.write('broken')
        self.assertIsNone(self.hook())
        self.cwd = second
        self.assertIn(other_product, self.hook()['reason'])

    def test_mixed_changes_without_payload_cwd(self):
        other = os.path.join(self.root, 'other')
        os.mkdir(other)
        for folder in [other, self.path()]:
            with open(os.path.join(folder, 'product.md'), 'w') as f:
                f.write('broken')
        result = subprocess.run([sys.executable, HOOK], cwd=self.cwd, env=self.env,
                                input=json.dumps({'session_id': 's1'}), capture_output=True,
                                text=True, check=True)
        reason = json.loads(result.stdout)['reason']
        self.assertIn(self.path('product.md'), reason)
        self.assertNotIn(other, reason)

    def test_unknown_project_never_checks_everything(self):
        with open(self.path('product.md'), 'w') as f:
            f.write('broken')
        self.cwd = self.state
        self.assertIsNone(self.hook())
        self.cwd = os.path.join(self.state, 'missing')
        self.assertIsNone(self.hook())

    def test_linked_checkout_and_session_switch(self):
        repo = os.path.join(self.state, 'bakery')
        subprocess.run(['git', 'init', '-q', repo], check=True)
        subprocess.run(['git', '-C', repo, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid',
                        'commit', '-qm', 'test', '--allow-empty'], check=True)
        linked = os.path.join(self.state, 'feature')
        subprocess.run(['git', '-C', repo, 'worktree', 'add', '-q', '--detach', linked], check=True)
        with open(self.path('product.md'), 'w') as f:
            f.write('broken')
        self.cwd = self.state
        self.assertIsNone(self.hook())
        self.cwd = os.path.join(linked, 'src')
        os.mkdir(self.cwd)
        self.assertIn('bakery', self.hook()['reason'])

    def test_no_changes_means_no_block(self):
        self.assertIsNone(self.hook())

    def test_a_good_change_passes(self):
        subprocess.run([sys.executable, CLI, 'log', 'bakery', 'reserve-cancel', 'decided x'], env=self.env, check=True)
        self.assertIsNone(self.hook())

    def test_a_broken_changed_record_blocks_with_the_problem(self):
        open(self.path('tasks', 'reserve-cancel', 'log.md'), 'a').write('free text\n')
        out = self.hook()
        self.assertEqual(out['decision'], 'block')
        self.assertIn('log.md', out['reason'])
        self.assertIn('records/', out['reason'])  # points to where the definitions are

    def test_old_problems_in_unchanged_files_are_not_reported(self):
        open(self.path('product.md'), 'w').write('broken')
        os.utime(self.path('product.md'), (time.time() - 3600, time.time() - 3600))
        self.assertIsNone(self.hook())

    def test_a_new_file_in_the_wrong_place_blocks(self):
        open(self.path('journal.md'), 'w').write('x')
        open(self.path('tasks', 'reserve-cancel', 'notes.md'), 'w').write('x')
        out = self.hook()
        self.assertEqual(out['decision'], 'block')
        self.assertIn('journal.md', out['reason'])
        self.assertIn('notes.md', out['reason'])

    def test_free_folders_are_not_checked(self):
        for sub in ['files', 'pages/flow', '.raw']:
            os.makedirs(self.path('tasks', 'reserve-cancel', sub), exist_ok=True)
            open(self.path('tasks', 'reserve-cancel', sub, 'anything.txt'), 'w').write('x')
        self.assertIsNone(self.hook())

    def test_requests_and_reports_in_question_folders_pass(self):
        for kind in ['impl', 'research']:
            os.makedirs(self.path('tasks', 'reserve-cancel', kind, 'layer-one'))
            for name in ['request.md', 'sol.md', 'sol-2.md']:
                open(self.path('tasks', 'reserve-cancel', kind, 'layer-one', name), 'w').write('x')
        self.assertIsNone(self.hook())

    def test_a_badly_named_file_in_a_question_folder_blocks(self):
        os.makedirs(self.path('tasks', 'reserve-cancel', 'impl', 'layer-one'))
        open(self.path('tasks', 'reserve-cancel', 'impl', 'layer-one', 'Notes.txt'), 'w').write('x')
        out = self.hook()
        self.assertEqual(out['decision'], 'block')
        self.assertIn('Notes.txt', out['reason'])

    def test_a_broken_interaction_file_blocks(self):  # interaction/ is a checked record, not a free folder
        os.makedirs(self.path('interaction'))
        open(self.path('interaction', 'structure.md'), 'w').write('# Flows\n')
        out = self.hook()
        self.assertEqual(out['decision'], 'block')
        self.assertIn('structure.md', out['reason'])

    def test_does_not_block_twice_in_a_row(self):
        open(self.path('tasks', 'reserve-cancel', 'log.md'), 'a').write('free text\n')
        self.assertIsNone(self.hook(active=True))

    def test_failed_check_retries_until_records_are_valid(self):
        log = self.path('tasks', 'reserve-cancel', 'log.md')
        with open(log, 'a') as f:
            f.write('free text\n')
        self.assertIsNotNone(self.hook())
        self.assertIsNone(self.hook(active=True))
        self.assertIsNotNone(self.hook())  # unchanged, still invalid
        with open(log, 'w') as f:
            f.write('- [2026-01-01 00:00] fixed\n')
        self.assertIsNone(self.hook())
        self.assertIsNone(self.hook())

    def test_deleted_task_record_blocks_until_restored(self):
        task = self.path('tasks', 'reserve-cancel', 'task.md')
        saved = task + '.saved'
        os.rename(task, saved)
        self.assertIn('task.md: missing', self.hook()['reason'])
        self.assertIn('task.md: missing', self.hook()['reason'])
        os.rename(saved, task)
        self.assertIsNone(self.hook())

    def test_first_check_detects_deleted_project_record(self):
        product = self.path('product.md')
        os.unlink(product)
        self.assertIn(product + ': missing', self.hook(sid='fresh')['reason'])
        self.assertIn(product + ': missing', self.hook(sid='fresh')['reason'])

    def test_bad_input_does_not_crash(self):
        r = subprocess.run([sys.executable, HOOK], input='not json', capture_output=True, text=True, env=self.env)
        self.assertEqual(r.returncode, 0)


if __name__ == '__main__':
    unittest.main()
