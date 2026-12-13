"""Map integrity and revision checks at the public CLI boundary."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

CLI = Path(__file__).resolve().parents[1] / 'bin/hstack'
OVERVIEW = """# Bakery
## Overview
Reserve bread.
## Structure and Relationships
A clerk checks the stock book.
## Navigation
[Stock](stock.md)
## Coverage
Stock verified, refunds unknown.
"""


class Map(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / 'store'
        self.project = self.root / 'bakery'
        self.action('project', 'register', 'bakery', 'Reserve bread.')
        self.folder = self.project / 'map'
        self.folder.mkdir()
        (self.folder / 'overview.md').write_text(OVERVIEW)
        (self.folder / 'stock.md').write_text('# Stock\n[Order](order.md)\n')
        (self.folder / 'order.md').write_text('# Order\n[Stock](stock.md)\n')

    def action(self, *args, code=0, text=None):
        p = subprocess.run([str(CLI), *args], env=dict(os.environ,HSTACK_RECORDS=str(self.root)),
                           input=text, capture_output=True, text=True)
        self.assertEqual(p.returncode,code,p.stdout+p.stderr)
        return p.stdout

    def test_reachability_and_coverage(self):
        self.action('records','lint',str(self.project))
        for broken in [OVERVIEW.replace('[Stock](stock.md)','No links.'),
                       OVERVIEW.replace('stock.md','missing.md'),
                       OVERVIEW.replace('Stock verified, refunds unknown.',' ')]:
            (self.folder / 'overview.md').write_text(broken)
            self.action('records','lint',str(self.project),code=2)

    def test_stale_draft_and_orphan_are_rejected(self):
        page = 'map/overview.md'
        before = json.loads(self.action('records','read','bakery',page))
        self.assertEqual(before['text'],OVERVIEW)
        def save(body, status=0):
            self.action('records','write','bakery',page,'--revision',before['revision'],text=body,code=status)
        save(OVERVIEW.replace('[Stock](stock.md)','No links.'),1)
        save(OVERVIEW+'\nReturns verified.\n')
        save(OVERVIEW+'\nStale.\n',1)
        self.assertTrue((self.folder/'overview.md').read_text().endswith('Returns verified.\n'))
