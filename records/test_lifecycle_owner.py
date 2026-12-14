"""CLI checks against an isolated Unix socket with Owner-shaped receipts."""

import json
import os
import socketserver
import subprocess
import sys
import tempfile
import threading
import unittest
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
CLI = REPO / 'bin/hstack'


class OwnerFixture:
    def __init__(self, base, folder):
        self.root = base / 'o'
        self.root.mkdir(mode=0o700)
        self.target = 'isolated-core'
        self.generation = uuid.uuid4().hex
        self.rows = {}
        self.calls = []
        self.claims = {}
        self.receipts = {}
        self.releases = {}
        self.drop_claim = False
        self.folder = str(folder)
        (self.root / 'settings.json').write_text(json.dumps(dict(target=self.target, folder=self.folder)))
        (self.root / 'generation').write_text(self.generation)
        fixture = self

        class Handler(socketserver.StreamRequestHandler):
            def handle(self):
                self.connection.settimeout(3)
                result = fixture.dispatch(json.loads(self.rfile.readline()))
                if result is not None:
                    self.wfile.write(json.dumps(result).encode())

        self.server = socketserver.UnixStreamServer(str(self.root / 'ipc'), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, kwargs={'poll_interval': 0.01})
        self.thread.start()

    def stop(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(2)

    def row(self, directory, checkout):
        self.rows[checkout] = dict(id=checkout, label=directory.name, path=str(directory), warning=False)

    def dispatch(self, req):
        self.calls.append(req)
        expected = self.target, self.folder, self.generation, 1
        if tuple(req[key] for key in ('target', 'folder', 'generation', 'version')) != expected:
            return dict(ok=False)
        op, request = req['op'], req['id']
        if op == 'tree':
            return dict(ok=True, projects=[dict(label='Fixture', rows=list(self.rows.values()))])
        checkout = req['checkout']
        owner = {key: req[key] for key in ('project', 'task', 'role')}
        claim = self.claims.get(checkout)
        if op == 'occupancy':
            if checkout not in self.rows:
                return dict(ok=False, state='unknown')
            if 'grant' in req and claim != (owner, req['grant']):
                return dict(ok=False, state='stale')
            if not claim:
                return dict(ok=True, state='free')
            ours, grant = claim
            reply = dict(ok=True, state='occupied', owner=ours)
            if ours == owner:
                reply['grant'] = grant
            return reply
        if op == 'claim':
            if request in self.receipts:
                return self.receipts[request]
            if claim or any(row == owner for row, _ in self.claims.values() if row['role'] == 'lead'):
                self.receipts[request] = dict(ok=False, state='conflict')
            else:
                grant = uuid.uuid4().hex
                self.claims[checkout] = (owner, grant)
                self.receipts[request] = dict(ok=True, state='occupied', grant=grant)
            if self.drop_claim:
                self.drop_claim = False
                return None
            return self.receipts[request]
        if op == 'release':
            if request not in self.releases:
                if claim != (owner, req['grant']):
                    return dict(ok=False, state='stale')
                del self.claims[checkout]
                self.releases[request] = dict(ok=True, state='released', grant=req['grant'])
            return self.releases[request]
        return dict(ok=False)


class ManagedLifecycle(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(dir='/tmp')
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name).resolve()
        self.cwd = self.base / 'shop'
        self.attached = self.base / 'inventory'
        self.store = self.base / 'records'
        self.task = self.store / 'shop/tasks/bread'
        self.workspace = self.task / 'workspace.json'
        self.env = dict(PATH=os.environ['PATH'], HOME=str(self.base), HSTACK_RECORDS=str(self.store),
                        PYTHONDONTWRITEBYTECODE='1', GIT_CONFIG_NOSYSTEM='1',
                        GIT_CONFIG_GLOBAL=os.devnull, GIT_AUTHOR_NAME='Fixture',
                        GIT_AUTHOR_EMAIL='fixture@example.invalid', GIT_COMMITTER_NAME='Fixture',
                        GIT_COMMITTER_EMAIL='fixture@example.invalid')
        for source in (self.cwd, self.attached):
            source.mkdir()
            self.git(source, 'init', '-q')
            self.git(source, 'commit', '--allow-empty', '-qm', 'synthetic initial commit')
        self.call('project', 'register', 'shop', 'A shop.', '--here')
        self.call('task', 'create', 'shop', 'bread', 'Reserve bread')
        self.owner = OwnerFixture(self.base, self.cwd)
        self.addCleanup(self.owner.stop)
        self.owner.row(self.cwd, 'primary')
        self.owner.row(self.attached, 'stock')
        self.env['HSTACK_OWNER'] = str(self.owner.root)

    def git(self, cwd, *args):
        return subprocess.run(['git', '-c', 'core.hooksPath=/dev/null', *args],
                              cwd=cwd, env=self.env, capture_output=True, text=True, check=True, timeout=10)

    def call(self, *args, returncode=0, cwd=None):
        proc = subprocess.run([str(CLI), *args], cwd=cwd or self.cwd, env=self.env,
                              capture_output=True, text=True, timeout=12)
        self.assertEqual(proc.returncode, returncode, proc.stdout + proc.stderr)
        return proc.stdout

    def start(self, *options, **kwargs):
        return json.loads(self.call('task', 'start', 'shop', 'bread', *options, **kwargs))

    def test_owner_socket_access_denied_does_not_claim(self):
        # Simulate a sandbox that can read the endpoint but cannot connect.
        (self.cwd / 'sitecustomize.py').write_text(
            'import socket\ndef deny(*args): raise PermissionError()\n'
            'socket.socket.connect = deny\n')
        self.env['PYTHONPATH'] = str(self.cwd)
        result = self.start('--here', returncode=1)
        self.assertIn('permission', result['message'])
        self.assertFalse(self.workspace.exists())
        self.assertFalse(self.owner.calls)

    def test_primary_planning_can_explicitly_bind_before_managed_handoff(self):
        self.env['HERDR_ENV'] = '1'
        unbound = self.start()
        self.assertIn('managed', unbound['message'])
        self.assertFalse(self.workspace.exists())
        self.assertFalse(self.owner.calls)
        bound = self.start('--here')
        self.assertEqual(bound['checkout']['checkout'], 'primary')
        self.assertEqual(self.start('--here')['outcome'], 'already_satisfied')
        self.assertEqual(list(self.owner.claims), ['primary'])
        self.assertEqual((self.task / 'log.md').read_text().count('started by hstack'), 1)

    def test_linked_start_claims_only_that_checkout_and_records_one_start(self):
        linked = self.base / 'feature'
        self.git(self.cwd, 'worktree', 'add', '-qb', 'feature', str(linked))
        self.owner.row(linked, 'linked')
        self.assertEqual(self.start()['outcome'], 'completed')
        self.assertFalse(self.workspace.exists())
        self.assertFalse(self.owner.calls)
        with ThreadPoolExecutor(max_workers=2) as pool:
            outcomes = list(pool.map(lambda _: self.start(cwd=linked)['outcome'], range(2)))
        self.assertCountEqual(outcomes, ['completed', 'already_satisfied'])
        self.assertEqual(list(self.owner.claims), ['linked'])
        rows = json.loads(self.workspace.read_text())['checkouts']
        self.assertEqual([(row['role'], row['path']) for row in rows], [('lead', str(linked))])
        self.assertEqual((self.task / 'log.md').read_text().count('started by hstack'), 1)

    def test_unrelated_linked_checkout_needs_explicit_selection(self):
        linked = self.base / 'stock-feature'
        self.git(self.attached, 'worktree', 'add', '-qb', 'feature', str(linked))
        self.owner.row(linked, 'stock-linked')
        self.assertEqual(self.start(cwd=linked, returncode=1)['outcome'], 'needs_choice')
        self.assertFalse(self.workspace.exists())
        self.assertFalse(self.owner.calls)

    def test_lost_claim_reply_and_lost_attach_reply_are_replayed(self):
        self.owner.drop_claim = True
        self.assertEqual(self.start('--here', returncode=1)['outcome'], 'uncertain')
        data = json.loads(self.workspace.read_text())
        request = data['pending']['request']
        self.assertEqual(data['checkouts'], [])
        self.assertIn('state: todo', (self.task / 'task.md').read_text())
        self.assertNotIn('started by hstack', (self.task / 'log.md').read_text())
        self.assertEqual(self.start()['outcome'], 'completed')
        self.assertEqual([call['id'] for call in self.owner.calls if call['op'] == 'claim'], [request, request])
        self.owner.drop_claim = True
        args = ('task', 'attach', 'shop', 'bread', str(self.attached))
        self.assertEqual(json.loads(self.call(*args, returncode=1))['outcome'], 'uncertain')
        self.assertEqual(json.loads(self.call(*args))['outcome'], 'completed')
        self.assertEqual(json.loads(self.call(*args))['outcome'], 'already_satisfied')
        data = json.loads(self.workspace.read_text())
        self.assertEqual([row['role'] for row in data['checkouts']], ['lead', 'attached'])
        self.assertEqual(len({row['project'] for row in data['checkouts']}), 1)
        self.assertEqual(len(self.owner.receipts), 2)
        self.assertNotIn('pending', data)
        self.call('records', 'lint', str(self.workspace))
        self.call('records', 'lint', str(self.task.parent.parent))

    def test_foreign_conflict_and_target_replacement_leave_records_unchanged(self):
        self.start('--here')
        self.call('task', 'create', 'shop', 'roll', 'Reserve rolls')
        output = self.call('task', 'start', 'shop', 'roll', '--here', returncode=1)
        self.assertEqual(json.loads(output)['outcome'], 'blocked')
        self.assertFalse((self.task.parent / 'roll/workspace.json').exists())
        before = self.workspace.read_bytes()
        self.env['HSTACK_OWNER'] = str(self.base / 'missing')
        self.assertEqual(self.start(returncode=1)['outcome'], 'uncertain')
        self.assertEqual(self.workspace.read_bytes(), before)

    def test_resume_returns_current_labels_and_preserves_exact_session(self):
        self.start('--here')
        data = json.loads(self.workspace.read_text())
        data['lead'] = {'provider': 'codex', 'session': 'synthetic-exact-session'}
        self.workspace.write_text(json.dumps(data))
        self.owner.rows['primary']['label'] = 'Renamed worktree'
        result = json.loads(self.call('task', 'resume', 'shop', 'bread', returncode=1))
        self.assertEqual(result['outcome'], 'uncertain')
        self.assertEqual(result['lead'], data['lead'])
        self.assertEqual(result['location']['worktree'], 'Renamed worktree')
        resume = self.owner.calls[-1]
        self.assertEqual((resume['op'], resume['checkout'], resume['grant']),
                         ('task_resume', 'primary', data['checkouts'][0]['grant']))

    def test_malformed_workspace_blocks_before_contacting_owner(self):
        self.start('--here')
        data = json.loads(self.workspace.read_text())
        data['checkouts'].append(data['checkouts'][0])
        self.workspace.write_text(json.dumps(data))
        requests = len(self.owner.calls)
        self.assertEqual(self.start(returncode=1)['outcome'], 'blocked')
        self.assertIn('invalid workspace.json', self.call('records', 'lint', str(self.workspace), returncode=2))
        self.assertEqual(len(self.owner.calls), requests)

    def test_close_helpers_retry_only_the_recorded_grant(self):
        self.start('--here')
        self.call('task', 'close', 'shop', 'bread', 'done', 'Completed.', returncode=1)
        self.assertIn('state: doing', (self.task / 'task.md').read_text())
        script = """
import os
import sys
sys.path.insert(0, sys.argv[1])
import lifecycle
import maps
store = os.environ['HSTACK_RECORDS']
with lifecycle.task_records(store, 'shop', 'bread') as folder:
    workspace = lifecycle.load_workspace(folder, lifecycle.project_id(store, 'shop'))
    if sys.argv[2] == 'close':
        lifecycle.verify_claims(workspace, 'bread')
        text, mode, state = lifecycle.read_task(folder)
        closed = text[:state.start(1)] + 'done' + text[state.end(1):]
        maps.atomic_write(folder, 'task.md', closed.encode(), mode)
    lifecycle.release_claims(workspace, 'bread')
"""

        def release(mode):
            proc = subprocess.run([sys.executable, '-c', script, str(REPO / 'records'), mode],
                                  cwd=self.cwd, env=self.env, capture_output=True, text=True, timeout=12)
            self.assertEqual(proc.returncode, 0, proc.stdout + proc.stderr)

        release('close')
        self.assertFalse(self.owner.claims)
        self.call('task', 'create', 'shop', 'roll', 'Reserve rolls')
        self.call('task', 'start', 'shop', 'roll', '--here')
        current = self.owner.claims['primary']
        release('retry')
        releases = [call for call in self.owner.calls if call['op'] == 'release']
        self.assertEqual(len(releases), 2)
        self.assertEqual(releases[0], releases[1])
        self.assertEqual(self.owner.claims['primary'], current)
        self.assertEqual(current[0]['task'], 'roll')


if __name__ == '__main__':
    unittest.main()
