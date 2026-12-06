"""hstack's own folder is not a fixed path. The SessionStart hook prints where the plugin is, the Codex copy
of always/ names the folder it was rendered from, and the texts write <hstack-root> instead of a path.
Run: python3 -m unittest hooks/test_hstack_root.py"""
import importlib.util, json, os, re, subprocess, tempfile, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OLD_PATH = re.compile(r'~/workspace/hstack(?![-\w])')
SCANNED = ['always', 'hooks', 'docs', 'records', 'skills', 'scripts']
# eval/env.py converts frozen older versions of hstack, which still name the old checkout.
SKIPPED = ('/eval/tests/', '/eval/cases/', '/eval/env.py', '/__pycache__/')


def session_start(plugin_root):
    groups = json.loads((ROOT / 'hooks' / 'hooks.json').read_text())['hooks']['SessionStart']
    out = ''
    for group in groups:
        for hook in group['hooks']:
            r = subprocess.run(['sh', '-c', hook['command']], capture_output=True, text=True,
                               env={**os.environ, 'CLAUDE_PLUGIN_ROOT': str(plugin_root)})
            if r.returncode:
                raise AssertionError(r.stderr)
            out += r.stdout
    return out


class HstackRoot(unittest.TestCase):
    def test_session_start_prints_the_plugin_folder_first(self):
        out = session_start(ROOT)
        self.assertEqual(out.splitlines()[0], f'hstack root: {ROOT}')
        self.assertIn('File: always/5-records.md', out)

    def test_session_start_follows_the_plugin_wherever_it_is(self):
        with tempfile.TemporaryDirectory() as d:
            moved = Path(d) / 'elsewhere' / 'hstack-copy'
            moved.mkdir(parents=True)
            subprocess.run(['cp', '-R', str(ROOT / 'always'), str(ROOT / 'hooks'), str(moved)], check=True)
            self.assertEqual(session_start(moved).splitlines()[0], f'hstack root: {moved}')

    def test_texts_name_no_fixed_hstack_folder(self):
        hits = []
        for top in SCANNED:
            for p in (ROOT / top).rglob('*'):
                rel = '/' + p.relative_to(ROOT).as_posix()
                if not p.is_file() or any(s in rel for s in SKIPPED) or p.name == Path(__file__).name:
                    continue
                try:
                    text = p.read_text(encoding='utf-8')
                except (UnicodeDecodeError, OSError):
                    continue
                for n, line in enumerate(text.splitlines(), 1):
                    if OLD_PATH.search(line):
                        hits.append(f'{rel[1:]}:{n}')
        self.assertEqual(hits, [])

    def test_always_says_what_hstack_root_is(self):
        self.assertIn('`<hstack-root>`', (ROOT / 'always' / '5-records.md').read_text())

    def test_codex_copy_names_the_folder_it_was_rendered_from(self):
        spec = importlib.util.spec_from_file_location('sync', ROOT / 'scripts' / 'sync-codex-basics.py')
        sync = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(sync)
        self.assertIn(f'hstack root: {ROOT}', sync.render(ROOT))


if __name__ == '__main__':
    unittest.main()
