"""check.py lists the real names of this computer found in an issue draft, so a draft for the
public repository leaves with pseudonyms only.
Run: python3 -m unittest skills/report-issue/scripts/test_check.py"""
import json, os, subprocess, sys, tempfile, unittest

HERE = os.path.dirname(os.path.abspath(__file__))
CHECK = os.path.join(HERE, 'check.py')


class Check(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='issue-check-')
        records = os.path.join(self.tmp, 'records')
        for project, work in [('bakery', 'reserve-cancel'), ('hstack', 'release-x')]:
            os.makedirs(os.path.join(records, project, 'tasks', work))
        self.home = os.path.join(self.tmp, 'jane')
        os.makedirs(self.home)
        aliases = os.path.join(self.tmp, 'aliases.json')
        json.dump({'aliases': {'bakery': 'project-a'}, 'private': ['croissant']}, open(aliases, 'w'))
        gitconfig = os.path.join(self.tmp, 'gitconfig')
        open(gitconfig, 'w').write('[user]\n\tname = Jane Doe\n\temail = jane@example.com\n')
        self.env = {**os.environ, 'HSTACK_RECORDS': records, 'HOME': self.home,
                    'HSTACK_ISSUE_ALIASES': aliases, 'GIT_CONFIG_GLOBAL': gitconfig,
                    'HSTACK_HUB_HOSTS': 'jane-mac.tail1234.ts.net'}

    def check(self, text):
        draft = os.path.join(self.tmp, 'draft.md')
        with open(draft, 'w', encoding='utf-8') as f:
            f.write(text)
        return subprocess.run([sys.executable, CHECK, draft], capture_output=True, text=True, env=self.env)

    def assertLeaks(self, text, name):
        r = self.check(text)
        self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
        self.assertIn(name, r.stdout)

    def test_a_pseudonymized_draft_passes(self):
        r = self.check('Title: Stop hook blocks a good record\n\nIn project-a, `<records>/project-a/tasks/item-1/log.md` '
                       'was blocked by hooks/records-check.py in hstack 0.20.0.\n')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(r.stdout.strip(), '')

    def test_project_and_work_item_names_are_caught(self):
        self.assertLeaks('A session in bakery failed.', 'bakery')
        self.assertLeaks('see tasks/reserve-cancel/log.md', 'reserve-cancel')

    def test_work_items_of_the_hstack_project_are_private_too(self):
        self.assertLeaks('found while working on release-x', 'release-x')

    def test_home_path_user_and_git_identity_are_caught(self):
        self.assertLeaks(f'{self.home}/notes', self.home)
        self.assertLeaks('reported by jane', 'jane')
        self.assertLeaks('contact jane@example.com', 'jane@example.com')
        self.assertLeaks('Jane Doe saw it', 'Jane Doe')

    def test_hub_host_and_private_words_are_caught(self):
        self.assertLeaks('open https://jane-mac.tail1234.ts.net:5180/', 'jane-mac.tail1234.ts.net')
        self.assertLeaks('the hub on jane-mac', 'jane-mac')
        self.assertLeaks('the croissant page broke', 'croissant')

    def test_a_name_inside_a_longer_word_is_not_a_leak(self):
        r = self.check('the bakeryish layout of project-a\n')
        self.assertEqual(r.returncode, 0, r.stdout)

    def test_without_an_alias_map_it_still_checks(self):
        os.remove(self.env['HSTACK_ISSUE_ALIASES'])
        self.assertLeaks('A session in bakery failed.', 'bakery')


if __name__ == '__main__':
    unittest.main()
