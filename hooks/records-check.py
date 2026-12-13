#!/usr/bin/env python3
"""Stop hook: lint changed records in the current project.

The hook uses cwd from its JSON input, or its process cwd, to find the project.
Files changed since the last check for this project and session go to `hstack records lint`.
Modification times indicate when a file changed, regardless of who changed it.
HSTACK_CHECK_STATE stores checkpoints (default ~/.cache/hstack/records-check).
"""
import hashlib
import json
import os
import re
import stat
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = os.path.dirname(os.path.abspath(__file__))
DEFINITIONS = os.path.join(os.path.dirname(HERE), 'records')
CLI = os.path.join(os.path.dirname(HERE), 'bin', 'hstack')
FREE = {'files', 'pages', '.raw', 'eval'}


def current_project(data):
    cwd = data.get('cwd', '.')
    if not isinstance(cwd, str) or not cwd:
        return None
    try:
        result = subprocess.run([sys.executable, CLI, 'project', 'resolve'], cwd=cwd, capture_output=True, text=True)
    except (OSError, ValueError):
        return None
    name = result.stdout.removesuffix('\n')
    if result.returncode or not name or name.startswith('.') or os.path.basename(name) != name or '\n' in name:
        return None
    root = subprocess.run([sys.executable, CLI, 'records', 'where'], capture_output=True, text=True, check=True).stdout.removesuffix('\n')
    project = Path(os.path.realpath(root)) / name
    if not project.is_symlink() and project.is_dir():
        return project
    return None


def changed_files(project, since):
    candidates = []
    unsafe_groups = set()
    for directory, subdirs, files in os.walk(project):
        folder = Path(directory)
        parts = folder.relative_to(project).parts
        entries = files + subdirs
        subdirs[:] = [name for name in subdirs if name not in FREE and not name.startswith('.')]
        for name in entries:
            if name.startswith('.'):
                continue
            path = folder / name
            try:
                info = path.lstat()
            except OSError:
                continue
            if stat.S_ISLNK(info.st_mode):
                # Lint can read the interaction index or enumerate sibling report topics
                # even when the hook passes only regular files as its arguments.
                interaction_link = parts == ('interaction',) and name in ('README.md', 'touchpoints')
                topic_link = len(parts) == 3 and parts[0] == 'tasks' and name not in files
                if interaction_link or topic_link:
                    try:
                        if path.resolve().is_relative_to(project):
                            continue
                    except (OSError, RuntimeError):
                        pass
                    unsafe_groups.add(folder)
            elif stat.S_ISREG(info.st_mode) and info.st_mtime > since:
                candidates.append(path)
    return sorted(path for path in candidates if unsafe_groups.isdisjoint(path.parents))


def main():
    try:
        data = json.loads(sys.stdin.read() or '{}')
    except ValueError:
        data = {}
    if not isinstance(data, dict):
        data = {}
    project = current_project(data)
    if project is None:
        return
    state_dir = os.environ.get('HSTACK_CHECK_STATE') or os.path.expanduser('~/.cache/hstack/records-check')
    sid = str(data.get('session_id') or '')
    project_key = hashlib.sha256(os.fsencode(project)).hexdigest()
    state = Path(state_dir) / f'{project_key}.{sid}' if re.fullmatch(r'[A-Za-z0-9_-]+', sid) else None
    since = None
    if state and not state.is_symlink():
        try:
            since = float(state.read_text())
        except (OSError, ValueError):
            pass
    if since is None:  # first check in this session: start from when the session's transcript was created
        try:
            st = os.stat(str(data.get('transcript_path') or ''))
            since = getattr(st, 'st_birthtime', st.st_mtime)
        except OSError:
            since = time.time() - 3600
    now = time.time()
    files = changed_files(project, since)
    problems = []
    if files:
        r = subprocess.run([sys.executable, CLI, 'records', 'lint', *files], capture_output=True, text=True)
        problems = [l for l in r.stdout.splitlines() if l.strip()]
    if state:
        try:
            os.makedirs(state_dir, exist_ok=True)
            with tempfile.NamedTemporaryFile(mode='w', dir=state_dir, delete=False) as checkpoint:
                try:
                    checkpoint.write(str(now))
                    checkpoint.close()
                    os.replace(checkpoint.name, state)
                finally:
                    Path(checkpoint.name).unlink(missing_ok=True)
        except OSError:
            pass
    if problems and not data.get('stop_hook_active'):
        reason = '\n'.join(problems + [
            f'These hstack records do not match their definitions in {DEFINITIONS}/<kind>.md. '
            f'Fix them ({CLI} writes log, history, and new items in the right shape), then finish.'])
        print(json.dumps({'decision': 'block', 'reason': reason}, ensure_ascii=False))


if __name__ == '__main__':
    main()
