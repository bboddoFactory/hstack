"""Exercise the CLI and records with synthetic Owner replies and no launch process."""

import json

if __package__:
    from . import test_lifecycle_owner as fixture
else:
    import test_lifecycle_owner as fixture


SESSION = '01961ac0-84c2-7ea5-b4ab-18fe21fdbd24'
NEXT_SESSION = '01961ac0-84c2-7ea5-b4ab-18fe21fdbd25'
LIVE = dict(ok=True, fresh=True, space='space-id', tab='tab-id', terminal='t3')


class ManagedResume(fixture.ManagedLifecycle):
    def lead(self):
        return json.loads(self.workspace.read_text())['lead']

    def resume(self, **kwargs):
        return json.loads(self.call('task', 'resume', 'shop', 'bread', **kwargs))

    def set_resume_reply(self, reply):
        dispatch = self.owner.dispatch

        def handle(req):
            result = dispatch(req)
            if req['op'] != 'task_resume':
                return result
            owner = {key: req[key] for key in ('project', 'role', 'task')}
            if self.owner.claims.get(req['checkout']) != (owner, req['grant']):
                return dict(ok=False, message='stale grant')
            return reply()

        self.owner.dispatch = handle

    def test_claude_session_in_current_checkout(self):
        self.env.update(CLAUDE_CODE_SESSION_ID=SESSION, HSTACK_ROLE='lead')
        self.start('--here')
        self.assertEqual(self.lead(), dict(provider='claude', session=SESSION))

    def test_claude_provider_can_be_known_without_an_exact_session(self):
        self.env.update(CLAUDECODE='1')
        self.start('--here')
        self.assertEqual(self.lead(), dict(provider='claude', session=None))

    def test_ambiguous_or_malformed_identity_cannot_claim_a_lead(self):
        self.env.update(CODEX_THREAD_ID=SESSION, CLAUDE_SESSION_ID=NEXT_SESSION)
        self.assertEqual(self.start('--here', returncode=1)['outcome'], 'uncertain')
        del self.env['CLAUDE_SESSION_ID']
        self.env['CODEX_THREAD_ID'] = 'not-a-session-id'
        self.assertEqual(self.start('--here', returncode=1)['outcome'], 'uncertain')
        self.assertFalse(self.owner.claims)
        self.assertFalse(self.workspace.exists())
        self.assertIn('state: todo', (self.task / 'task.md').read_text())

    def test_start_from_another_checkout_does_not_capture_callers_session(self):
        self.env.update(CODEX_THREAD_ID=SESSION, HSTACK_ROLE='lead')
        self.start('--checkout', str(self.cwd), cwd=self.attached)
        self.assertEqual(self.lead(), dict(provider=None, session=None))

    def test_delegate_session_does_not_replace_the_lead_identity(self):
        self.env.update(CODEX_THREAD_ID=SESSION)
        self.start('--here')
        self.env.update(CODEX_THREAD_ID=NEXT_SESSION, HSTACK_ROLE='delegate')
        self.start('--here')
        self.assertEqual(self.lead(), dict(provider='codex', session=SESSION))

    def test_delegate_session_does_not_supply_an_initial_lead_identity(self):
        self.env.update(CODEX_THREAD_ID=SESSION, HSTACK_ROLE='delegate')
        self.start('--here')
        self.assertEqual(self.lead(), dict(provider=None, session=None))

    def test_pending_claim_keeps_the_exact_initiator_on_resume(self):
        self.env.update(CODEX_THREAD_ID=SESSION)
        self.owner.drop_claim = True
        self.assertEqual(self.start('--here', returncode=1)['outcome'], 'uncertain')
        self.env['CODEX_THREAD_ID'] = NEXT_SESSION
        self.set_resume_reply(lambda: LIVE)
        result = self.resume(cwd=self.attached)
        self.assertEqual(self.lead(), dict(provider='codex', session=SESSION))
        self.assertEqual(result['location']['terminal'], LIVE['terminal'])
        calls = [req for req in self.owner.calls if req['op'] == 'claim']
        self.assertEqual(len(calls), 2)
        self.assertEqual(calls[0]['id'], calls[1]['id'])
        self.assertEqual((self.task / 'log.md').read_text().count('started by hstack'), 1)

    def test_retry_after_lost_resume_reply_uses_same_fence_and_reports_location(self):
        self.env.update(CODEX_THREAD_ID=SESSION)
        start = self.start('--here')
        before = self.workspace.read_bytes()
        replies = iter((None, dict(LIVE, existing=True), dict(LIVE, existing=True)))
        self.set_resume_reply(lambda: next(replies))
        self.assertEqual(self.resume(returncode=1)['outcome'], 'uncertain')
        result = self.resume()
        self.assertEqual(result, self.resume())
        self.assertEqual(result['outcome'], 'already_satisfied')
        self.assertEqual(result['target'], self.owner.target)
        self.assertEqual({key: result['location'][key] for key in ('space', 'tab', 'terminal')},
                         {key: LIVE[key] for key in ('space', 'tab', 'terminal')})
        self.assertEqual(self.workspace.read_bytes(), before)
        grant = json.loads(before)['checkouts'][0]['grant']
        self.assertNotIn(grant, json.dumps([start, result]))
        calls = [req for req in self.owner.calls if req['op'] == 'task_resume']
        self.assertEqual(len(calls), 3)
        self.assertEqual({(req['target'], req['checkout'], req['grant']) for req in calls},
                         {(self.owner.target, 'primary', grant)})

    def test_stale_grant_and_unverified_receipts_do_not_report_active(self):
        self.env.update(CODEX_THREAD_ID=SESSION)
        self.start('--here')
        before = self.workspace.read_bytes()
        receipts = iter((dict(LIVE, fresh=False), dict(LIVE, terminal='remote/t3'), LIVE))
        self.set_resume_reply(lambda: next(receipts))
        for _ in range(2):
            result = self.resume(returncode=1)
            self.assertEqual(result['outcome'], 'uncertain')
            self.assertNotIn('terminal', result['location'])
        del self.owner.claims['primary']
        result = self.resume(returncode=1)
        self.assertEqual(result['outcome'], 'uncertain')
        self.assertNotIn('terminal', result['location'])
        self.assertEqual(self.workspace.read_bytes(), before)

    def test_resume_reports_a_new_launch_once(self):
        self.env.update(CODEX_THREAD_ID=SESSION)
        self.start('--here')
        replies = iter((LIVE, dict(LIVE, existing=True)))
        self.set_resume_reply(lambda: next(replies))
        self.assertEqual(self.resume()['outcome'], 'completed')
        self.assertEqual(self.resume()['outcome'], 'already_satisfied')

    def test_changed_checkout_path_refuses_before_resume(self):
        self.start('--here')
        self.owner.row(self.attached, 'primary')
        result = self.resume(returncode=1)
        self.assertEqual(result['outcome'], 'uncertain')
        self.assertNotIn('task_resume', {req['op'] for req in self.owner.calls})
