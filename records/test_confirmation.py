import unittest,tempfile,os,subprocess
from pathlib import Path
CLI=Path(__file__).resolve().parents[1]/'bin/hstack'
class Consent(unittest.TestCase):
    def test_close_without_consent_is_read_only(self):
        with tempfile.TemporaryDirectory() as d:
            env=dict(HOME=d,HSTACK_RECORDS=d+'/store',PATH=os.environ['PATH'])
            def call(*args):
                return subprocess.run([CLI,*args],cwd=d,env=env,capture_output=True)
            self.assertEqual(call('project','register','demo','Demo').returncode,0)
            self.assertEqual(call('task','create','demo','read','Read').returncode,0)
            def snapshot():
                return {p:p.read_bytes() for p in Path(d).rglob('*') if p.is_file()}
            before=snapshot()
            for outcome in ('cancelled','done'):
                self.assertNotEqual(call('task','close','demo','read',outcome,'test').returncode,0)
                self.assertEqual(before,snapshot())
            path=Path(d)/'store/demo/tasks/read/task.md'
            path.write_text(path.read_text().replace('state: todo','state: done'))
            self.assertNotEqual(call('records','lint',str(path)).returncode,0)
