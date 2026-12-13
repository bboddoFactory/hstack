import unittest,json,tempfile,os,subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
class Preflight(unittest.TestCase):
    def test_resume(self):
        groups=json.loads((ROOT/'hooks/hooks.json').read_text())['hooks']['SessionStart']
        self.assertTrue(any('resume' in group.get('matcher','') for group in groups))
    def test_offer_has_no_side_effects(self):
        with tempfile.TemporaryDirectory() as d:
            env=dict(HOME=d,HSTACK_RECORDS=d+'/absent',PATH=os.environ['PATH'])
            result=subprocess.run([ROOT/'bin/hstack','onboarding','status','--manual'],env=env,cwd=d,text=True,capture_output=True)
            self.assertEqual(result.returncode,0,result.stderr)
            self.assertIn('onboard',result.stdout.lower())
            self.assertFalse(list(Path(d).iterdir()))

    def test_session_matches_only_current_open_checkout(self):
        with tempfile.TemporaryDirectory() as d:
            cwd = Path(d).resolve()
            env = dict(HOME=d, HSTACK_RECORDS=d+'/records', PATH=os.environ['PATH'],
                       CODEX_PLUGIN_ROOT=str(ROOT))
            project = cwd/'records'/'bakery'
            project.mkdir(parents=True)
            directory = cwd/'bakery'
            directory.mkdir()
            pid = '81a70c13-d47d-4bed-aacd-50f2f65ef349'
            sid = '08caa4aa-4462-4b33-87e4-9f3ac94376aa'
            (project/'project.json').write_text(json.dumps({'id':pid}))
            task = project/'tasks'/'bread'
            task.mkdir(parents=True)
            (task/'task.md').write_text('---\nstate: doing\n---\n# Order bread\n')
            (task/'workspace.json').write_text(json.dumps({
                'lead':dict(provider='codex', session=sid),
                'checkouts':[dict(project=pid,target='local',role='lead',path=str(directory),
                                  checkout='local-checkout', grant='a'*32)]}))
            def read(session):
                event = dict(hook_event_name='SessionStart',source='resume',cwd=str(directory),session_id=session)
                output = subprocess.check_output([os.sys.executable,ROOT/'hooks/session-start.py'],
                    text=True, input=json.dumps(event),env=env,cwd=directory)
                text = json.loads(output)['hookSpecificOutput']['additionalContext']
                self.assertNotIn('a'*32,text)
                return json.loads(text.splitlines()[0].split(': ',1)[1])
            self.assertEqual(read(sid)['task'],'bread')
            self.assertIsNone(read('other')['task'])
            (task/'task.md').write_text('---\nstate: done\n---\n# Order bread\n')
            self.assertIsNone(read(sid)['task'])
