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
