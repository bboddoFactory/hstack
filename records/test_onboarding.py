"""Local onboarding tests with synthetic projects and SessionStart envelopes."""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

if __package__:
    from .identity import Location
else:
    from identity import Location


ROOT = Path(__file__).resolve().parents[1]
PRODUCT = '''---
summary: Bakery reservations
---

# Bakery
## Purpose
### Problem
Unsold bread accumulates in the evening.
### Goal
Customers reserve bread before collection.
## Users
### Personas
Bakery staff and local customers.
### Scenes
Customers reserve for their commute home.
## Value
### Core Value
Customers know their order is available.
### Success Criteria
Staff fill orders before the pickup window.
## Principles
### Product Principles
Keep reservations easy to cancel.
### Non-goals
Home delivery.
'''
OVERVIEW = '''# Overview
## Overview
Reservations are planned.
## Structure and Relationships
The menu and pickup schedule are confirmed.
## Navigation
Read the Product record and Story Map.
## Coverage
Queue behavior remains unknown.
'''


class Onboarding(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.base = Path(temporary.name).resolve()
        self.source = self.base / 'bakery'
        self.source.mkdir()
        self.store = self.base / 'records'
        self.project = self.store / 'bakery'
        self.task = self.project / 'tasks' / 'onboarding'
        self.env = dict(PATH=os.environ['PATH'], HOME=str(self.base), HSTACK_RECORDS=str(self.store),
                        GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM='1', PYTHONDONTWRITEBYTECODE='1')

    def cli(self, *args, code=0, data=None, cwd=None, direct=False):
        command = [sys.executable, ROOT / 'records/records.py'] if direct else [ROOT / 'bin/hstack']
        if args[:2] == ('task', 'close') or args[0] == 'close':
            findings = json.dumps({key: {'reason': 'The handoff review required no further edits.'}
                                    for key in ('product', 'story-map', 'project-map', 'interaction', 'conventions')})
            preview = (*args, '--preview', '--findings', findings)
            if code:
                args = preview
            else:
                result = subprocess.run([*command, *preview], cwd=self.source, env=self.env,
                                        text=True, capture_output=True, check=True)
                args = (*args, '--confirm', json.loads(result.stdout)['confirmation'], '--findings', findings)
        result = subprocess.run([*command, *args], cwd=cwd or self.source, env=self.env,
                                text=True, input=data, capture_output=True, timeout=10)
        self.assertEqual(result.returncode, code, result.stdout + result.stderr)
        return result.stdout if not code else result.stderr

    def status(self, *args, **kwargs):
        return json.loads(self.cli('onboarding-status', *args, direct=True, **kwargs))

    def hook(self, source, *, runtime='CLAUDE', **fields):
        event = dict(hook_event_name='SessionStart', source=source, cwd=str(self.source), session_id='fixture-lead')
        result = subprocess.run([sys.executable, ROOT / 'hooks/session-start.py'], cwd=self.source,
                                env=self.env | {f'{runtime}_PLUGIN_ROOT': str(ROOT)}, timeout=10,
                                text=True, input=json.dumps(event | fields), capture_output=True)
        self.assertEqual((result.returncode, result.stderr), (0, ''))
        return json.loads(result.stdout)['hookSpecificOutput']['additionalContext']

    def fill_records(self):
        writes = {'product.md': PRODUCT,
                  'story-map.md': '# Story Map\n\nCustomers reserve their bread.\n',
                  'map/overview.md': OVERVIEW}
        for path, text in writes.items():
            revision = json.loads(self.cli('records', 'read', 'bakery', path))['revision']
            options = ('--onboarding', 'onboarding') if path != 'product.md' and revision == 'missing' else ()
            self.cli('records', 'write', 'bakery', path, '--revision', revision, *options, data=text)

    def test_session_start_never_offers_onboarding(self):
        self.assertEqual(self.status()['onboarding'], 'start')
        self.assertEqual(self.status()['gaps'], ['Product', 'Story Map', 'Project Map'])
        for runtime in ('CLAUDE', 'CODEX'):
            with self.subTest(runtime=runtime):
                output = self.hook('startup', runtime=runtime, role='lead')
                self.assertIn(f'"runtime": "{runtime.lower()}"', output)
                self.assertNotIn('onboard', output.lower())
                for source in ('clear', 'resume', 'compact'):
                    self.assertNotIn('Onboarding eligibility:', self.hook(source, runtime=runtime, role='lead'))
        self.assertIn('"role": "unknown"', self.hook('startup'))
        for fields in ({}, {'role': 'delegate'}, {'role': 'uncertain'}, {'role': 'lead', 'agent_id': 'worker'},
                       {'role': 'lead', 'session_id': ''}):
            self.assertNotIn('Onboarding eligibility:', self.hook('startup', **fields))
        self.assertFalse(self.store.exists())
        self.assertFalse(list(self.source.iterdir()))

    def test_startup_does_not_query_onboarding_even_with_an_open_task(self):
        self.cli('onboarding-begin', direct=True)
        # Fail if startup queries readiness, including a silent read.
        probe = self.base / 'probe'
        probe.mkdir()
        (probe / 'sitecustomize.py').write_text(
            "import sys\n"
            "def trace(frame, event, arg):\n"
            "    if event == 'call' and frame.f_globals.get('__name__') == 'onboarding':\n"
            "        raise AssertionError('unexpected onboarding query')\n"
            "sys.setprofile(trace)\n")
        self.env['PYTHONPATH'] = str(probe)
        for source in ('startup', 'clear', 'resume', 'compact'):
            for role in ('lead', 'delegate'):
                out = self.hook(source, role=role)
                self.assertNotIn('onboard', out.lower())

    def test_explicit_request_reuses_legacy_opt_out_identity(self):
        self.project.mkdir(parents=True)
        (self.project / 'project.json').write_text(json.dumps({
            'id': '12456df8-f8ad-4dcb-b17a-20167558336c', 'onboarding': 'disabled',
            'onboarding_only': True, 'bindings': [Location.at('folder', self.source).binding()]}))
        self.assertEqual([entry.name for entry in self.project.iterdir()], ['project.json'])
        self.assertNotIn('Onboarding eligibility:', self.hook('startup', role='lead'))
        self.assertEqual(self.status()['onboarding'], 'start')
        metadata = self.project / 'project.json'
        previous = json.loads(metadata.read_text())
        self.cli('onboarding-begin', direct=True)
        self.assertEqual(self.status()['task'], 'onboarding')
        current = json.loads(metadata.read_text())
        self.assertEqual(current['id'], previous['id'])
        self.assertEqual(current['onboarding'], 'disabled')
        other = self.base / 'another' / 'bakery'
        other.mkdir(parents=True)
        self.cli('project', 'register', 'other-bakery', 'Another bakery', '--here', cwd=other)
        self.assertEqual(self.status(cwd=other)['onboarding'], 'start')
        self.assertFalse(list(self.source.iterdir()))
        self.assertFalse(list(other.iterdir()))

    def test_concurrent_begin_creates_one_task_and_open_task_has_priority(self):
        with ThreadPoolExecutor(max_workers=2) as workers:
            results = list(workers.map(lambda _: json.loads(self.cli('onboarding-begin', direct=True)), range(2)))
        self.assertCountEqual([item['onboarding'] for item in results], ['start', 'resume'])
        self.assertEqual({item['task'] for item in results}, {'onboarding'})
        self.assertEqual(len((self.task / 'log.md').read_text().splitlines()), 1)
        self.assertEqual([p.name for p in self.task.parent.iterdir()], ['onboarding'])
        self.assertTrue((self.store / '.git').is_dir())
        self.cli('records', 'lint', str(self.project))
        self.fill_records()
        self.assertEqual(self.status()['onboarding'], 'resume')
        self.cli('task', 'close', 'bakery', 'onboarding', 'cancelled', 'Owner stopped onboarding.')
        self.assertEqual(self.status()['onboarding'], 'complete')
        resumed = json.loads(self.cli('onboarding-begin', direct=True))
        self.assertEqual(resumed['task'], 'onboarding-2')
        self.assertIn('state: cancelled', (self.task / 'task.md').read_text())

    def test_legacy_open_onboarding_is_resumed_without_rewriting_records(self):
        self.cli('project', 'register', 'bakery', 'Existing project')
        self.cli('task', 'create', 'bakery', 'onboarding', 'Existing onboarding')
        product = self.project / 'product.md'
        before = (product.read_bytes(), (self.task / 'task.md').read_bytes())
        self.assertEqual(self.status()['onboarding'], 'resume')
        self.assertEqual(json.loads(self.cli('onboarding-begin', direct=True))['onboarding'], 'resume')
        self.assertEqual((product.read_bytes(), (self.task / 'task.md').read_bytes()), before)
        self.assertIn('independent handoff evidence', self.cli('task', 'close', 'bakery', 'onboarding',
                                                               'done', 'Missing evidence.', code=1))

    def test_done_requires_reviewed_independent_handoffs_and_complete_records(self):
        self.cli('onboarding-begin', direct=True)
        task = self.task / 'task.md'
        log = self.task / 'log.md'
        before = (task.read_bytes(), log.read_bytes())
        close = ('task', 'close', 'bakery', 'onboarding', 'done', 'Reviewed handoff.')
        self.assertIn('independent handoff evidence', self.cli(*close, code=1))
        question = {'reader_session': 'fresh-reader', 'question': 'Which user goal matters?',
                    'evidence': ['product.md#goal'], 'unresolved': ['Pickup windows'], 'result': 'pass'}
        second = question | {'question': 'What remains unverified?', 'evidence': ['map/overview.md#coverage']}
        evidence = {'lead_session': 'fixture-lead', 'scenarios': [question]}
        handoff = ('onboarding-handoff', 'bakery', 'onboarding')
        self.cli(*handoff, direct=True, data=json.dumps(evidence))
        self.assertIn('two distinct passing', self.cli(*handoff, '--check', direct=True, code=1))
        evidence['scenarios'] = [question, second | {'result': 'fail'}]
        self.cli(*handoff, direct=True, data=json.dumps(evidence))
        self.assertIn('two distinct passing', self.cli('close', *close[2:], direct=True, code=1))
        invalid = second | {'reader_session': ' fixture-lead '}
        self.assertIn('independent of the lead', self.cli(*handoff, direct=True, code=1,
                      data=json.dumps(evidence | {'scenarios': [question, invalid]})))
        self.assertIn('distinct questions', self.cli(*handoff, direct=True, code=1,
                      data=json.dumps(evidence | {'scenarios': [question, question]})))
        self.assertIn('two distinct passing', self.cli(*handoff, '--check', direct=True, code=1))
        evidence['scenarios'] = [question, second]
        self.cli(*handoff, direct=True, data=json.dumps(evidence))
        self.assertIn('records are incomplete', self.cli(*close, code=1))
        self.assertEqual((task.read_bytes(), log.read_bytes()), before)
        self.assertFalse((self.project / 'history.md').exists())
        self.fill_records()
        self.assertIn('ready for closure', self.cli(*handoff, '--check', direct=True))
        self.cli(*close)
        self.assertIn('state: done', task.read_text())
        self.assertEqual(len((self.project / 'history.md').read_text().splitlines()), 1)
        self.assertEqual(self.status()['onboarding'], 'complete')
        self.cli(*close, code=1)
        self.assertEqual(len((self.project / 'history.md').read_text().splitlines()), 1)
