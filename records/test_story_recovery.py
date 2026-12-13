"""Behavior checks for interrupted selection and legacy extraction."""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
CLI = ROOT / 'bin/hstack'
STORY = """# Bakery journeys

| Outcome | Order | Collect | Tasks |
|---|---|---|---|
| Reserve bread | ✓ Pick a loaf | ○ Scan a pickup code | |
| Get a refund | | ○ Return a loaf | |
"""
LEGACY = """---
summary: "Make reservations predictable."
---

# Bakery

## Goal
Reserve bread in advance.

[what to collect]: #pickup

## Users and scenes
A commuter shops on a phone.

## Principles
Keep each reservation.

## Not doing
Payments.

## Works now
- Customers choose a loaf. — [initial work](tasks/reserve/task.md)

## Open questions
{questions}
## Story Map

### Collect what you ordered

<a id="pickup"></a>

[See the pickup details](#pickup).
[Original product goal](#goal).
[Another pickup link](product.md#pickup).
[What to collect][what to collect].

| Outcome | Collect |
|---|---|
| Reserve a loaf | Show a pickup code |

[Initial work](tasks/reserve/task.md#spec).

### Working across tasks in one project

| Outcome | Get oriented | Coordinate |
|---|---|---|
| Spot overlap | ✓ Read related work | ○ Compare changes |
| Coordinate later | | ○ Track a dependency |
"""


class StoryRecords(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.store = Path(temp.name) / 'records'
        self.env = dict(os.environ, HSTACK_RECORDS=str(self.store))
        self.project = self.store / 'bakery'
        self.product = self.project / 'product.md'
        self.story = self.project / 'story-map.md'
        self.call('project', 'register', 'bakery', 'Reserve bread.')

    def call(self, *args, status=0, body=None):
        if args[:2] == ('task', 'close'):
            findings = json.dumps({k: {'reason': 'The fixture exercises task linking only.'}
                                   for k in ('product', 'story-map', 'project-map', 'interaction', 'conventions')})
            preview = subprocess.run([str(CLI), *args, '--preview', '--findings', findings],
                                     env=self.env, capture_output=True, text=True, check=True)
            args = (*args, '--confirm', json.loads(preview.stdout)['confirmation'], '--findings', findings)
        result = subprocess.run([str(CLI), *args], env=self.env, text=True, capture_output=True,
                                input=body, timeout=10)
        self.assertEqual(result.returncode, status, result.stdout + result.stderr)
        return result

    def test_process_exit_after_task_publication_recovers_and_keeps_closed_links(self):
        self.story.write_text(STORY)
        fault = """
import os, records
from unittest.mock import patch
atomic_write = records.maps.atomic_write

def interrupt(folder, name, data, mode):
    if name == 'story-map.md':
        os._exit(47)
    atomic_write(folder, name, data, mode)

with patch.object(records.maps, 'atomic_write', interrupt):
    records.main(['story-select', 'bakery', 'Reserve bread', 'first', 'Reserve a loaf'])
"""
        result = subprocess.run([sys.executable, '-c', fault], cwd=ROOT / 'records',
                                env=self.env, timeout=10)
        self.assertEqual(result.returncode, 47)
        self.assertEqual(self.story.read_text(), STORY)
        path = self.project / 'tasks/first'
        self.assertTrue((path / 'task.md').exists())
        self.assertEqual((path / 'log.md').read_text().count(' created'), 1)
        self.call('task', 'create', 'bakery', 'first', 'Unrelated work', status=1)
        revision = json.loads(self.call('records', 'read', 'bakery', 'story-map.md').stdout)['revision']
        removed = '\n'.join(line for line in STORY.splitlines() if '| Reserve bread |' not in line) + '\n'
        self.call('records', 'write', 'bakery', 'story-map.md', '--revision', revision,
                  body=removed, status=1)

        def select(work):
            result = self.call('story', 'select', 'bakery', 'Reserve bread', work, 'Reserve a loaf')
            return json.loads(result.stdout)['status']

        self.assertEqual(select('second'), 'recovered')
        self.assertEqual(select('second'), 'reused')
        self.call('task', 'close', 'bakery', 'first', 'cancelled', 'Restart requested.')
        self.assertEqual(select('second'), 'created')
        self.call('task', 'close', 'bakery', 'second', 'done', 'Checked the order.')
        self.assertEqual(select('third'), 'created')
        self.assertEqual(select('fourth'), 'reused')
        text = self.story.read_text()
        for work in ('first', 'second', 'third'):
            self.assertEqual(text.count(f'tasks/{work}/task.md'), 1)
        self.assertIn('| Get a refund | | ○ Return a loaf | |', text)
        self.assertIn('✓ Pick a loaf | ○ Scan a pickup code', text)
        self.assertFalse((self.project / '.story-selection.json').exists())
        closed = self.project / 'tasks/second/task.md'
        state = closed.read_bytes()
        revision = json.loads(self.call('records', 'read', 'bakery', 'story-map.md').stdout)['revision']
        available = text.replace('○ Scan a pickup code', '✓ Scan a pickup code')
        self.call('records', 'write', 'bakery', 'story-map.md', '--revision', revision, body=available)
        self.assertEqual(self.story.read_text(), available)
        self.assertEqual(closed.read_bytes(), state)
        self.call('records', 'lint', str(self.project))

    def test_migration_preserves_anchors_legacy_evidence_and_retains_destinations_on_retry(self):
        self.call('task', 'create', 'bakery', 'reserve', 'Reserve bread')
        source = LEGACY.format(questions='')
        self.product.write_text(source)
        dry = self.call('records', 'migrate-product', 'bakery', '--dry-run')
        self.assertEqual(json.loads(dry.stdout)['status'], 'would-migrate')
        self.assertEqual(self.product.read_text(), source)
        self.assertFalse(self.story.exists())

        applied = self.call('records', 'migrate-product', 'bakery')
        self.assertEqual(json.loads(applied.stdout)['status'], 'migrated')
        product, story = self.product.read_text(), self.story.read_text()
        self.assertIn('### Goal\nReserve bread in advance.', product)
        self.assertIn('## Story Map\n\n### Collect what you ordered', story)
        self.assertIn('<a id="pickup"></a>', story)
        self.assertIn('[See the pickup details](#pickup)', story)
        self.assertIn('[Original product goal](product.md#goal)', story)
        self.assertIn('[Another pickup link](#pickup)', story)
        self.assertIn('[what to collect]: #pickup', story)
        self.assertIn('tasks/reserve/task.md#spec', story)
        self.assertIn('| Spot overlap | ✓ Read related work | ○ Compare changes |', story)
        self.assertIn('| Coordinate later | | ○ Track a dependency |', story)
        self.assertIn('[initial work](tasks/reserve/task.md)', story)
        self.assertIn('## Legacy Works now', story)
        self.assertNotIn('story-map.md', product)

        # Replay with the Product write interrupted after the standalone file was saved.
        self.product.write_text(source)
        self.call('records', 'migrate-product', 'bakery')
        self.assertEqual(self.product.read_text(), product)
        self.assertEqual(self.story.read_text(), story)
        repeated = self.call('records', 'migrate-product', 'bakery')
        self.assertEqual(json.loads(repeated.stdout)['status'], 'already-current')
        self.call('records', 'lint', str(self.project))

    def test_unclassified_questions_and_conflicting_map_preserve_the_sources(self):
        self.call('task', 'create', 'bakery', 'reserve', 'Reserve bread')
        source = LEGACY.format(questions='- Do commuters need two pickups?\n')
        self.product.write_text(source)
        blocked = self.call('records', 'migrate-product', 'bakery', status=1)
        result = json.loads(blocked.stdout)
        self.assertEqual(result['status'], 'needs-review')
        self.assertIn('Do commuters need two pickups?', result['findings'][0]['text'])
        self.assertEqual(self.product.read_text(), source)
        self.assertFalse(self.story.exists())

        source = LEGACY.format(questions='')
        self.product.write_text(source)
        self.story.write_text(STORY)
        conflict = self.call('records', 'migrate-product', 'bakery', status=1)
        self.assertIn('embedded and standalone Story Maps differ', conflict.stderr)
        self.assertEqual(self.product.read_text(), source)
        self.assertEqual(self.story.read_text(), STORY)

    def test_lint_validates_the_current_hierarchy_and_story_link_metadata(self):
        self.product.write_text(self.product.read_text().replace('### Personas', '### User types'))
        self.story.write_text(STORY.replace('○ Scan a pickup code', 'Scan a pickup code').replace(
            '○ Return a loaf | |', '○ Return a loaf | todo |'))
        result = self.call('records', 'lint', str(self.project), status=2)
        for message in ('### Personas', 'start with ✓ or ○', 'Tasks must contain only links'):
            self.assertIn(message, result.stdout)
        self.story.write_text(STORY.replace('○ Return a loaf | |',
                                            '○ Return a loaf | [old](tasks/old/task.md) |'))
        result = self.call('records', 'lint', str(self.story), status=2)
        self.assertIn('links tasks/old/task.md, which does not exist', result.stdout)
