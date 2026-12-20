"""Shared record behavior in isolated stores through the hstack CLI."""

from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest


CLI = Path(__file__).resolve().parents[1] / 'bin/hstack'
OVERVIEW = """# Library
## Overview
The library lends books.
## Structure and Relationships
The desk and the return slot update the same catalogue.
## Navigation
[Desk](desk.md) and [Returns](returns.md).
## Coverage
Loan and return flow verified. Holds are unexamined.
"""


class SharedWrites(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.store = Path(temp.name) / 'store'
        self.project = self.store / 'library'
        self.call('project', 'register', 'library', 'Borrow books.')

    def call(self, *args, body=None, code=0):
        result = subprocess.run([str(CLI), *args], input=body, capture_output=True, text=True,
                                env={**os.environ, 'HSTACK_RECORDS': str(self.store)}, timeout=10)
        if code is not None:
            self.assertEqual(result.returncode, code, result.stdout + result.stderr)
        return result

    def read(self, path):
        return json.loads(self.call('records', 'read', 'library', path).stdout)

    def write(self, path, revision, body, code=0):
        return self.call('records', 'write', 'library', path, '--revision', revision, body=body, code=code)

    def begin(self):
        self.call('task', 'create', 'library', 'onboarding', 'Onboard library')
        self.call('task', 'start', 'library', 'onboarding')

    def seed(self, path, revision, body, code=0):
        return self.call('records', 'write', 'library', path, '--revision', revision,
                         '--onboarding', 'onboarding', body=body, code=code)

    def race(self, *drafts, write=None):
        with ThreadPoolExecutor(len(drafts)) as pool:
            futures = [pool.submit(write or self.write, *draft, code=None) for draft in drafts]
            return [future.result() for future in futures]

    def add_map(self, topic=''):
        folder = self.project / 'map'
        folder.mkdir()
        (folder / 'overview.md').write_text(OVERVIEW)
        for name in ('desk', 'returns'):
            (folder / f'{name}.md').write_text(f'# {name}\n{topic}')

    def test_conflicting_updates_and_disjoint_updates(self):
        self.add_map()
        desk = 'map/desk.md'
        returns = 'map/returns.md'
        revision = self.read(desk)['revision']
        drafts = [(desk, revision, body) for body in ('# Desk A\n', '# Desk B\n')]
        results = self.race(*drafts)
        self.assertCountEqual([result.returncode for result in results], [0, 1])
        loser = next(result for result in results if result.returncode == 1)
        winner = next(draft[2] for draft, result in zip(drafts, results) if result.returncode == 0)
        self.assertEqual(json.loads(loser.stdout), self.read(desk))
        self.assertEqual((self.project / desk).read_text(), winner)

        updates = [(desk, self.read(desk)['revision'], '# Desk checked\n'),
                   (returns, self.read(returns)['revision'], '# Returns checked\n')]
        self.assertEqual([result.returncode for result in self.race(*updates)], [0, 0])
        for path, _, body in updates:
            self.assertEqual((self.project / path).read_text(), body)

    def test_current_graph_is_checked_across_writes_to_different_pages(self):
        self.add_map('[Stock](stock.md)\n')
        (self.project / 'map/stock.md').write_text('# Stock\n')
        drafts = [(path, self.read(path)['revision'], '# The catalogue was updated\n')
                  for path in ('map/desk.md', 'map/returns.md')]
        results = self.race(*drafts)
        self.assertCountEqual([result.returncode for result in results], [0, 1])
        loser = next(result for result in results if result.returncode == 1)
        self.assertIn('map/stock.md: unreachable', loser.stderr)
        self.call('records', 'lint', str(self.project))

    def test_ordinary_work_cannot_seed_missing_maps(self):
        for path, body in [('story-map.md', '# Journey\n'),
                           ('map/overview.md', OVERVIEW.replace('[Desk](desk.md) and [Returns](returns.md).', 'Desk.'))]:
            with self.subTest(path=path):
                result = self.write(path, 'missing', body, code=1)
                self.assertIn('onboarding', result.stderr)
                self.assertFalse((self.project / path).exists())
        self.assertFalse((self.project / 'tasks/onboarding').exists())

    def test_initialization_needs_the_matching_open_task_even_when_one_map_exists(self):
        self.add_map()
        self.begin()
        path = 'story-map.md'
        body = '# Borrow a book\n'
        self.write(path, 'missing', body, code=1)
        self.call('records', 'write', 'library', path, '--revision', 'missing',
                  '--onboarding', 'onboarding-2', body=body, code=1)
        self.assertFalse((self.project / path).exists())
        self.seed(path, 'missing', body)
        self.write(path, self.read(path)['revision'], body + 'Delivery available.\n')
        self.assertIn('Delivery available.', self.read(path)['text'])

    def test_closed_onboarding_cannot_create_a_missing_map(self):
        self.begin()
        (self.project / 'tasks/onboarding/task.md').write_text('---\nstate: cancelled\n---\n# Cancelled\n')
        self.seed('story-map.md', 'missing', '# Borrow a book\n', code=1)
        self.assertFalse((self.project / 'story-map.md').exists())

    def test_create_overview_and_publish_a_nested_detail(self):
        overview = OVERVIEW.replace('[Desk](desk.md) and [Returns](returns.md).',
                                    '[Product](../product.md#goal).')
        path = 'map/overview.md'
        self.call('records', 'lint', str(self.project))
        self.assertEqual(self.read(path), {'text': None, 'revision': 'missing'})
        self.begin()
        self.seed(path, self.read(path)['revision'], overview)

        detail = 'map/topics/catalogue.md'
        body = '# Catalogue\nSee [product](../../product.md).\n'
        self.write(detail, self.read(detail)['revision'], body)
        orphan = self.call('records', 'lint', str(self.project / detail), code=2)
        self.assertIn('map/topics/catalogue.md: unreachable', orphan.stdout)
        updated = overview.replace('[Product](../product.md#goal).',
                                   '[Catalogue][catalogue].\n\n[catalogue]: topics/catalogue.md#catalogue')
        self.write(path, self.read(path)['revision'], updated)
        self.call('records', 'lint', str(self.project / 'map'))

        revision = self.read(path)['revision']
        missing = self.write(path, revision, updated.replace('#catalogue', '#missing'), code=1)
        self.assertIn('anchor #missing does not exist', missing.stderr)
        self.assertEqual(self.read(path)['text'], updated)

    def test_shared_documents_keep_exact_bytes_and_create_without_overwriting(self):
        path = 'story-map.md'
        revision = self.read(path)['revision']
        drafts = [(path, revision, body) for body in ('# Journeys A\n', '# Journeys B\n')]
        self.begin()
        results = self.race(*drafts, write=self.seed)
        self.assertCountEqual([result.returncode for result in results], [0, 1])
        winner = next(draft[2] for draft, result in zip(drafts, results) if result.returncode == 0)
        self.assertEqual((self.project / path).read_text(), winner)

        path = 'conventions.md'
        body = '# Conventions: library\r\n'
        self.write(path, self.read(path)['revision'], body)
        self.assertEqual((self.project / path).read_bytes(), body.encode())
        self.assertEqual(self.read(path)['text'], body)
        path = 'product.md'
        product = self.read(path)
        self.write(path, product['revision'], 'missing required sections', code=1)
        self.write(path, product['revision'], product['text'].replace('\n# Product\n', '\n# Library\n'))
        self.call('records', 'lint', str(self.project))

    def test_unsafe_paths_and_links_refuse_without_touching_targets(self):
        outside = self.store / 'other'
        outside.mkdir()
        sentinel = outside / 'note.md'
        sentinel.write_text('# Other\n')
        (self.store / 'alias').symlink_to(self.project, target_is_directory=True)
        (self.project / 'conventions.md').symlink_to(sentinel)
        (self.project / 'map').symlink_to(outside, target_is_directory=True)

        self.call('records', 'read', 'alias', 'product.md', code=1)
        for path in ('../other/note.md', 'map/../product.md', 'map/note.md', 'conventions.md'):
            self.call('records', 'read', 'library', path, code=1)
            self.write(path, 'missing', '# Overwrite\n', code=1)
        lint = self.call('records', 'lint', str(self.project), code=2)
        self.assertIn('conventions.md: conventions.md must be a regular file without symbolic links', lint.stdout)
        self.assertEqual(sentinel.read_text(), '# Other\n')

    def test_map_links_cannot_escape_or_use_symbolic_evidence(self):
        self.add_map()
        outside = self.store / 'external.md'
        outside.write_text('# Outside\n')
        (self.project / 'alias.md').symlink_to(outside)
        path = 'map/overview.md'
        revision = self.read(path)['revision']
        for link, reason in (('../../external.md', 'must stay in the project folder'),
                             ('../alias.md', 'symbolic links are not allowed')):
            with self.subTest(link=link):
                draft = OVERVIEW + f'\n[Evidence]({link})\n'
                self.assertIn(reason, self.write(path, revision, draft, code=1).stderr)
                self.assertEqual(self.read(path)['revision'], revision)

    def test_shared_document_cannot_remove_a_referenced_heading(self):
        self.add_map()
        path = 'story-map.md'
        self.begin()
        self.seed(path, self.read(path)['revision'], '# Borrow a book\n')
        overview = 'map/overview.md'
        self.write(overview, self.read(overview)['revision'],
                   OVERVIEW + '\n[Journey](../story-map.md#borrow-a-book)\n')
        before = self.read(path)
        refused = self.write(path, before['revision'], '# Return a book\n', code=1)
        self.assertIn('anchor #borrow-a-book does not exist', refused.stderr)
        self.assertEqual(self.read(path), before)
