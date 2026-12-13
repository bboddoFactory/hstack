import os,subprocess,tempfile,unittest
from pathlib import Path
CLI=Path(__file__).resolve().parents[1]/'bin/hstack'
class AgentEntry(unittest.TestCase):
    def test_agent_help(self):
        with tempfile.TemporaryDirectory() as d:
            p=subprocess.run([CLI,'agent','run','--help'],env=dict(HOME=d,PATH=os.environ['PATH']),cwd=d,text=True,capture_output=True)
            self.assertEqual(p.returncode,0,p.stderr)
            for arg in ('--family','--effort','--assignment','--request'):
                self.assertIn(arg,p.stdout)
            self.assertNotIn('--provider',p.stdout)
            self.assertFalse(list(Path(d).iterdir()))
