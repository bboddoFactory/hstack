"""Close contracts, exercised with an isolated records store and a synthetic Owner."""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / 'records'))
import closure


FINDINGS = json.dumps({
    'product': {'reason': 'The checkout check did not change product direction.'},
    'story-map': {'reason': 'The existing journey has no changed outcomes.'},
    'project-map': {'reason': 'No new structures landed in the project.'},
    'interaction': {'reason': 'No user-facing flow changed.'},
    'conventions': {'reason': 'The verification exposed no recurring workflow change.'},
})


class CloseTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.temp = Path(temp.name).resolve()
        self.root = self.temp / 'store'
        self.project = self.root / 'demo'
        self.work = self.project / 'tasks' / 'sample'
        self.task = self.work / 'task.md'
        self.journal = self.work / 'close.json'
        self.history = self.project / 'history.md'
        self.log = self.work / 'log.md'
        self.cli('project', 'register', 'demo', 'Demo.')
        self.cli('task', 'create', 'demo', 'sample', 'Sample.')
        self.base = ('task', 'close', 'demo', 'sample')
        self.args = ('done', 'Checked both paths.')

    def cli(self, *args, code=0):
        result = subprocess.run([REPO / 'bin/hstack', *args], cwd=self.temp, timeout=10,
                                env=dict(HOME=str(self.temp), HSTACK_RECORDS=str(self.root),
                                         PATH=os.environ['PATH'], PYTHONDONTWRITEBYTECODE='1'),
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, code, result.stdout + result.stderr)
        return result

    def preview(self, *args, findings=FINDINGS, code=0):
        result = self.cli(*self.base, *(args or self.args), '--preview', '--findings', findings, code=code)
        return json.loads(result.stdout)['confirmation'] if code == 0 else result.stderr

    def confirmed(self, token, *args, findings=FINDINGS, code=0):
        return self.cli(*self.base, *(args or self.args), '--confirm', token, '--findings', findings, code=code)

    def snapshot(self):
        return {path: path.read_bytes() for path in self.root.rglob('*') if path.is_file()}

    def test_preview_is_read_only_and_changed_evidence_requires_new_agreement(self):
        before = self.snapshot()
        token = self.preview()
        self.assertEqual(before, self.snapshot())
        self.assertNotEqual(self.preview('cancelled', self.args[1]), token)
        with (self.project / 'product.md').open('a') as product:
            product.write('\nAdditional evidence.\n')
        before = self.snapshot()
        result = self.confirmed(token, code=1)
        self.assertIn('evidence changed', result.stderr)
        self.assertEqual(before, self.snapshot())
        self.confirmed(self.preview())

    def test_findings_have_separate_scope_and_updates_must_exist(self):
        findings = json.loads(FINDINGS)
        del findings['story-map']
        self.assertIn('findings must cover', self.preview(findings=json.dumps(findings), code=1))
        findings['story-map'] = {'updated': 'product.md'}
        self.assertIn('story-map needs', self.preview(findings=json.dumps(findings), code=1))
        findings['story-map'] = {'updated': 'story-map.md'}
        self.assertIn('does not exist', self.preview(findings=json.dumps(findings), code=1))
        (self.project / 'story-map.md').write_text('# Story Map\n')
        self.confirmed(self.preview(findings=json.dumps(findings)), findings=json.dumps(findings))

    def test_write_preserves_body_and_retry_repairs_both_entries_once(self):
        body = '\nstate: todo\n\nstate: cancelled\n'
        self.task.write_bytes(self.task.read_bytes().replace(b'\n', b'\r\n') + body.encode())
        token = self.preview()
        self.confirmed(token)
        committed = self.task.read_bytes()
        self.assertIn(b'\r\nstate: done\r\n', committed)
        self.assertTrue(committed.endswith(body.encode()))
        op = json.loads(self.journal.read_text())['operation']
        self.history.unlink()
        created = self.log.read_text().splitlines()[0]
        self.log.write_text(created + '\n')
        self.confirmed(token)
        self.assertEqual(self.task.read_bytes(), committed)
        before = self.snapshot()
        self.confirmed(token)
        self.assertEqual(before, self.snapshot())
        self.assertEqual(self.history.read_text().count(op), 1)
        self.assertEqual(self.log.read_text().count(op), 1)
        self.cli('records', 'lint', str(self.project))
        self.confirmed(token, 'cancelled', self.args[1], code=1)

    def test_legacy_records_and_direct_edits(self):
        legacy = self.work.parent / 'legacy'
        legacy.mkdir()
        old = legacy / 'task.md'
        old.write_text('---\nstate: cancelled\n---\n\n# Old task\n')
        self.cli('records', 'lint', str(self.project))
        token = self.preview()
        self.confirmed(token)
        self.journal.unlink()
        self.cli('records', 'lint', str(self.task), code=2)
        self.cli('records', 'lint', str(self.project), code=2)

    def test_prepared_file_cannot_close_task_even_after_direct_state_edit(self):
        token = self.preview()
        opts = ('--confirm', token, '--findings', FINDINGS)
        with patch.object(closure.TaskHeader, 'commit', side_effect=OSError('synthetic interrupted write')):
            with self.assertRaises(OSError):
                closure.close(self.root, 'demo', 'sample', *self.args, opts, lambda: '2026-12-10 11:12')
        self.assertTrue(self.journal.exists())
        self.assertFalse(self.history.exists())
        self.assertIn('state: todo', self.task.read_text())
        self.cli('records', 'lint', str(self.project))
        header = self.task.read_text()
        self.task.write_text(header.replace('state: todo', 'state: done'))
        self.cli('records', 'lint', str(self.journal), code=2)
        self.task.write_text(header)
        self.confirmed(token)

    def test_concurrent_opposing_outcomes_commit_one(self):
        commands = []
        for outcome in ('cancelled', 'done'):
            args = (outcome, self.args[1])
            token = self.preview(*args)
            commands.append([REPO / 'bin/hstack', *self.base, *args, '--confirm', token, '--findings', FINDINGS])
        env = dict(HOME=str(self.temp), HSTACK_RECORDS=str(self.root), PATH=os.environ['PATH'])
        with subprocess.Popen(commands[0], cwd=self.temp, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE) as first:
            second = subprocess.run(commands[1], cwd=self.temp, env=env, capture_output=True, timeout=10)
            first.communicate(timeout=10)
        self.assertEqual(sorted((first.returncode, second.returncode)), [0, 1])
        self.assertEqual(len(self.history.read_text().splitlines()), 1)
        self.assertEqual(len(self.log.read_text().splitlines()), 2)


class ManagedCloseTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.project = self.root / 'demo'
        self.work = self.project / 'tasks/sample'
        self.work.mkdir(parents=True)
        self.task = self.work / 'task.md'
        self.task.write_text('---\nstate: doing\nclose-review: required\n---\n\n# Managed task\n')
        self.project_id = '12456df8-f8ad-4dcb-b17a-20167558336c'
        (self.project / 'project.json').write_text(json.dumps({'id': self.project_id}))
        self.bindings = [dict(project=self.project_id, target='local', checkout=role, role=role,
                              grant=digit * 32, path=str(self.root / role))
                         for role, digit in [('lead', '1'), ('attached', '2')]]
        self.workspace = self.work / 'workspace.json'
        self.workspace.write_text(json.dumps(dict(lead={'provider': None, 'session': None}, checkouts=self.bindings)))
        self.calls = []
        self.stop_reply = {binding['grant']: True for binding in self.bindings}
        self.fail_release = set()
        fake = SimpleNamespace(
            LifecycleError=ServiceError, uncertain=ServiceError, Owner=lambda: SimpleNamespace(target='local'),
            parse_workspace=json.loads, request_grant=self.request, verify_grant=self.verify,
            release_claims=self.release_claims, load_workspace=lambda *_: json.loads(self.workspace.read_text()),
            reconcile=self.reconcile,
        )
        override = patch.object(closure, 'lifecycle_module', return_value=fake)
        override.start()
        self.addCleanup(override.stop)

    def request(self, owner, operation, binding, task):
        self.assertEqual(operation, 'stopWorkers')
        self.assertEqual(owner.target, binding['target'])
        self.assertEqual(task, 'sample')
        self.assertIn(binding, self.bindings)
        self.assertIn('state: doing', self.task.read_text())
        self.calls.append(('stop', binding['grant']))
        configured = self.stop_reply[binding['grant']]
        if configured is None:
            raise ServiceError('service reply lost')
        return dict(ok=True, state='stopped', fenced=True, grant=binding['grant'],
                    outstanding=[] if configured else ['task work'])

    def verify(self, owner, binding, task):
        self.assertEqual(owner.target, binding['target'])
        self.assertEqual(task, 'sample')
        self.assertIn(binding, self.bindings)
        self.calls.append(('verify', binding['grant']))

    def release_claims(self, workspace, task):
        self.assertEqual(task, 'sample')
        self.assertIn('state: cancelled', self.task.read_text())
        self.assertTrue((self.project / 'history.md').exists())
        self.assertTrue((self.work / 'log.md').exists())
        [binding] = workspace['checkouts']
        self.assertIn(binding, self.bindings)
        self.calls.append(('release', binding['grant']))
        if binding['grant'] in self.fail_release:
            raise ServiceError('service reply lost')

    def reconcile(self, folder, workspace, owner, task):
        self.assertEqual(task, 'sample')
        self.assertEqual(owner.target, 'local')
        self.assertTrue((self.work / 'close.json').is_file())
        self.calls.append(('reconcile', workspace['pending']['request']))
        self.workspace.write_text(json.dumps(dict(lead=workspace['lead'], checkouts=self.bindings)))

    def run_close(self, *options):
        return closure.close(self.root, 'demo', 'sample', 'cancelled', 'Stopped.',
                             (*options, '--findings', FINDINGS), lambda: '2026-12-10 11:12')

    def test_cancellation_retries_unknown_workers_and_only_pending_releases(self):
        token = self.run_close('--preview')['confirmation']
        self.assertEqual(self.calls, [])
        attached = self.bindings[1]['grant']
        lead = self.bindings[0]['grant']
        self.stop_reply[attached] = None
        with self.assertRaisesRegex(closure.CloseError, 'task is open'):
            self.run_close('--confirm', token)
        self.assertIn('state: doing', self.task.read_text())
        self.assertFalse((self.project / 'history.md').exists())
        self.assertFalse(any(op == 'release' for op, _ in self.calls))
        with closure.maps.directory(self.work) as folder:
            with self.assertRaisesRegex(closure.CloseError, 'resume that close'):
                closure.refuse_admission(folder)
        self.stop_reply[attached] = False
        with self.assertRaisesRegex(closure.CloseError, 'outstanding work'):
            self.run_close('--confirm', token)
        self.stop_reply[attached] = True
        self.fail_release.add(attached)
        with self.assertRaisesRegex(closure.CloseError, 'release is pending'):
            self.run_close('--confirm', token)
        journal = json.loads((self.work / 'close.json').read_text())
        self.assertEqual(journal['released'], [lead])
        self.fail_release.clear()
        self.calls.clear()
        self.run_close('--confirm', token)
        self.assertEqual(self.calls, [('release', attached)])
        self.calls.clear()
        self.run_close('--confirm', token)
        self.assertEqual(self.calls, [])

    def test_pending_checkout_is_reconciled_before_new_agreement_and_shutdown(self):
        lead, attached = self.bindings
        pending = {key: value for key, value in attached.items() if key != 'grant'} | {'request': '3' * 32}
        self.workspace.write_text(json.dumps(dict(lead={'provider': None, 'session': None},
                                                  checkouts=[lead], pending=pending)))
        preview = self.run_close('--preview')
        self.assertTrue(preview['checkouts'][1]['pending'])
        self.assertEqual(self.calls, [])
        with self.assertRaisesRegex(closure.CloseError, 'fresh agreement'):
            self.run_close('--confirm', preview['confirmation'])
        self.assertEqual(self.calls, [('reconcile', pending['request'])])
        self.assertIn('state: doing', self.task.read_text())
        with self.assertRaisesRegex(closure.CloseError, 'evidence changed'):
            self.run_close('--confirm', preview['confirmation'])
        self.run_close('--confirm', self.run_close('--preview')['confirmation'])
        self.assertIn('state: cancelled', self.task.read_text())


class ServiceError(Exception):
    pass
