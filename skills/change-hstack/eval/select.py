"""두 hstack 판 사이에서 바뀐 지침에 닿는 장면을 고른다.

장면(case.json)의 "guards"는 그 장면이 재는 지침이다: [{"file": "basics.md", "text": "그 줄의 문장 일부"}, {"file": "skills/brief/SKILL.md"}].
text가 바뀐 줄(지운 줄이나 더한 줄)에 들어 있거나, text 없는 항목의 파일이 바뀌었으면 그 장면을 고른다.
head 판에서 text를 못 찾는 항목은 연결이 끊긴 것이라 따로 알린다(줄을 고쳤으면 guards도 고친다).

  python3 skills/change-hstack/eval/select.py --repo ~/workspace/hstack-next --base main [--head HEAD]
"""
import argparse
import json
import os
import subprocess
import sys
import common

HERE = os.path.dirname(os.path.abspath(__file__))


def git(repo, *args):
    r = subprocess.run(['git', '-C', repo, '-c', 'core.quotepath=false', *args], capture_output=True, text=True)
    if r.returncode:
        raise SystemExit(f'git {" ".join(args)} 실패: {r.stderr.strip()}')
    return r.stdout


def changed(repo, base, head):
    """바뀐 파일 목록과, 파일마다 지운 줄·더한 줄의 글."""
    files = set(git(repo, 'diff', '--name-only', base, head).split())
    lines = {}
    for f in files:
        out = git(repo, 'diff', '-U0', '--no-color', base, head, '--', f)
        lines[f] = [l[1:] for l in out.splitlines() if l[:1] in '+-' and not l.startswith(('+++', '---'))]
    return files, lines


def item_lines(content, text):
    """text가 든 줄과, 그 밑에 들여 써서 이어지는 줄(같은 목록 항목의 아랫줄). 항목 하나가 지침 하나다."""
    if not content:
        return []
    ls = content.splitlines()
    for i, l in enumerate(ls):
        if text in l:
            out = [l]
            for nxt in ls[i + 1:]:
                if nxt.startswith((' ', '\t')):
                    out.append(nxt)
                elif nxt.strip() == '':
                    out.append(nxt)
                else:
                    break
            while out and not out[-1].strip():
                out.pop()
            return out
    return []


def file_at(repo, ref, path):
    r = subprocess.run(['git', '-C', repo, 'show', f'{ref}:{path}'], capture_output=True, text=True)
    return r.stdout if r.returncode == 0 else None


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--repo', required=True, help='hstack 저장소(또는 worktree) 경로')
    p.add_argument('--base', required=True)
    p.add_argument('--head', default='HEAD')
    p.add_argument('--cases', default=os.path.join(HERE, 'cases'))
    a = p.parse_args()

    files, lines = changed(a.repo, a.base, a.head)
    picked, no_guards, broken = [], [], []
    for cid, case_dir in sorted(common.case_dirs(a.cases).items()):
        path = os.path.join(case_dir, 'case.json')
        guards = json.load(open(path, encoding='utf-8')).get('guards')
        if not guards:
            no_guards.append(cid)
            continue
        hits = []
        for g in guards:
            f, text = g['file'], g.get('text')
            if text is None:
                if f in files:
                    hits.append(f)
                continue
            content = file_at(a.repo, a.head, f)
            block = set(item_lines(file_at(a.repo, a.base, f), text) + item_lines(content, text)) - {''}
            if any(text in l or l in block for l in lines.get(f, [])):
                hits.append(f'{f}: {text}')
            if content is None or text not in content:
                broken.append(f'{cid}\t{f}: {text}')
        if hits:
            picked.append(f'{cid}\t' + ' / '.join(hits))

    out = picked or ['(바뀐 지침에 닿는 장면 없음)']
    if no_guards:
        out += ['', '## guards 없음(고를 수 없는 장면)'] + no_guards
    if broken:
        out += ['', '## 연결 끊김(head 판에서 그 줄을 못 찾음, guards를 고친다)'] + broken
    print('\n'.join(out))


if __name__ == '__main__':
    try:
        sys.exit(main())
    except common.BadInput as e:
        sys.exit(str(e))
