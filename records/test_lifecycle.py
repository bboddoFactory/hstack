import os,tempfile,subprocess,unittest,json
from pathlib import Path
CLI=Path(__file__).resolve().parents[1]/'bin/hstack'


class TaskStart(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base=Path(temp.name).resolve()
        self.cwd=self.base/'shop'
        self.cwd.mkdir()
        self.env={k:v for k,v in os.environ.items() if not k.startswith(('HERDR','HC_','HSTACK_','CODEX_','CLAUDE_'))}
        self.env.update(HOME=str(self.base),HSTACK_RECORDS=str(self.base/'records'))
        self.task=self.base/'records/shop/tasks/bread'
        self.call('project','register','shop','A shop.','--here')
        self.call('task','create','shop','bread','Reserve bread')

    def call(self,*args):
        p=subprocess.run([str(CLI),*args],env=self.env,cwd=self.cwd,capture_output=True,text=True)
        self.assertEqual(p.returncode,0,p.stdout+p.stderr)
        return p.stdout

    def test_unbound_planning_is_repeatable(self):
        self.assertIn('state: todo',(self.task/'task.md').read_text())
        self.assertFalse((self.task/'workspace.json').exists())
        self.call('task','start','shop','bread')
        self.assertIn('state: doing',(self.task/'task.md').read_text())
        log=(self.task/'log.md').read_text()
        self.call('task','start','shop','bread')
        self.assertEqual(log,(self.task/'log.md').read_text())
        self.assertFalse((self.task/'workspace.json').exists())
        self.assertFalse(list(self.cwd.iterdir()))

    def test_stale_managed_target_cannot_grant_access(self):
        self.env['HSTACK_OWNER']=str(self.base/'missing')
        p=subprocess.run([str(CLI),'task','start','shop','bread','--here'],cwd=self.cwd,
                         env=self.env,text=True,capture_output=True)
        self.assertNotEqual(p.returncode,0)
        self.assertNotIn('Traceback',p.stderr)
        self.assertNotIn('unknown action',p.stderr)
        self.assertFalse((self.task/'workspace.json').exists())
        self.assertIn('state: todo',(self.task/'task.md').read_text())
