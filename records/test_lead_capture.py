import json
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parent))
import test_lifecycle_owner as fixture
class Capture(fixture.ManagedLifecycle):
    def test_same_checkout_preserves_original_lead(self):
        sid='01961ac0-84c2-7ea5-b4ab-18fe21fdbd24'
        self.env.update(CODEX_THREAD_ID=sid,HSTACK_ROLE='lead')
        self.start('--here')
        self.assertEqual(json.loads(self.workspace.read_text())['lead'],dict(provider='codex',session=sid))
        self.env['CODEX_THREAD_ID']='01961ac0-84c2-7ea5-b4ab-18fe21fdbd25'
        self.start('--here')
        self.assertEqual(json.loads(self.workspace.read_text())['lead']['session'],sid)
