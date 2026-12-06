#!/usr/bin/env python3
"""Stop hook: check the hstack records this session changed, and send the agent back to fix them.

Reads the hook's JSON on stdin (session_id, transcript_path, stop_hook_active). Finds files under the
records root (from records.py where) changed since this session's
last check, and runs `records.py lint` on each record file among them. Free places (files/, pages/,
.raw/, eval/) are not checked. On problems it prints {"decision": "block", "reason": ...}, the
Stop hook answer that Claude Code and Codex both read, unless it already blocked once in a row.
The last check time per session is kept in HSTACK_CHECK_STATE (default ~/.cache/hstack/records-check).
"""
import json
import os
import re
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
DEFINITIONS = os.path.join(os.path.dirname(HERE), 'records')
CLI = os.path.join(DEFINITIONS, 'records.py')
FREE = {'files', 'pages', '.raw', 'eval'}


def changed_files(root, since):
    for d, subdirs, files in os.walk(root):
        subdirs[:] = [s for s in subdirs if s not in FREE and not s.startswith('.')]
        for f in files:
            p = os.path.join(d, f)
            if not f.startswith('.') and os.stat(p).st_mtime > since:
                yield p


def main():
    try:
        data = json.loads(sys.stdin.read() or '{}')
    except ValueError:
        data = {}
    if not isinstance(data, dict):
        data = {}
    root = subprocess.run([sys.executable, CLI, 'where'], capture_output=True, text=True, check=True).stdout.strip()
    state_dir = os.environ.get('HSTACK_CHECK_STATE') or os.path.expanduser('~/.cache/hstack/records-check')
    sid = str(data.get('session_id') or '')
    state = os.path.join(state_dir, sid) if re.fullmatch(r'[A-Za-z0-9_-]+', sid) else None
    since = None
    if state:
        try:
            since = float(open(state).read().strip())
        except (OSError, ValueError):
            pass
    if since is None:  # first check in this session: start from when the session's transcript was created
        try:
            st = os.stat(str(data.get('transcript_path') or ''))
            since = getattr(st, 'st_birthtime', st.st_mtime)
        except OSError:
            since = time.time() - 3600
    now = time.time()
    files = sorted(changed_files(root, since)) if os.path.isdir(root) else []
    problems = []
    if files:
        r = subprocess.run([sys.executable, CLI, 'lint', *files], capture_output=True, text=True)
        problems = [l for l in r.stdout.splitlines() if l.strip()]
    if state:
        try:
            os.makedirs(state_dir, exist_ok=True)
            open(state, 'w').write(str(now))
        except OSError:
            pass
    if problems and not data.get('stop_hook_active'):
        reason = '\n'.join(problems + [
            f'These hstack records do not match their definitions in {DEFINITIONS}/<kind>.md. '
            'Fix them (records.py writes log, history, and new items in the right shape), then finish.'])
        print(json.dumps({'decision': 'block', 'reason': reason}, ensure_ascii=False))


if __name__ == '__main__':
    main()
