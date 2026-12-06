"""--basics none: no always-loaded text. Old layout gets an empty basics.md, new layout gets emptied always/ files.
Run from the repo root: python3 -m unittest skills/change-hstack/eval/tests/test_always_none.py"""
import os, sys, tempfile, unittest
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import env


class BlankAlways(unittest.TestCase):
    def test_new_layout_files_emptied_and_hooks_kept(self):
        with tempfile.TemporaryDirectory() as hs:
            os.makedirs(os.path.join(hs, 'always'))
            open(os.path.join(hs, 'always', '1-role.md'), 'w').write('rules')
            env.blank_always_text(hs)
            self.assertEqual(os.path.getsize(os.path.join(hs, 'always', '1-role.md')), 0)
            self.assertFalse(os.path.exists(os.path.join(hs, 'basics.md')))

    def test_old_layout_gets_empty_basics(self):
        with tempfile.TemporaryDirectory() as hs:
            open(os.path.join(hs, 'basics.md'), 'w').write('rules')
            env.blank_always_text(hs)
            self.assertEqual(os.path.getsize(os.path.join(hs, 'basics.md')), 0)


if __name__ == '__main__':
    unittest.main()
