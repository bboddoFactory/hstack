import os, tempfile, unittest, subprocess
from pathlib import Path

CLI = Path(__file__).resolve().parents[1] / "bin/hstack"
STORIES = """# Journeys

| Outcome | Choose | Return | Tasks |
|---|---|---|---|
| Reserve | ✓ View bread | ○ Collect order | |
| Refund | | ○ Cancel | |
"""


class Stories(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)/'records'
        self.env = dict(os.environ,HSTACK_RECORDS=str(self.root))
        self.base = self.root / 'shop'
        self.run_command('project','register','shop','Shop for bread.')
        self.story = self.base/'story-map.md'
        self.story.write_text(STORIES)

    def run_command(self,*args):
        return subprocess.run([str(CLI), *args],text=True,capture_output=True,env=self.env,check=True)

    def test_product_and_story_are_distinct(self):
        product = (self.base/'product.md').read_text()
        headers = [line for line in product.splitlines() if line.startswith('## ')]
        self.assertEqual(headers, ['## Purpose','## Users','## Value','## Principles'])
        self.assertNotIn('story-map.md',product)
        self.run_command('records','lint',str(self.base))

    def test_racing_selection_has_one_link_and_task(self):
        runs = [subprocess.Popen([str(CLI),'story','select','shop','Reserve',key,'Reserve bread'],
                                 env=self.env,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
                for key in ('first','second')]
        for p in runs:
            out,err=p.communicate(timeout=10)
            self.assertEqual(p.returncode,0,out+err)
        paths=list((self.base/'tasks').glob('*/task.md'))
        self.assertEqual(len(paths),1)
        text=self.story.read_text()
        self.assertEqual(text.count('tasks/'+paths[0].parent.name+'/task.md'),1)
        self.assertIn('✓ View bread | ○ Collect order',text)
        self.assertIn('| Refund | | ○ Cancel | |',text)
        self.run_command('records','lint',str(self.base))
