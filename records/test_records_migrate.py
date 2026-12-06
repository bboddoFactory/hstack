"""records.py migrate: move one project's records from the old layout (<hstack repo>/data/story-map/<project>,
HSTACK_OLD_RECORDS overrides) to the records root outside the repository (HSTACK_RECORDS here), the part a machine
can do. Called as a command on a temporary git repo and a separate temporary records root.
Run: python3 -m unittest records/test_records_migrate.py"""
import json, os, subprocess, sys, tempfile, unittest

HERE = os.path.dirname(os.path.abspath(__file__))
CLI = os.path.join(HERE, 'records.py')

OLD_TASK = '# 손님이 예약을 취소한다\n\n## 나온 이유\n전화가 많다.\n\n## 정한 것 (2026-03-05 사용자)\n- 지우지 않는다.\n'
OLD_LOG = '# 작업 로그\n- [2026-03-05 KST] 시작했다.\n- [2026-03-06 10:00] 정했다. (사용자)\n'


class Migrate(unittest.TestCase):
    def setUp(self):
        self.repo = tempfile.mkdtemp(prefix='migrate-')
        self.old = os.path.join(self.repo, 'data', 'story-map', 'bakery')
        self.newroot = tempfile.mkdtemp(prefix='records-root-')
        self.new = os.path.join(self.newroot, 'bakery')
        files = {
            'product.md': '# 동네 빵집\n\n## 목적\n빵 예약\n',
            'hstack-version': '0.18.0\n',
            'board.json': json.dumps({'format': 'task-board', 'project': 'bakery', 'tasks': [
                {'path': 'tasks/예약-취소/작업.md', 'name': '손님이 예약을 취소한다', 'state': 'doing'},
                {'path': 'tasks/끝난-일/작업.md', 'name': '가게 주인이 예약을 본다', 'state': 'done', 'verb': 'x'},
                {'path': 'tasks/그만둔-일/작업.md', 'name': '알림을 보낸다', 'state': 'cancelled'}]}, ensure_ascii=False),
            'log.md': '03-01 대화 기록\n',
            'journal.md': '- 2026-03-01 규칙을 바꿨다.\n',
            'project-guide.md': '# 기준\n## 실행\n포트 61101\n',
            'DESIGN.md': '# design\n',
            'decisions.md': '# 결정\n',
            'board-legacy.json': '{}',
            'understandings/1차/정리.md': 'x',
            'designs/a/설계.md': 'x',
            'handoffs/h.md': 'x',
            'eval/runs/r1/meta.json': '{}',
            'design/README.md': '# design\n',
            'tasks/예약-취소/작업.md': OLD_TASK,
            'tasks/예약-취소/log.md': OLD_LOG,
            'tasks/예약-취소/레이어.md': '| 레이어 |\n',
            'tasks/예약-취소/조사-정리.md': '조사',
            'tasks/예약-취소/구현-1-terra-events.jsonl': '{}',
            'tasks/예약-취소/구현-1-terra-stderr.txt': 'err',
            'tasks/예약-취소/자료/흐름/원본.html': '<html>flow</html>',
            'tasks/예약-취소/research-rules-request.md': 'req',
            'tasks/예약-취소/research-rules-fable.md': 'rep',
            'tasks/예약-취소/자료/흐름/길.svg': '<svg/>',
            'tasks/예약-취소/자료/흐름/20261101-090000.html': '<link href="/data/story-map/hstack-diagram/viewer/diagram-viewer.css">',
            'tasks/끝난-일/자료/옛그림/20261101-090000.html': 'x',
            'tasks/끝난-일/작업.md': '# 가게 주인이 예약을 본다\n\n## 결과\n됐다.\n',
            'tasks/끝난-일/log.md': '- [2026-03-02 09:00] 끝.\n',
            'tasks/끝난-일/보고.md': '보고',
            'tasks/그만둔-일/작업.md': '# 알림을 보낸다\n',
            'tasks/카드-없음/작업.md': '# 카드 없는 일\n',
            'tasks/옛-폴더/메모.md': '메모',
        }
        for rel, text in files.items():
            p = os.path.join(self.old, rel)
            os.makedirs(os.path.dirname(p), exist_ok=True)
            open(p, 'w', encoding='utf-8').write(text)
        open(os.path.join(self.repo, '.gitignore'), 'w').write('*.log\n')
        self.git('init', '-q')
        self.git('add', '-A')
        self.git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'old records')
        # ignored files are not in the git backup
        for rel in ['tasks/예약-취소/.astra-x.log', 'understandings/raw.log']:
            open(os.path.join(self.old, rel), 'w').write('raw')

    def git(self, *args):
        return subprocess.run(['git', '-C', self.repo, *args], capture_output=True, text=True, check=True).stdout

    def run_cli(self, *args):
        return subprocess.run([sys.executable, CLI, *args], capture_output=True, text=True,
                              env={**os.environ, 'HSTACK_RECORDS': self.newroot,
                                   'HSTACK_OLD_RECORDS': os.path.join(self.repo, 'data', 'story-map')})

    def read(self, *parts):
        return open(os.path.join(self.new, *parts), encoding='utf-8').read()

    def exists(self, *parts):
        return os.path.exists(os.path.join(self.new, *parts))

    def migrate(self, *extra):
        r = self.run_cli('migrate', 'bakery', *extra)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        return r

    def test_refuses_when_the_old_records_have_uncommitted_changes(self):
        open(os.path.join(self.old, 'product.md'), 'a').write('more\n')
        r = self.run_cli('migrate', 'bakery')
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('commit', r.stdout + r.stderr)
        self.assertTrue(os.path.isdir(self.old))
        self.assertFalse(os.path.exists(self.new))

    def test_dry_run_changes_nothing_and_says_what_it_would_do(self):
        r = self.migrate('--dry-run')
        self.assertTrue(r.stdout.strip())
        self.assertTrue(os.path.isdir(self.old))
        self.assertFalse(os.path.exists(self.new))
        self.assertEqual(self.git('status', '--porcelain'), '')

    def test_moves_the_project_and_drops_old_kinds(self):
        self.migrate()
        self.assertFalse(os.path.exists(self.old))
        for gone in ['board.json', 'board-legacy.json', 'log.md', 'journal.md', 'decisions.md',
                     'understandings', 'designs', 'handoffs']:
            self.assertFalse(self.exists(gone), gone)
        for kept in ['hstack-version', 'DESIGN.md', 'design/README.md']:
            self.assertTrue(self.exists(kept), kept)

    def lint_lines(self):
        r = self.run_cli('lint', self.new)
        return (r.stdout + r.stderr).splitlines()

    def test_product_and_project_guide_wait_behind_stubs_for_the_rewrite(self):
        self.migrate()
        self.assertEqual(self.read('files', 'old-product.md'), '# 동네 빵집\n\n## 목적\n빵 예약\n')
        self.assertEqual(self.read('files', 'old-project-guide.md'), '# 기준\n## 실행\n포트 61101\n')
        self.assertFalse(self.exists('project-guide.md'))
        product = self.read('product.md')
        self.assertIn('files/old-product.md', product)
        self.assertIn('Rewrite', product)
        conventions = self.read('conventions.md')
        self.assertIn('files/old-project-guide.md', conventions)
        self.assertIn('Rewrite', conventions)
        for line in self.lint_lines():
            for name in ('product.md:', 'conventions.md:'):
                self.assertNotIn(name, line)

    def test_stub_product_keeps_the_old_summary(self):
        open(os.path.join(self.old, 'product.md'), 'w', encoding='utf-8').write(
            '---\nsummary: "동네 빵집 예약"\n---\n\n# 동네 빵집\n')
        self.git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-am', 'summary')
        self.migrate()
        self.assertIn('summary: "동네 빵집 예약"', self.read('product.md'))
        self.assertIn('summary: "동네 빵집 예약"', self.read('files', 'old-product.md'))

    def test_no_project_guide_means_no_conventions(self):
        self.git('rm', '-q', os.path.join('data', 'story-map', 'bakery', 'project-guide.md'))
        self.git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'no guide')
        self.migrate()
        self.assertFalse(self.exists('conventions.md'))
        self.assertFalse(self.exists('files', 'old-project-guide.md'))

    def test_open_work_item_keeps_its_old_files_and_gets_a_template_task(self):
        self.migrate()
        w = ('tasks', '예약-취소')
        task = self.read(*w, 'task.md')
        self.assertTrue(task.startswith('---\nstate: doing\n---\n'), task)
        self.assertIn('# 손님이 예약을 취소한다', task)
        self.assertIn('files/old-task.md', task)
        self.assertEqual(self.read(*w, 'files', 'old-task.md'), OLD_TASK)
        self.assertEqual(self.read(*w, 'files', 'old-log.md'), OLD_LOG)
        log = self.read(*w, 'log.md').splitlines()
        self.assertEqual(len(log), 1)
        self.assertIn('files/old-log.md', log[0])
        self.assertEqual(self.read(*w, 'files', 'old-layers.md'), '| 레이어 |\n')
        self.assertEqual(self.read(*w, 'files', '조사-정리.md'), '조사')
        self.assertEqual(self.read(*w, 'pages', '흐름', 'page.html'), '<html>flow</html>')
        self.assertTrue(self.exists(*w, 'pages', '흐름', '길.svg'))
        self.assertTrue(self.exists(*w, '.raw', '구현-1-terra-events.jsonl'))
        self.assertTrue(self.exists(*w, '.raw', '구현-1-terra-stderr.txt'))
        self.assertFalse(self.exists(*w, '작업.md'))
        self.assertFalse(self.exists(*w, '자료'))

    def test_finished_work_items_keep_only_a_minimal_task_and_get_history_lines(self):
        self.migrate()
        done = self.read('tasks', '끝난-일', 'task.md')
        self.assertTrue(done.startswith('---\nstate: done\n---\n'), done)
        self.assertIn('# 가게 주인이 예약을 본다', done)
        self.assertEqual(sorted(os.listdir(os.path.join(self.new, 'tasks', '끝난-일'))), ['task.md'])
        self.assertIn('state: cancelled', self.read('tasks', '그만둔-일', 'task.md'))
        history = self.read('history.md').splitlines()
        stamp = self.git('log', '-1', '--format=%cd', '--date=format:%Y-%m-%d %H:%M').strip()
        self.assertIn(f'- [{stamp}] done: 끝난-일 — 가게 주인이 예약을 본다. [task](tasks/끝난-일/task.md)', history)
        self.assertIn(f'- [{stamp}] cancelled: 그만둔-일 — 알림을 보낸다. [task](tasks/그만둔-일/task.md)', history)

    def test_a_folder_without_a_card_becomes_todo_and_is_reported(self):
        r = self.migrate()
        self.assertIn('state: todo', self.read('tasks', '카드-없음', 'task.md'))
        self.assertIn('카드-없음', r.stdout)

    def test_after_the_script_lint_lists_what_the_rewrite_still_removes(self):
        self.migrate()
        problems = [l for l in self.lint_lines() if l.strip()]
        self.assertTrue(problems)
        for l in problems:
            self.assertTrue(any(f'/{n}:' in l for n in ('files', 'DESIGN.md', 'design')), l)

    def test_running_twice_changes_nothing_the_second_time(self):
        self.migrate()
        before = {os.path.join(d, f): open(os.path.join(d, f), 'rb').read() for d, _, fs in os.walk(self.new) for f in fs}
        r = self.migrate()
        self.assertIn('already', r.stdout)
        after = {os.path.join(d, f): open(os.path.join(d, f), 'rb').read() for d, _, fs in os.walk(self.new) for f in fs}
        self.assertEqual(before, after)

    def test_the_records_root_becomes_its_own_git_repository(self):
        self.migrate()
        r = subprocess.run(['git', '-C', self.newroot, 'rev-parse', '--show-toplevel'], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(os.path.realpath(r.stdout.strip()), os.path.realpath(self.newroot))

    def test_dropped_files_can_be_restored_from_git(self):
        self.migrate()
        self.assertEqual(self.git('show', 'HEAD:data/story-map/bakery/understandings/1차/정리.md'), 'x')


    def test_a_folder_without_a_task_file_keeps_its_files_and_is_reported(self):
        r = self.migrate()
        self.assertIn('state: todo', self.read('tasks', '옛-폴더', 'task.md'))
        self.assertEqual(self.read('tasks', '옛-폴더', 'files', '메모.md'), '메모')
        self.assertIn('옛-폴더', r.stdout)

    def test_ignored_files_are_never_deleted(self):
        self.migrate()
        self.assertEqual(self.read('tasks', '예약-취소', '.raw', '.astra-x.log'), 'raw')
        self.assertEqual(self.read('.raw', 'dropped', 'understandings', 'raw.log'), 'raw')

    def test_project_level_eval_runs_are_dropped(self):
        # Runs now live in a work item's eval/<topic>/.raw/; old project-level runs are dropped like other old kinds.
        self.migrate()
        self.assertFalse(os.path.exists(os.path.join(self.new, 'eval')))

    def test_an_untracked_file_that_is_not_ignored_still_refuses(self):
        open(os.path.join(self.old, 'tasks', '예약-취소', 'new-note.md'), 'w').write('x')
        r = self.run_cli('migrate', 'bakery')
        self.assertNotEqual(r.returncode, 0)
        self.assertTrue(os.path.isdir(self.old))

    def test_flat_agent_files_go_to_files(self):
        # Delegation files now live in <kind>/<topic>/ (records/task.md); old flat names are history.
        self.migrate()
        self.assertEqual(self.read('tasks', '예약-취소', 'files', 'research-rules-request.md'), 'req')
        self.assertEqual(self.read('tasks', '예약-취소', 'files', 'research-rules-fable.md'), 'rep')
        self.assertFalse(self.exists('tasks', '예약-취소', 'research-rules-request.md'))

    def test_pages_point_to_the_viewer_at_its_new_address(self):
        self.migrate()
        page = self.read('tasks', '예약-취소', 'pages', '흐름', '20261101-090000.html')
        self.assertEqual(page, '<link href="/viewer/diagram-viewer.css">')


class ProjectNames(unittest.TestCase):
    # Project names are the code repository's folder name, kept as they are (not kebab-case).
    def test_existing_project_names_are_kept(self):
        for name in ['RoadToGlobalTech', 'new_flovy', '개인용 컨퍼런스 브리핑']:
            repo = tempfile.mkdtemp(prefix='migrate-name-')
            old = os.path.join(repo, 'data', 'story-map', name)
            os.makedirs(old)
            open(os.path.join(old, 'product.md'), 'w').write('# x\n')
            subprocess.run(['git', '-C', repo, 'init', '-q'], check=True)
            subprocess.run(['git', '-C', repo, 'add', '-A'], check=True)
            subprocess.run(['git', '-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'x'], check=True)
            newroot = tempfile.mkdtemp(prefix='records-root-')
            r = subprocess.run([sys.executable, CLI, 'migrate', name], capture_output=True, text=True,
                               env={**os.environ, 'HSTACK_RECORDS': newroot, 'HSTACK_OLD_RECORDS': os.path.join(repo, 'data', 'story-map')})
            self.assertEqual(r.returncode, 0, name + ': ' + r.stdout + r.stderr)
            self.assertTrue(os.path.isfile(os.path.join(newroot, name, 'product.md')), name)


if __name__ == '__main__':
    unittest.main()
