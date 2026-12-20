import json, os, subprocess, tempfile, unittest
from pathlib import Path

if __package__:
    from .identity import Location
else:
    from identity import Location

CLI = Path(__file__).resolve().parents[1] / 'bin/hstack'


class Identity(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name).resolve()
        self.records = self.base/'records'
        self.src = self.base/'one'/'demo'
        self.src.mkdir(parents=True)

    def run_at(self,cwd,*args):
        p = subprocess.run([str(CLI), *args], cwd=cwd, text=True,capture_output=True,
                           env=dict(os.environ,HSTACK_RECORDS=str(self.records)))
        self.assertEqual(p.returncode,0,p.stdout+p.stderr)
        return p.stdout.strip()

    def test_registration_reuses_legacy_opt_out_identity(self):
        project = self.records/'demo'
        project.mkdir(parents=True)
        (project/'project.json').write_text(json.dumps({
            'id': '12456df8-f8ad-4dcb-b17a-20167558336c', 'onboarding': 'disabled',
            'onboarding_only': True, 'bindings': [Location.at('folder', self.src).binding()]}))
        self.assertEqual([p.name for p in project.iterdir()],['project.json'])
        def info():
            return json.loads((project/'project.json').read_text())
        saved = info()['id']
        self.assertEqual(info()['onboarding'],'disabled')
        self.run_at(self.src,'records','lint',str(project))
        self.run_at(self.src,'project','register','demo','Demo')
        self.assertEqual(saved,info()['id'])
        self.assertTrue((project/'product.md').is_file())
        self.assertFalse(list(self.src.iterdir()))

    def test_distinct_folders_survive_rename(self):
        other = self.base/'two'/'demo'
        other.mkdir(parents=True)
        for folder,key in [(self.src,'demo'),(other,'demo-two')]:
            self.run_at(folder,'project','register',key,'Demo','--here')
        self.assertEqual(self.run_at(other,'project','resolve'),'demo-two')
        self.src = self.src.rename(self.src.parent/'moved')
        self.assertEqual(self.run_at(self.src,'project','resolve'),'demo')
        self.assertFalse(list(self.src.iterdir()))
        self.assertFalse(list(other.iterdir()))
