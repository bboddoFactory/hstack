"""Where records live. Records are not in the code repository: one rule, used by records.py (and by the Stop hook
and the hub through `records.py where`):
  HSTACK_RECORDS if set, else $XDG_DATA_HOME/hstack/projects if XDG_DATA_HOME is set, else ~/.local/share/hstack/projects.
The records root is its own git repository (the backup is a commit); whoever creates the root makes it one.
Called as commands with a temporary HOME. Run: python3 -m unittest records/test_records_root.py"""
import json, os, subprocess, sys, tempfile, unittest

HERE = os.path.dirname(os.path.abspath(__file__))
CLI = os.path.join(HERE, 'records.py')
HOOK = os.path.join(HERE, '..', 'hooks', 'records-check.py')


def clean_env(home, **extra):
    env = {k: v for k, v in os.environ.items() if k not in ('HSTACK_RECORDS', 'XDG_DATA_HOME')}
    return {**env, 'HOME': home, **extra}


class Root(unittest.TestCase):
    def setUp(self):
        self.home = tempfile.mkdtemp(prefix='home-')

    def cli(self, *args, **extra):
        return subprocess.run([sys.executable, CLI, *args], capture_output=True, text=True, env=clean_env(self.home, **extra))

    def test_default_is_the_standard_app_data_folder(self):
        r = self.cli('where')
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(r.stdout.strip(), os.path.join(self.home, '.local', 'share', 'hstack', 'projects'))

    def test_xdg_data_home_is_followed(self):
        xdg = os.path.join(self.home, 'xdg')
        self.assertEqual(self.cli('where', XDG_DATA_HOME=xdg).stdout.strip(), os.path.join(xdg, 'hstack', 'projects'))

    def test_hstack_records_wins(self):
        mine = os.path.join(self.home, 'my-records')
        r = self.cli('where', HSTACK_RECORDS=mine, XDG_DATA_HOME=os.path.join(self.home, 'xdg'))
        self.assertEqual(r.stdout.strip(), mine)

    def test_a_new_project_lands_in_the_default_root_which_becomes_a_git_repository(self):
        r = self.cli('new-project', 'bakery', 'Customers reserve fresh bread.')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        root = os.path.join(self.home, '.local', 'share', 'hstack', 'projects')
        self.assertTrue(os.path.isfile(os.path.join(root, 'bakery', 'product.md')))
        top = subprocess.run(['git', '-C', root, 'rev-parse', '--show-toplevel'], capture_output=True, text=True)
        self.assertEqual(top.returncode, 0, top.stderr)
        self.assertEqual(os.path.realpath(top.stdout.strip()), os.path.realpath(root))


class HookUsesTheSameRoot(unittest.TestCase):
    def test_stop_hook_checks_records_in_the_default_root(self):
        home = tempfile.mkdtemp(prefix='home-')
        root = os.path.join(home, '.local', 'share', 'hstack', 'projects')
        r = subprocess.run([sys.executable, CLI, 'new-project', 'bakery', 'x'], capture_output=True, text=True, env=clean_env(home))
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        subprocess.run([sys.executable, CLI, 'new-task', 'bakery', 'reserve-cancel', 'Cancel'], capture_output=True, text=True, env=clean_env(home), check=True)
        state = os.path.join(home, 'state')
        os.makedirs(state)
        with open(os.path.join(state, 's1'), 'w') as f:
            f.write('0')  # last check long ago: everything counts as changed
        with open(os.path.join(root, 'bakery', 'tasks', 'reserve-cancel', 'log.md'), 'a') as f:
            f.write('free text\n')
        out = subprocess.run([sys.executable, HOOK], input=json.dumps({'session_id': 's1'}), capture_output=True, text=True,
                             env=clean_env(home, HSTACK_CHECK_STATE=state))
        self.assertEqual(json.loads(out.stdout)['decision'], 'block', out.stdout + out.stderr)


if __name__ == '__main__':
    unittest.main()
