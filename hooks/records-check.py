#!/usr/bin/env python3
"""Stop hook: lint changed records in the current project.

The hook uses cwd from its JSON input, or its process cwd, to find the project.
Changes since the last successful check for this project and session go to `hstack records lint`.
Modification times indicate when a file changed, regardless of who changed it.
HSTACK_CHECK_STATE stores checkpoints (default ~/.cache/hstack/records-check).
"""
import hashlib
import json
import math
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
        result = subprocess.run([sys.executable, CLI, 'project', 'resolve', '--registered'],
                                cwd=cwd, capture_output=True, text=True)
        name = result.stdout.removesuffix('\n')
        if result.returncode or not name or name.startswith('.') or os.path.basename(name) != name or '\n' in name:
            return None
        root = subprocess.run([sys.executable, CLI, 'records', 'where'], cwd=cwd, capture_output=True, text=True)
        if root.returncode or not root.stdout:
            return None
        project = (Path(cwd) / root.stdout.removesuffix('\n')).resolve() / name
        if not project.is_symlink() and project.is_dir():
            return project
    except (OSError, ValueError, RuntimeError):
        pass
    return None


def scan(project, since, previous):
    candidates = []
    removed = set()
    present = set()
    unsafe_groups = set()

    def unreadable(error):
        raise error

    for directory, subdirs, files in os.walk(project, onerror=unreadable):
        folder = Path(directory)
        parts = folder.relative_to(project).parts
        # The first Stop has no inventory. A changed parent can still reveal a
        # required file that was removed after the session began.
        if folder.stat().st_mtime > since:
            if not parts:
                removed.update(folder / name for name in ('product.md', 'hstack-version', 'tasks')
                               if name not in files and name not in subdirs)
            elif parts == ('tasks',):
                if previous is None:
                    removed.add(folder)
            elif len(parts) == 2 and parts[0] == 'tasks' and 'task.md' not in files:
                removed.add(folder / 'task.md')
            elif parts == ('interaction',) and 'README.md' not in files:
                removed.add(folder / 'README.md')
        entries = files + subdirs
        subdirs[:] = [name for name in subdirs if name not in FREE and not name.startswith('.')]
        for name in entries:
            if name.startswith('.'):
                continue
            path = folder / name
            try:
                info = path.lstat()
            except FileNotFoundError:
                continue
            present.add(path.relative_to(project).as_posix())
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
    if previous is not None:
        removed.update(project / name for name in previous - present)
    return (sorted(path for path in candidates if unsafe_groups.isdisjoint(path.parents)),
            sorted(path for path in removed if unsafe_groups.isdisjoint(path.parents)
                   and path.parent.resolve().is_relative_to(project)), present)


def checkpoint(state, data):
    if state and not state.is_symlink():
        try:
            saved = json.loads(state.read_text())
            since = float(saved['since'] if isinstance(saved, dict) else saved)
            if not math.isfinite(since):
                raise ValueError
            files = saved.get('files') if isinstance(saved, dict) else None
            if files is not None and (not isinstance(files, list) or not all(
                    isinstance(name, str) and name and not Path(name).is_absolute()
                    and all(not part.startswith('.') for part in Path(name).parts) for name in files)):
                raise ValueError
            return since, set(files) if files is not None else None
        except (OSError, ValueError, TypeError, KeyError):
            pass
    try:
        st = os.stat(str(data.get('transcript_path') or ''))
        return getattr(st, 'st_birthtime', st.st_mtime), None
    except OSError:
        return time.time() - 3600, None


def save_checkpoint(state, since, files):
    try:
        state.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.NamedTemporaryFile(mode='w', dir=state.parent, delete=False) as temporary:
            try:
                json.dump({'since': since, 'files': None if files is None else sorted(files)}, temporary)
                temporary.close()
                os.replace(temporary.name, state)
            finally:
                Path(temporary.name).unlink(missing_ok=True)
    except OSError:
        pass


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
    since, previous = checkpoint(state, data)
    now = time.time()
    problems = []
    present = None
    try:
        files, removed, present = scan(project, since, previous)
        if files or removed:
            args = [sys.executable, CLI, 'records', 'lint', *files]
            if removed:
                args += ['--deleted', project, *removed]
            result = subprocess.run(args, capture_output=True, text=True)
            if result.returncode == 2:
                problems = [line for line in result.stdout.splitlines() if line.strip()]
            if result.returncode and not problems:
                problems.append('Hstack could not lint the changed project records.')
    except (OSError, ValueError, RuntimeError):
        problems.append('Hstack could not check the changed project records.')
    if state:
        if problems:
            save_checkpoint(state, since, previous)
        else:
            save_checkpoint(state, now, present)
    if problems and data.get('stop_hook_active') is not True:
        reason = '\n'.join(problems + [
            f'These hstack records do not match their definitions in {DEFINITIONS}/<kind>.md. '
            f'Fix them ({CLI} writes log, history, and new items in the right shape), then finish.'])
        print(json.dumps({'decision': 'block', 'reason': reason}, ensure_ascii=False))


if __name__ == '__main__':
    main()
