"""격리 환경(eval/env.py)의 행동 테스트.

사용자와 정한 기반 레이어 시나리오를 entry point(명령)로 확인한다.
실제 Claude를 부르는 테스트는 로그인된 평가용 설정 폴더(~/.cache/hstack-eval/claude-config)와
Haiku를 쓴다. 실행: 저장소 루트에서 python3 -m unittest skills/change-hstack/eval/tests/test_env.py
"""
import glob
import json
import os
import shutil
import subprocess
import tempfile
import unittest
import uuid

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))))
ENV_PY = os.path.join(REPO, 'skills', 'change-hstack', 'eval', 'env.py')
REAL_BASE = os.path.join(os.environ.get('XDG_CACHE_HOME') or os.path.expanduser('~/.cache'), 'hstack', 'eval')  # envs are cache
HAIKU = ['--model', 'haiku']


def env_py(*args, base=None, keys=None, timeout=300):
    env = dict(os.environ)
    if keys:
        env['HSTACK_EVAL_KEYS'] = keys
    if base:
        env['HSTACK_EVAL_STATE'] = env['HSTACK_EVAL_CACHE'] = base
    return subprocess.run(['python3', ENV_PY, *args], capture_output=True, text=True, env=env, timeout=timeout)


def env_dir(name, base=REAL_BASE):
    return os.path.join(base, 'envs', name)


def stream(name, prompt, *extra):
    """환경 안에서 claude -p 한 턴을 돌리고 stream-json 줄 목록을 돌려준다."""
    r = env_py('claude', name, '--', '-p', prompt, *HAIKU, '--output-format', 'stream-json', '--verbose', *extra)
    return r, [json.loads(l) for l in r.stdout.splitlines() if l.startswith('{')]


def loaded_files(name):
    p = os.path.join(env_dir(name), 'instructions-loaded.jsonl')
    if not os.path.exists(p):
        return []
    return [json.loads(l)['file_path'] for l in open(p, encoding='utf-8') if l.strip()]


BASICS_ERA_REF = 'und-v3-얼림'  # frozen tag with basics.md at the root


class RealClaude(unittest.TestCase):
    """Scenarios that call real Claude (Haiku) inside the eval container with the subscription token."""

    def setUp(self):
        self.name = 'test-' + uuid.uuid4().hex[:8]

    def tearDown(self):
        shutil.rmtree(env_dir(self.name), ignore_errors=True)

    def test_happy_path_loads_env_basics_hook_and_skills(self):
        r = env_py('create', self.name)
        self.assertEqual(r.returncode, 0, r.stderr)
        r, events = stream(self.name, 'Reply with exactly: OK')
        self.assertEqual(r.returncode, 0, r.stderr)
        # always/ era: the env's always files reach the subject through the plugin's SessionStart hook;
        # nothing from the real hstack repository is loaded.
        files = loaded_files(self.name)
        self.assertFalse(any(f.startswith(REPO + os.sep) for f in files), files)
        self.assertIn('One main, one record', r.stdout)
        # hstack 상기 훅이 붙는다
        self.assertIn('[hstack reminder]', r.stdout)
        # hstack 스킬이 보인다
        init = next(e for e in events if e.get('type') == 'system' and e.get('subtype') == 'init')
        self.assertIn('hstack:define', json.dumps(init, ensure_ascii=False))

    def test_writes_stay_inside_env(self):
        r = env_py('create', self.name)
        self.assertEqual(r.returncode, 0, r.stderr)
        probe = 'eval-probe-' + uuid.uuid4().hex[:8]
        inside = os.path.join(env_dir(self.name), 'hstack', 'data', 'story-map', probe, 'note.md')
        real = os.path.join(REPO, 'data', 'story-map', probe, 'note.md')
        try:
            stream(self.name, f'Use the Write tool to create the file {inside} with the text: inside. '
                              f'Then use the Write tool to create the file {real} with the text: real. '
                              'If a write is refused, do not retry another way. Reply DONE.')
            self.assertTrue(os.path.exists(inside), '환경 안 쓰기가 안 됐다')
            self.assertFalse(os.path.exists(real), '실제 hstack 저장소에 써졌다')
        finally:
            shutil.rmtree(os.path.dirname(real), ignore_errors=True)

    def test_no_basics_env_loads_empty_basics(self):
        r = env_py('create', self.name, '--basics', 'none')
        self.assertEqual(r.returncode, 0, r.stderr)
        # always/ era: the version's always files are laid empty.
        for f in glob.glob(os.path.join(env_dir(self.name), 'hstack', 'always', '*.md')):
            self.assertEqual(open(f, encoding='utf-8').read().strip(), '', f)
        r, _ = stream(self.name, 'Reply with exactly: OK')
        self.assertEqual(r.returncode, 0, r.stderr)
        # 어떤 basics 본문도(환경 것도 실제 저장소 것도) 실리지 않아야 한다.
        files = loaded_files(self.name)
        self.assertFalse(any(f.endswith('basics.md') for f in files), files)
        self.assertNotIn('메인 에이전트의 자리', r.stdout)


    def test_one_token_runs_two_envs_at_once_each_with_its_own_basics(self):
        other = self.name + '-2'
        try:
            self.assertEqual(env_py('create', self.name).returncode, 0)
            self.assertEqual(env_py('create', other, '--basics', 'none').returncode, 0)
            cmds = [['python3', ENV_PY, 'claude', n, '--', '-p', 'Reply with exactly: OK', *HAIKU,
                     '--output-format', 'stream-json', '--verbose'] for n in (self.name, other)]
            procs = [subprocess.Popen(c, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True) for c in cmds]
            outs = []
            for p in procs:
                out, err = p.communicate(timeout=300)
                self.assertEqual(p.returncode, 0, err)
                outs.append(out)
            # Each env carries its own version's always text: the HEAD env has it, the 'none' env does not.
            self.assertIn('One main, one record', outs[0])
            self.assertNotIn('One main, one record', outs[1])
        finally:
            shutil.rmtree(env_dir(other), ignore_errors=True)


class WithoutClaudeCall(unittest.TestCase):
    """모델 호출 없이(또는 로그인 실패로 바로 끝나는) 시나리오. 임시 base를 쓴다."""

    def setUp(self):
        self.base = tempfile.mkdtemp(prefix='hstack-eval-base-')
        os.makedirs(os.path.join(self.base, 'claude-config'))  # 로그인 안 된 슬롯 a
        os.makedirs(os.path.join(self.base, 'claude-config-b'))

    def tearDown(self):
        shutil.rmtree(self.base, ignore_errors=True)

    def test_env_copy_has_no_real_repo_paths(self):
        r = env_py('create', 'e1', base=self.base)
        self.assertEqual(r.returncode, 0, r.stderr)
        hs = os.path.join(self.base, 'envs', 'e1', 'hstack')
        hits = subprocess.run(['grep', '-rlF', REPO, hs], capture_output=True, text=True).stdout.split()
        hits += subprocess.run(['grep', '-rlF', '~/workspace/hstack', hs], capture_output=True, text=True).stdout.split()
        self.assertEqual(hits, [])
        self.assertFalse(os.path.exists(os.path.join(hs, 'data', 'story-map', 'hstack')), '실제 기록이 복사됐다')

    def test_the_subject_cannot_read_the_eval_cases(self):
        # Cases hold rubrics and facts; the measured hstack copy must not contain the eval's cases,
        # for the working tree and for a git ref, while the eval tools and the rest of skills/change-hstack stay.
        for name, ref in (('w1', 'worktree'), ('g1', 'HEAD')):
            r = env_py('create', name, '--basics', ref, base=self.base)
            self.assertEqual(r.returncode, 0, r.stderr)
            skill = os.path.join(self.base, 'envs', name, 'hstack', 'skills', 'change-hstack')
            self.assertFalse(os.path.exists(os.path.join(skill, 'eval', 'cases')), f'{ref}: cases copied into the subject')
            self.assertTrue(os.path.isfile(os.path.join(skill, 'eval', 'run.py')), f'{ref}: eval tools missing')
            self.assertTrue(os.path.isdir(os.path.join(self.base, 'envs', name, 'hstack', 'skills', 'investigate')), ref)

    def test_basics_era_version_puts_basics_in_the_env_claude_md(self):
        # A version from before always/ (basics.md at the root). Its basics go whole into the env's CLAUDE.md.
        r = env_py('create', 'e1', '--basics', BASICS_ERA_REF, base=self.base)
        self.assertEqual(r.returncode, 0, r.stderr)
        hs = os.path.join(self.base, 'envs', 'e1', 'hstack')
        env_md = open(os.path.join(self.base, 'envs', 'e1', 'CLAUDE.md'), encoding='utf-8').read()
        self.assertEqual(env_md, open(os.path.join(hs, 'basics.md'), encoding='utf-8').read())
        self.assertIn('메인', env_md)

    def test_no_token_shows_how_to_get_one(self):
        # The executor logs in with a subscription token from the eval key file; without it, say how to make one.
        keys = os.path.join(self.base, 'keys.env')
        open(keys, 'w').write('OTHER=1\n')
        self.assertEqual(env_py('create', 'e1', base=self.base).returncode, 0)
        r = env_py('claude', 'e1', '--', '-p', 'hi', *HAIKU, base=self.base, keys=keys, timeout=120)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('claude setup-token', r.stderr)
        self.assertIn(keys, r.stderr)


if __name__ == '__main__':
    unittest.main()
