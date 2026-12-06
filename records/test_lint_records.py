"""records.py lint: run as a command on a project record folder, check what it reports.
Run: python3 -m unittest records/test_lint_records.py"""
import os, subprocess, sys, tempfile, unittest

LINT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'records.py')

GOOD_PRODUCT = '''---
summary: "Bakery customers reserve fresh bread so they never walk in for nothing."
---

# Bakery reservations

## Goal
Customers reserve bread before it comes out.

## Users and scenes
- Customer: commuter. Uses it the night before on a phone (expected)

## Principles
1. Reserved bread is always kept.

## Not doing
- Payments in the app — avoids refunds

## Works now
- A customer can reserve and cancel. — [shop-reserve](tasks/shop-reserve/task.md)
- Two people can both reserve the last bread. — [shop-onboarding](tasks/shop-onboarding/task.md)

## Open questions
- One shop or many?
'''


def make_project(d, product=GOOD_PRODUCT, version='0.18.0\n'):
    # Works now lines link the work item behind them (decided 2026-11-30); GOOD_PRODUCT links these two.
    for name, title in (('shop-reserve', 'Customers reserve'), ('shop-onboarding', 'Start records for the bakery app')):
        os.makedirs(os.path.join(d, 'tasks', name), exist_ok=True)
        open(os.path.join(d, 'tasks', name, 'task.md'), 'w').write(f'---\nstate: done\n---\n\n# {title}\n')
    if product is not None:
        open(os.path.join(d, 'product.md'), 'w', encoding='utf-8').write(product)
    if version is not None:
        open(os.path.join(d, 'hstack-version'), 'w', encoding='utf-8').write(version)


def lint(project_dir):
    return subprocess.run([sys.executable, LINT, 'lint', project_dir], capture_output=True, text=True)


class Product(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix='lint-')
        self.path = os.path.join(self.dir, 'product.md')
        make_project(self.dir, product=None)

    def write(self, text):
        with open(self.path, 'w', encoding='utf-8') as f:
            f.write(text)

    def test_template_shaped_product_passes(self):
        self.write(GOOD_PRODUCT)
        r = lint(self.dir)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(r.stdout.strip(), '')

    def test_missing_product_is_reported(self):
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('product.md: missing', r.stdout)

    def test_missing_summary_is_reported(self):
        self.write(GOOD_PRODUCT.replace('summary: "Bakery customers reserve fresh bread so they never walk in for nothing."\n', ''))
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('summary', r.stdout)

    def test_extra_section_is_reported(self):
        self.write(GOOD_PRODUCT + '\n## Epic candidates\n- study notes\n')
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('Epic candidates', r.stdout)

    def test_sections_out_of_order_are_reported(self):
        self.write(GOOD_PRODUCT.replace('## Principles', '## TMP').replace('## Goal', '## Principles').replace('## TMP', '## Goal'))
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('order', r.stdout)

    def test_subsections_are_allowed(self):
        self.write(GOOD_PRODUCT.replace('## Not doing', '### Detail\nmore\n\n## Not doing'))
        self.assertEqual(lint(self.dir).returncode, 0)

    def test_too_long_is_reported(self):
        self.write(GOOD_PRODUCT.replace('One shop or many?', 'x' * 6000))
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('6000', r.stdout)

    def test_works_now_line_without_task_link_is_reported(self):
        # Each Works now line ends with a link to the work item behind it; how it was checked lives in that task.md.
        for bad in ('- A customer can reserve and cancel.',
                    '- [2026-03-02, ran] A customer can reserve and cancel.',
                    '- A customer can reserve and cancel. (tasks/shop-reserve/task.md)'):
            self.write(GOOD_PRODUCT.replace('- A customer can reserve and cancel. — [shop-reserve](tasks/shop-reserve/task.md)', bad))
            r = lint(self.dir)
            self.assertEqual(r.returncode, 2, bad)
            self.assertIn('Works now', r.stdout, bad)

    def test_works_now_link_to_a_missing_task_is_reported(self):
        self.write(GOOD_PRODUCT.replace('tasks/shop-reserve/task.md', 'tasks/gone/task.md'))
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('tasks/gone/task.md', r.stdout)

    def test_every_problem_is_listed_with_the_file_path(self):
        self.write(GOOD_PRODUCT.replace('summary: "Bakery customers reserve fresh bread so they never walk in for nothing."\n', '') + '\n## Epic candidates\n')
        out = lint(self.dir).stdout.strip().splitlines()
        self.assertGreaterEqual(len(out), 2)
        self.assertTrue(all(l.startswith(self.path + ':') for l in out), out)


class HstackVersion(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix='lint-')

    def test_one_version_line_passes(self):
        make_project(self.dir)
        self.assertEqual(lint(self.dir).returncode, 0)

    def test_missing_version_is_reported(self):
        make_project(self.dir, version=None)
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('hstack-version: missing', r.stdout)

    def test_version_that_is_not_one_semver_line_is_reported(self):
        for bad in ['0.18\n', 'v0.18.0\n', '0.18.0\nnote\n', '']:
            make_project(self.dir, version=bad)
            r = lint(self.dir)
            self.assertEqual(r.returncode, 2, repr(bad))
            self.assertIn('hstack-version', r.stdout, repr(bad))


class History(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix='lint-')
        make_project(self.dir)
        os.makedirs(os.path.join(self.dir, 'tasks', 'reserve-cancel'))
        open(os.path.join(self.dir, 'tasks', 'reserve-cancel', 'task.md'), 'w').write('---\nstate: done\n---\n\n# Customers cancel\n')

    def write(self, text):
        open(os.path.join(self.dir, 'history.md'), 'w', encoding='utf-8').write(text)

    GOOD = ('- [2026-03-12 18:00] done: reserve-cancel — customers cancel up to 2 hours before. Checked: ran both cases. '
            'Limits: no cancel notice yet. [task](tasks/reserve-cancel/task.md)\n'
            '- [2026-03-13 09:10] cancelled: reserve-cancel — dropped, the shop stopped. [task](tasks/reserve-cancel/task.md)\n'
            '- [2026-04-01 10:00] decision: shop owners are users too — they check orders on a tablet.\n')

    def test_no_history_yet_is_fine(self):
        self.assertEqual(lint(self.dir).returncode, 0)

    def test_three_kinds_of_line_pass(self):
        self.write(self.GOOD)
        r = lint(self.dir)
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_old_and_free_lines_are_reported(self):
        for bad in ['11-26 talked about tags\n', '# History\n', '- [2026-03-12] done: reserve-cancel — x [task](tasks/reserve-cancel/task.md)\n',
                    '- [2026-03-12 18:00] note: something\n', '- [2026-03-12 18:00] finished reserve-cancel\n']:
            self.write(bad)
            r = lint(self.dir)
            self.assertEqual(r.returncode, 2, repr(bad))
            self.assertIn('history.md', r.stdout, repr(bad))

    def test_done_without_task_link_is_reported(self):
        self.write('- [2026-03-12 18:00] done: reserve-cancel — works.\n')
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('link', r.stdout)

    def test_done_with_broken_task_link_is_reported(self):
        self.write('- [2026-03-12 18:00] done: gone — works. [task](tasks/gone/task.md)\n')
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('tasks/gone/task.md', r.stdout)

    def test_blank_lines_are_ignored(self):
        self.write(self.GOOD + '\n\n')
        self.assertEqual(lint(self.dir).returncode, 0)


class Conventions(unittest.TestCase):
    GOOD = ('# Conventions: bakery\n\n## Run and check\n'
            '- Check each layer on the dev preview (port 61101), never on the live app. Why: the shop uses the live app. Source: (user 2026-03-01)\n'
            '- Real phone checks are reported apart from desktop checks. Why: mic and sound differ. Source: [layer table](tasks/x/layers.md)\n')

    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix='lint-')
        make_project(self.dir)

    def write(self, text):
        open(os.path.join(self.dir, 'conventions.md'), 'w', encoding='utf-8').write(text)

    def test_no_conventions_yet_is_fine(self):
        self.assertEqual(lint(self.dir).returncode, 0)

    def test_template_shaped_conventions_pass(self):  # noqa
        self.write(self.GOOD)
        r = lint(self.dir)
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_missing_title_is_reported(self):
        self.write(self.GOOD.replace('# Conventions: bakery\n', ''))
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('title', r.stdout)

    def test_line_without_why_or_source_is_reported(self):
        for bad in ['- Use port 61101. Source: (user 2026-03-01)\n', '- Use port 61101. Why: live app.\n']:
            self.write(self.GOOD + bad)
            r = lint(self.dir)
            self.assertEqual(r.returncode, 2, repr(bad))
            self.assertIn('conventions.md', r.stdout)

    def test_too_long_is_reported(self):
        self.write(self.GOOD + ('- x. Why: y. Source: (user 2026-03-01)\n' * 300))
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('8000', r.stdout)


TASK = '''---
state: doing
---

# Customers cancel a reservation

## Why
Customers who cannot come have to phone the shop (owner, 2026-03-01).

## Spec
A customer cancels up to 2 hours before pickup; after that the app says to call.

## Decided
- Cancelled reservations keep their row with a state. Why: leftover counts need them. [source](design-state-summary.md)

## Results and open
- [ran] cancel 3 hours before works
- open: owner screen refresh
'''


class Task(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix='lint-')
        make_project(self.dir)
        self.work = os.path.join(self.dir, 'tasks', 'reserve-cancel')
        os.makedirs(self.work)

    def put(self, name, text='x'):
        path = os.path.join(self.work, name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        open(path, 'w', encoding='utf-8').write(text)

    def test_template_shaped_task_passes(self):
        self.put('task.md', TASK)
        r = lint(self.dir)
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_candidate_with_title_why_and_spec_passes(self):
        self.put('task.md', '---\nstate: todo\n---\n\n# Owners see cancellations\n\n## Why\nx\n\n## Spec\nx\n')
        self.assertEqual(lint(self.dir).returncode, 0)

    def test_missing_task_file_is_reported(self):
        self.put('log.md', '')
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('task.md: missing', r.stdout)

    def test_bad_or_missing_state_is_reported(self):
        for text in [TASK.replace('state: doing', 'state: waiting'), TASK.replace('---\nstate: doing\n---\n\n', '')]:
            self.put('task.md', text)
            r = lint(self.dir)
            self.assertEqual(r.returncode, 2)
            self.assertIn('state', r.stdout)

    def test_extra_section_is_reported(self):
        self.put('task.md', TASK + '\n## Things done\n- x\n')
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('Things done', r.stdout)

    def test_sections_out_of_order_are_reported(self):
        self.put('task.md', TASK.replace('## Why', '## TMP').replace('## Spec', '## Why').replace('## TMP', '## Spec'))
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('order', r.stdout)

    def test_dated_section_heading_is_reported(self):
        self.put('task.md', TASK.replace('## Decided', '## Decided (2026-03-05 user)'))
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('date', r.stdout)

    def test_missing_title_is_reported(self):
        self.put('task.md', TASK.replace('# Customers cancel a reservation\n', ''))
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('title', r.stdout)

    def test_too_long_is_reported(self):
        self.put('task.md', TASK + 'x' * 10000)
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('10000', r.stdout)

    def test_allowed_names_at_the_top_pass(self):
        self.put('task.md', TASK)
        self.put('log.md', '- [2026-03-05 14:20] started\n')
        self.put('layers.md', '# Layers: reserve-cancel\n\n| # | Layer | Done when | State |\n|---|---|---|---|\n')
        for name in ['pages/cancel-flow/page.html', 'files/count-script.py', '.raw/x.jsonl']:
            self.put(name)
        r = lint(self.dir)
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_unknown_names_at_the_top_are_reported(self):
        self.put('task.md', TASK)
        for name in ['조사-정리.md', 'notes.md', 'chart.html', 'audit-x-request.md', 'scratch/a.txt']:
            self.put(name)
        out = lint(self.dir).stdout
        for name in ['조사-정리.md', 'notes.md', 'chart.html', 'audit-x-request.md', 'scratch']:
            self.assertIn(name, out)

    def test_flat_agent_files_at_the_top_are_reported(self):
        # Delegation files live in <kind>/<topic>/, not flat at the top.
        self.put('task.md', TASK)
        for name in ['research-cancel-rules-request.md', 'research-cancel-rules-fable.md', 'impl-2-sonnet.md']:
            self.put(name)
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        for name in ['research-cancel-rules-request.md', 'research-cancel-rules-fable.md', 'impl-2-sonnet.md']:
            self.assertIn(name, r.stdout)


class QuestionFolder(unittest.TestCase):
    """records/task.md: <kind>/<topic>/ holds request.md, one report per agent (<agent>.md, rerun <agent>-2.md),
    summary.md, and .raw/. kind is research, design, redteam, impl, or review; topic is English kebab-case."""
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix='lint-')
        make_project(self.dir)
        self.work = os.path.join(self.dir, 'tasks', 'reserve-cancel')
        os.makedirs(self.work)
        open(os.path.join(self.work, 'task.md'), 'w', encoding='utf-8').write(TASK)

    def put(self, name, text='x'):
        path = os.path.join(self.work, name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        open(path, 'w', encoding='utf-8').write(text)

    def test_a_full_question_folder_of_every_kind_passes(self):
        for kind in ['research', 'design', 'redteam', 'breaktest', 'impl', 'review', 'eval']:
            for name in ['request.md', 'terra.md', 'sonnet.md', 'terra-2.md', 'summary.md', '.raw/terra-events.jsonl']:
                self.put(f'{kind}/cancel-rules/{name}')
        r = lint(self.dir)
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_an_eval_folder_holds_the_summary_and_raw_runs(self):
        # Eval runs go to .raw/ (not in git); the main's summary.md is the record.
        self.put('eval/change-hstack/summary.md')
        self.put('eval/change-hstack/.raw/run-1a2b/batch.json')
        self.put('eval/change-hstack/.raw/run-1a2b/case-x/r1/turn1.jsonl')
        self.assertEqual(lint(self.dir).returncode, 0, lint(self.dir).stdout)

    def test_the_mains_own_summary_alone_passes(self):
        self.put('research/noshow-policies/summary.md')
        self.assertEqual(lint(self.dir).returncode, 0)

    def test_unknown_files_inside_a_question_folder_are_reported(self):
        # Any lowercase name is a report (<agent>.md); a name cannot tell a note from an agent, so only the shape is checked.
        for name in ['chart.html', 'Terra.md', 'terra_2.md', 'scratch/a.txt']:
            self.put(f'research/cancel-rules/{name}')
        self.put('research/cancel-rules/request.md')
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        for name in ['chart.html', 'Terra.md', 'terra_2.md', 'scratch']:
            self.assertIn(f'cancel-rules/{name}', r.stdout)
        self.assertNotIn('request.md', r.stdout)

    def test_files_directly_in_a_kind_folder_are_reported(self):
        self.put('research/request.md')
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('research/request.md', r.stdout)

    def test_topic_names_must_be_english_kebab_case(self):
        for topic in ['취소-규칙', 'Cancel_Rules']:
            self.put(f'research/{topic}/request.md')
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('취소-규칙', r.stdout)
        self.assertIn('Cancel_Rules', r.stdout)

    def test_an_unknown_kind_folder_is_reported(self):
        self.put('audit/cancel-rules/request.md')
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('audit', r.stdout)


class WorkLog(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix='lint-')
        make_project(self.dir)
        self.work = os.path.join(self.dir, 'tasks', 'reserve-cancel')
        os.makedirs(self.work)
        open(os.path.join(self.work, 'task.md'), 'w').write('---\nstate: doing\n---\n\n# Customers cancel\n')

    def write(self, text):
        open(os.path.join(self.work, 'log.md'), 'w', encoding='utf-8').write(text)

    def test_timestamped_lines_pass(self):
        self.write('- [2026-03-05 14:20] Cancel deadline set to 2 hours before pickup, because the owner plans baking then.\n\n'
                   '- [2026-03-05 14:25] Decided (user): keep cancelled rows — "지우지 말고 남겨"\n')
        r = lint(self.dir)
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_drifted_lines_are_reported(self):
        for bad in ['# Work log\n', '- [2026-03-05 14:20 KST] x\n', '- [2026-03-05] x\n', '- 2026-03-05 14:20 x\n', 'free text\n']:
            self.write(bad)
            r = lint(self.dir)
            self.assertEqual(r.returncode, 2, repr(bad))
            self.assertIn('log.md', r.stdout, repr(bad))


class ProjectTop(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix='lint-')
        make_project(self.dir)

    def test_allowed_names_pass(self):
        for d in ['tasks', 'interaction']:
            os.makedirs(os.path.join(self.dir, d), exist_ok=True)
        for f in ['history.md']:
            open(os.path.join(self.dir, f), 'w').write('')
        r = lint(self.dir)
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_old_and_unknown_names_are_reported(self):
        os.makedirs(os.path.join(self.dir, 'understandings'))
        os.makedirs(os.path.join(self.dir, 'eval'))  # eval runs live in the work item (tasks/<work>/eval/<topic>/)
        os.makedirs(os.path.join(self.dir, 'design'))  # older screen records: migrate's rewrite moves them into interaction/
        os.makedirs(os.path.join(self.dir, 'files'))  # old files migrate keeps until its rewrite step
        for f in ['journal.md', 'board.json', 'decisions.md', 'log.md', 'DESIGN.md']:
            open(os.path.join(self.dir, f), 'w').write('')
        out = lint(self.dir).stdout
        for name in ['understandings', 'eval', 'journal.md', 'board.json', 'decisions.md']:
            self.assertIn(name, out)
        self.assertIn(os.path.join(self.dir, 'log.md') + ':', out)


class Layers(unittest.TestCase):
    GOOD = ('# Layers: reserve-cancel\n\nCheck environment: dev preview on phone. Ship: merge to main and restart.\n\n'
            '| # | Layer | Done when | State |\n|---|---|---|---|\n'
            '| 1 | Cancel button | cancel 3 hours before works on the phone | done (2026-03-05, user cancelled once) |\n'
            '| 2 | Owner screen | owner sees the cancel within a minute | not started |\n')

    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix='lint-')
        make_project(self.dir)
        self.work = os.path.join(self.dir, 'tasks', 'reserve-cancel')
        os.makedirs(self.work)
        open(os.path.join(self.work, 'task.md'), 'w').write('---\nstate: doing\n---\n\n# Customers cancel\n')

    def write(self, text):
        open(os.path.join(self.work, 'layers.md'), 'w', encoding='utf-8').write(text)

    def test_template_shaped_layers_pass(self):
        self.write(self.GOOD)
        r = lint(self.dir)
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_missing_title_is_reported(self):
        self.write(self.GOOD.replace('# Layers: reserve-cancel\n', ''))
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2)
        self.assertIn('layers.md', r.stdout)

    def test_missing_or_different_table_header_is_reported(self):
        for bad in [self.GOOD.replace('| # | Layer | Done when | State |', '| # | 레이어 | 끝 | 상태 |'),
                    self.GOOD.split('| # |')[0]]:
            self.write(bad)
            r = lint(self.dir)
            self.assertEqual(r.returncode, 2)
            self.assertIn('table', r.stdout)



class Interaction(unittest.TestCase):
    """interaction/ as defined in records/interaction.md, interaction-plane.md and interaction-touchpoint.md."""
    README = ('# Interaction: bakery\n\n| File | Holds | Read when |\n|---|---|---|\n'
              '| structure.md | the touchpoints and the ways between them | adding a touchpoint |\n'
              '| surface.md | tokens and the base style | choosing a color or a size |\n'
              '| touchpoints/reserve.md | the reserve page | changing the reserve page |\n')
    STRUCTURE = ('# Structure: bakery\n\n## Rules\n'
                 '- A failed save shows where it failed and keeps what was typed. Why: unhappy path, nothing typed is lost. Source: (user 2026-03-05)\n\n'
                 '## Once used\n- inline message — reserve — app/reserve/Form.tsx. Why: the error sits by its field. Source: [reserve](../tasks/shop-reserve/task.md)\n\n'
                 '## Open problems\n- [open] Where the list keeps its scroll on return, on the phone\n'
                 '- [fixing: tasks/shop-reserve] Cancel has no undo\n')
    SURFACE = ('# Surface: bakery\n\n## Base style\nRadix Themes. Changed on it: the accent color. Why: the shop sign is green. Source: (user 2026-03-05)\n\n'
               '## Tokens\n| Token | Role | Value | Why | Source |\n|---|---|---|---|---|\n'
               '| accent | the one action on a page | app/styles/tokens.css | the shop sign | (user 2026-03-05) |\n\n'
               '## Rules\n- Sizes come from the type scale only. Why: type scale. Source: (user 2026-03-05)\n')
    TOUCHPOINT = ('# reserve\n\n## Purpose\nA customer reserves bread for tomorrow morning. seen\n\n'
                  '## Contains / Leaves out\nContains the bread list and the time. Leaves out payment.\n\n'
                  '## Paths and states\nPlace in structure.md: under the shop. Ways in and out: from the shop link, back to the shop.\n\n'
                  '| State | What is seen | What the person can do |\n|---|---|---|\n'
                  '| ideal | the bread list | reserve |\n| loading | the list outline | wait |\n'
                  '| empty | "Nothing to reserve yet" | come back later |\n| error | the reason, and the list kept | try again |\n'
                  '| partial | cannot occur: the list comes in one response | - |\n\n'
                  '## Arrangement\nsingle column; header, bread list, reserve button\n\n'
                  '## Exceptions\n\n## Sources\n- [reserve](../../tasks/shop-reserve/task.md)\n')

    def setUp(self):
        self.dir = tempfile.mkdtemp(prefix='lint-')
        make_project(self.dir)
        self.ix = os.path.join(self.dir, 'interaction')
        os.makedirs(os.path.join(self.ix, 'touchpoints'))
        self.write('README.md', self.README)
        self.write('structure.md', self.STRUCTURE)
        self.write('surface.md', self.SURFACE)
        self.write('touchpoints/reserve.md', self.TOUCHPOINT)

    def write(self, name, text):
        with open(os.path.join(self.ix, name), 'w', encoding='utf-8') as f:
            f.write(text)

    def reported(self, name, text):
        self.write(name, text)
        r = lint(self.dir)
        self.assertEqual(r.returncode, 2, r.stdout)
        self.assertIn(name.split('/')[-1], r.stdout)
        return r.stdout

    def test_template_shaped_folder_passes(self):
        r = lint(self.dir)
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_a_single_file_can_be_linted_by_path(self):  # the Stop hook passes changed files one by one
        for name in ['README.md', 'structure.md', 'surface.md', 'touchpoints/reserve.md']:
            r = lint(os.path.join(self.ix, name))
            self.assertEqual(r.returncode, 0, name + ': ' + r.stdout)

    def test_unknown_names_at_the_top_are_reported(self):
        self.write('components.md', '# Components: bakery\n')  # the old name; Skeleton is skeleton.md
        self.reported('README.md', self.README + '| components.md | x | x |\n')

    def test_an_empty_file_is_reported(self):
        self.reported('README.md', self.README + '| skeleton.md | components | placing a part |\n')
        self.reported('skeleton.md', '')

    def test_readme_must_list_every_file(self):
        self.write('skeleton.md', '# Skeleton: bakery\n\n## Rules\n- One action per page. Why: hierarchy. Source: (user 2026-03-05)\n')
        self.reported('README.md', self.README)

    def test_plane_title_and_sections(self):
        self.reported('structure.md', self.STRUCTURE.replace('# Structure: bakery', '# Flows'))
        self.reported('structure.md', self.STRUCTURE + '\n## Patterns\n- x\n')
        self.reported('structure.md', self.STRUCTURE.replace('## Rules', '## Base style\nx\n\n## Rules'))  # surface.md only
        once = self.STRUCTURE.split('## Once used')[1].split('## Open problems')[0]
        self.reported('structure.md', self.STRUCTURE.replace(once, '\n') + '\n## Once used' + once)  # order

    def test_plane_lines(self):
        self.reported('structure.md', self.STRUCTURE.replace(' Why: unhappy path, nothing typed is lost.', ''))
        self.reported('structure.md', self.STRUCTURE.replace(' Source: (user 2026-03-05)', '', 1))
        self.reported('structure.md', self.STRUCTURE.replace('. Source: [reserve](../tasks/shop-reserve/task.md)', ''))
        self.reported('structure.md', self.STRUCTURE.replace(' Why: the error sits by its field.', ''))  # Once used without Why
        self.reported('structure.md', self.STRUCTURE.replace('- [open] Where', '- Where'))
        self.reported('structure.md', self.STRUCTURE.replace('[fixing: tasks/shop-reserve]', '[fixing: tasks/no-such-work]'))

    def test_surface_tokens_table(self):
        self.reported('surface.md', self.SURFACE.replace('| Token | Role | Value | Why | Source |', '| Token | Value |'))

    def test_touchpoint_sections(self):
        name = 'touchpoints/reserve.md'
        self.reported(name, self.TOUCHPOINT.replace('## Exceptions\n\n', ''))
        arr = self.TOUCHPOINT.split('## Arrangement')[1].split('## Exceptions')[0]
        self.reported(name, self.TOUCHPOINT.replace('## Arrangement' + arr, '').replace('## Purpose', '## Arrangement' + arr + '## Purpose'))
        self.reported(name, self.TOUCHPOINT.replace('## Arrangement', '## Layout'))

    def test_touchpoint_lines(self):
        name = 'touchpoints/reserve.md'
        self.reported(name, self.TOUCHPOINT.replace('tomorrow morning. seen', 'tomorrow morning.'))
        self.reported(name, self.TOUCHPOINT.replace('| partial | cannot occur: the list comes in one response | - |\n', ''))
        self.reported(name, self.TOUCHPOINT.replace('- [reserve](../../tasks/shop-reserve/task.md)', '- the reserve work'))


if __name__ == '__main__':
    unittest.main()
