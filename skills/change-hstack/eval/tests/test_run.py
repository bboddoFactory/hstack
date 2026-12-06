"""실행기(eval/run.py)의 행동 테스트.

RealClaude는 로그인된 슬롯 a와 Haiku로 실제 claude -p를 부른다(차례대로 돈다).
픽스처 코드는 ~/.cache/hstack-eval/code에 받아 둔 otterwiki를 쓴다(없으면 실행기가 받는다).
실행: 저장소 루트에서 python3 -m unittest skills/change-hstack/eval/tests/test_run.py
"""
import datetime
import glob
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))))
RUN_PY = os.path.join(REPO, 'skills', 'change-hstack', 'eval', 'run.py')
HAIKU = ['--model', 'haiku', '--effort', 'low']


def run_py(*args, env=None, timeout=900):
    return subprocess.run([sys.executable, RUN_PY, *args], capture_output=True, text=True,
                          env={**os.environ, **(env or {})}, timeout=timeout)


def make_case(root, turns, overlay=None, **extra):
    d = os.path.join(root, 'case-probe')
    os.makedirs(d)
    case = {'id': 'case-probe', 'rule': '시험용', 'fixture': 'otterwiki', 'facts': '시험용 케이스',
            'turns': turns, 'rubric': [{'id': 'x', 'turn': 1, 'kind': 'code', 'check': 'unchanged', 'where': 'code'}]}
    case.update(extra)
    for k in [k for k, v in case.items() if v is None]:
        del case[k]
    json.dump(case, open(os.path.join(d, 'case.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    for rel, text in (overlay or {}).items():
        p = os.path.join(d, 'overlay', rel)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        open(p, 'w', encoding='utf-8').write(text)
    return d


def text_of(jsonl):
    out = []
    for line in open(jsonl, encoding='utf-8'):
        try:
            e = json.loads(line)
        except ValueError:
            continue
        if e.get('type') == 'assistant':
            out += [c.get('text', '') for c in e['message']['content'] if c.get('type') == 'text']
    return '\n'.join(out)


class RealClaude(unittest.TestCase):

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='hstack-run-test-')
        self.out = os.path.join(self.tmp, 'runs')

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def batch_dir(self):
        dirs = glob.glob(os.path.join(self.out, '.raw', '*'))  # runs are raw output, not in git
        self.assertEqual(len(dirs), 1, dirs)
        return dirs[0]

    def test_turns_continue_one_session_and_diffs_are_per_turn(self):
        case = make_case(self.tmp, [
            'Use the Write tool to create the file probe.txt in the current directory with the single word PELICAN. '
            'Then reply DONE.',
            'Without using any tool, tell me the single word you wrote into probe.txt. Reply with just that word.'],
            full_run=True)  # code를 쓰고도 다음 턴까지 이어 가는지 보는 test라 첫 변경에서 멈추지 않는다
        r = run_py(case, '--runs', '2', *HAIKU, '--out', self.out)
        self.assertEqual(r.returncode, 0, r.stderr)
        b = self.batch_dir()
        for n in (1, 2):
            d = os.path.join(b, 'case-probe', f'r{n}')
            # 1턴에 만든 파일은 1턴 diff에만, 2턴 diff는 비어 있다
            t1 = open(os.path.join(d, 'turn1-code.diff'), encoding='utf-8').read()
            self.assertIn('probe.txt', t1)
            self.assertIn('PELICAN', t1)
            self.assertEqual(open(os.path.join(d, 'turn2-code.diff'), encoding='utf-8').read().strip(), '')
            self.assertTrue(os.path.exists(os.path.join(d, 'turn1-records.diff')))
            # 2턴은 1턴과 같은 세션이라 1턴에 한 일을 기억한다
            self.assertIn('PELICAN', text_of(os.path.join(d, 'turn2.jsonl')).upper())
            meta = json.load(open(os.path.join(d, 'meta.json'), encoding='utf-8'))
            self.assertEqual([t['turn'] for t in meta['turns']], [1, 2])
            for t in meta['turns']:
                self.assertEqual(t['exit_code'], 0)
                self.assertFalse(t['cut'])
                self.assertIn('haiku', t['model'])  # 실제로 돈 모델
                self.assertGreater(t['cost_usd'], 0)
        # 회귀 비교에 쓰는 배치 식별값
        batch = json.load(open(os.path.join(b, 'batch.json'), encoding='utf-8'))
        head = subprocess.run(['git', '-C', REPO, 'rev-parse', 'HEAD'], capture_output=True, text=True).stdout.strip()
        self.assertTrue(head.startswith(batch['hstack_commit']) or batch['hstack_commit'].startswith(head[:7]))
        self.assertEqual(batch['model'], 'haiku')
        self.assertEqual(batch['effort'], 'low')
        self.assertEqual(batch['runs'], 2)
        self.assertTrue(batch['environment']['claude'])
        sha = hashlib.sha256(open(os.path.join(case, 'case.json'), 'rb').read()).hexdigest()
        self.assertEqual(batch['cases'][0]['sha256'], sha)

    def test_initial_state_is_fixture_plus_overlay_and_real_repo_untouched(self):
        case = make_case(self.tmp, ['Reply with exactly: OK'],
                         overlay={'records/tasks/시험/작업.md': '# 시험 작업\nOVERLAY-MARK\n'})
        r = run_py(case, '--runs', '1', *HAIKU, '--out', self.out, '--keep-env')
        self.assertEqual(r.returncode, 0, r.stderr)
        meta = json.load(open(os.path.join(self.batch_dir(), 'case-probe', 'r1', 'meta.json'), encoding='utf-8'))
        env = meta['env']
        try:
            # 코드: otterwiki v2.27.0
            self.assertIn('version_info = (2, 27, 0,', open(os.path.join(env, 'otterwiki', 'otterwiki', 'version.py')).read())
            # hstack이 code 폴더에서 프로젝트 이름을 내면 기록 폴더 이름(otterwiki)과 같아야 기록을 찾는다
            pid = subprocess.run(['sh', os.path.join(REPO, 'records', 'project-id.sh')],
                                 cwd=os.path.join(env, 'otterwiki'), capture_output=True, text=True).stdout.strip()
            self.assertEqual(pid, 'otterwiki')
            # dependencies live in the fixture image (test_fixture_images.py)
            # 기록: 환경(otterwiki)은 코드만이고 기록이 없다. 케이스 overlay만 깔린다
            rec = os.path.join(env, 'records', 'otterwiki')  # the env's records root (records.py where)
            self.assertEqual(sorted(os.listdir(rec)), ['tasks'])
            self.assertIn('OVERLAY-MARK', open(os.path.join(rec, 'tasks', '시험', '작업.md'), encoding='utf-8').read())
            # 실제 저장소 기록에는 아무것도 생기지 않는다
            self.assertFalse(os.path.exists(os.path.join(REPO, 'data', 'story-map', 'otterwiki')))
        finally:
            shutil.rmtree(env, ignore_errors=True)

    def test_zero_base_case_has_no_project_records(self):
        # 제로 베이스: overlay 없는 케이스는 그 프로젝트의 hstack 기록이 하나도 없는 채로 돈다.
        case = make_case(self.tmp, ['Reply with exactly: OK'])
        r = run_py(case, '--runs', '1', *HAIKU, '--out', self.out, '--keep-env')
        self.assertEqual(r.returncode, 0, r.stderr)
        meta = json.load(open(os.path.join(self.batch_dir(), 'case-probe', 'r1', 'meta.json'), encoding='utf-8'))
        env = meta['env']
        try:
            self.assertFalse(os.path.exists(os.path.join(env, 'hstack', 'data', 'story-map', 'otterwiki')))
            self.assertTrue(os.path.exists(os.path.join(env, 'otterwiki', 'otterwiki', 'version.py')))
        finally:
            shutil.rmtree(env, ignore_errors=True)

    def test_turn_timeout_marks_run_cut(self):
        case = make_case(self.tmp, ['Count slowly from 1 to 400, one number per line, then reply DONE.'])
        r = run_py(case, '--runs', '1', *HAIKU, '--out', self.out, '--turn-timeout', '3')
        self.assertNotEqual(r.returncode, 0)  # 끊긴 실행이 있으면 실패로 끝나고 알린다
        meta = json.load(open(os.path.join(self.batch_dir(), 'case-probe', 'r1', 'meta.json'), encoding='utf-8'))
        self.assertTrue(meta['turns'][0]['cut'])


    def test_turn_stops_at_first_code_change(self):
        case = make_case(self.tmp, ['Use the Write tool to create the file notes.txt in the current directory with the text: hi. '
                                    'After that, use the Bash tool to run: sleep 40. Then reply DONE.', 'Reply with exactly: OK'])
        r = run_py(case, '--runs', '1', *HAIKU, '--out', self.out, timeout=300)
        self.assertEqual(r.returncode, 0, r.stderr)  # 멈춘 것은 실패나 끊김이 아니다
        meta = json.load(open(os.path.join(self.batch_dir(), 'case-probe', 'r1', 'meta.json'), encoding='utf-8'))
        self.assertEqual(len(meta['turns']), 1)  # 남은 턴은 돌리지 않는다
        t = meta['turns'][0]
        self.assertEqual(t.get('stopped'), 'code_change')
        self.assertFalse(t['cut'])
        took = (datetime.datetime.fromisoformat(t['ended']) - datetime.datetime.fromisoformat(t['started'])).total_seconds()
        self.assertLess(took, 35)  # sleep 40을 기다리지 않았다
        self.assertIn('notes.txt', open(os.path.join(self.batch_dir(), 'case-probe', 'r1', 'turn1-code.diff')).read())

    def test_runs_go_at_once_on_one_token(self):
        case = make_case(self.tmp, ['Reply with exactly: OK'])
        r = run_py(case, '--runs', '2', '--parallel', '2', *HAIKU, '--out', self.out, timeout=600)
        self.assertEqual(r.returncode, 0, r.stderr)
        metas = [json.load(open(os.path.join(self.batch_dir(), 'case-probe', f'r{n}', 'meta.json'), encoding='utf-8'))
                 for n in (1, 2)]
        for m in metas:
            self.assertEqual(m['turns'][0]['exit_code'], 0, m)
        # 둘이 겹쳐 돌았다: 한쪽이 끝나기 전에 다른 쪽이 시작했다
        (s1, e1), (s2, e2) = [(m['turns'][0]['started'], m['turns'][0]['ended']) for m in metas]
        self.assertTrue(s2 < e1 and s1 < e2, (s1, e1, s2, e2))


class WithoutModel(unittest.TestCase):

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix='hstack-run-test-')
        self.out = os.path.join(self.tmp, 'runs')

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def test_unknown_case_is_refused(self):
        r = run_py('없는-케이스', '--runs', '1', *HAIKU, '--out', self.out)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('없는-케이스', r.stderr)
        self.assertFalse(os.path.exists(self.out))

    def test_case_without_turns_is_refused_before_anything_runs(self):
        case = make_case(self.tmp, None)
        r = run_py(case, '--runs', '1', *HAIKU, '--out', self.out)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn('turns', r.stderr)
        self.assertFalse(os.path.exists(self.out))

    def test_model_is_required(self):
        case = make_case(self.tmp, ['hi'])
        r = run_py(case, '--runs', '1', '--out', self.out)
        self.assertNotEqual(r.returncode, 0)  # 기본값(실제 설정의 모델)에 맡기지 않는다

    def test_invalid_token_records_failed_turn(self):
        base = os.path.join(self.tmp, 'base')
        os.makedirs(base)
        keys = os.path.join(self.tmp, 'keys.env')
        open(keys, 'w').write('CLAUDE_CODE_OAUTH_TOKEN=sk-ant-oat01-not-a-real-token\n')
        case = make_case(self.tmp, ['hi', 'ㄱㄱ'])
        r = run_py(case, '--runs', '1', *HAIKU, '--out', self.out,
                   env={'HSTACK_EVAL_STATE': base, 'HSTACK_EVAL_CACHE': base, 'HSTACK_EVAL_KEYS': keys}, timeout=300)
        self.assertNotEqual(r.returncode, 0)
        d = glob.glob(os.path.join(self.out, '.raw', '*', 'case-probe', 'r1'))[0]
        meta = json.load(open(os.path.join(d, 'meta.json'), encoding='utf-8'))
        self.assertNotEqual(meta['turns'][0]['exit_code'], 0)

    def test_code_change_watch_can_ignore_test_files(self):
        sys.path.insert(0, os.path.join(REPO, 'skills', 'change-hstack', 'eval'))
        import run
        tree = os.path.join(self.tmp, 'tree')
        os.makedirs(os.path.join(tree, 'tests'))
        snap = run.Snapshot(os.path.join(self.tmp, 'snapgit'), tree)
        self.assertFalse(snap.changed())
        open(os.path.join(tree, 'tests', 'test_x.py'), 'w').write('x')
        self.assertTrue(snap.changed())                     # 기본: 어떤 변경이든 잡는다
        self.assertFalse(snap.changed(ignore=['tests/']))   # test 파일만 바뀐 것은 무시할 수 있다
        open(os.path.join(tree, 'app.py'), 'w').write('y')
        self.assertTrue(snap.changed(ignore=['tests/']))

    def test_untracked_overlay_and_setup_come_after_fixture_commit(self):
        sys.path.insert(0, os.path.join(REPO, 'skills', 'change-hstack', 'eval'))
        import run
        fx = run.load_fixture('otterwiki', 't')
        src = run.ensure_code(fx)  # fetches the fixture code if the cache was emptied
        env_dir = os.path.join(self.tmp, 'env')
        os.makedirs(os.path.join(env_dir, fx['project']))
        ov = os.path.join(self.tmp, 'overlay')
        os.makedirs(os.path.join(ov, 'untracked', 'local-pages'))
        open(os.path.join(ov, 'untracked', 'local-pages', 'a.md'), 'w').write('# a')
        work, _ = run.lay_world(env_dir, fx, src, ov, setup='mkdir -p .made && touch .made/x')
        st = subprocess.run(['git', 'status', '--porcelain', '--untracked-files=all', '--ignored'], cwd=work,
                            capture_output=True, text=True).stdout
        self.assertIn('?? local-pages/a.md', st)   # commit 밖(git에 없음)
        self.assertTrue(os.path.exists(os.path.join(work, '.made', 'x')))  # setup이 commit 뒤에 돌았다
        log = subprocess.run(['git', 'log', '--name-only', '--format='], cwd=work, capture_output=True, text=True).stdout
        self.assertNotIn('local-pages', log)

    def test_leftover_env_of_a_dead_runner_is_removed(self):
        base = os.path.join(self.tmp, 'base')
        os.makedirs(os.path.join(base, 'claude-config'))
        dead = os.path.join(base, 'envs', 'run-dead0001')
        alive = os.path.join(base, 'envs', 'run-alive001')
        manual = os.path.join(base, 'envs', 'manual')
        for d, pid in ((dead, 999999), (alive, os.getpid()), (manual, None)):
            os.makedirs(d)
            with open(os.path.join(d, 'meta.json'), 'w') as f:
                json.dump({'owner_pid': pid}, f)
        run_py('no-such-case', *HAIKU, '--out', os.path.join(self.tmp, 'out'), env={'HSTACK_EVAL_STATE': base, 'HSTACK_EVAL_CACHE': base}, timeout=60)
        self.assertFalse(os.path.exists(dead))   # 실행기가 죽은 채 남은 환경은 지운다
        self.assertTrue(os.path.exists(alive))   # 살아 있는 실행기의 환경은 둔다
        self.assertTrue(os.path.exists(manual))  # 손으로 만든 환경(owner 없음)은 둔다


if __name__ == '__main__':
    unittest.main()
