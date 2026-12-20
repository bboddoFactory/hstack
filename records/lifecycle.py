"""Local task transitions and read-only validation of legacy workspace files."""

import json
import re
import uuid
from contextlib import contextmanager
from pathlib import Path

import identity
import maps

WORKSPACE = 'workspace.json'
ROLES = ('lead', 'attached')
PROVIDERS = ('claude', 'codex')
RECEIPT = re.compile(r'[0-9a-f]{32}')
TERMINAL = re.compile(r't[0-9a-z]+')
START_LOG = 'started by hstack'
HEADER = re.compile(r'\A---\r?\n(?P<header>.*?)\r?\n---(?:\r?\n|$)', re.S)
STATE = re.compile(r'^state:[ \t]*(todo|doing|done|cancelled)[ \t]*(?=\r?$)', re.M)


class LifecycleError(Exception):
    def __init__(self, message, outcome='blocked'):
        super().__init__(message)
        self.outcome = outcome


def token(value, limit=100):
    return (isinstance(value, str) and 0 < len(value) <= limit
            and value == value.strip() and value.isprintable())


def receipt(value):
    return isinstance(value, str) and RECEIPT.fullmatch(value) is not None


def absolute_path(value):
    return isinstance(value, str) and '\0' not in value and Path(value).is_absolute()


def uuid_string(value):
    return isinstance(value, str) and str(uuid.UUID(value)) == value


def validate_checkout(row, pending):
    key = 'request' if pending else 'grant'
    if (not isinstance(row, dict) or set(row) != {'role', 'project', 'target', 'checkout', 'path', key}
            or row['role'] not in ROLES or not uuid_string(row['project'])
            or not token(row['target']) or not token(row['checkout'])
            or not absolute_path(row['path']) or not receipt(row[key])):
        raise ValueError


def parse_workspace(text):
    """Validate structure without consulting Git, Herdr or the current task state."""
    try:
        data = json.loads(text)
        if (not isinstance(data, dict) or not {'lead', 'checkouts'} <= data.keys()
                or data.keys() - {'lead', 'checkouts', 'pending'}):
            raise ValueError
        lead, rows = data['lead'], data['checkouts']
        if (not isinstance(lead, dict) or lead.keys() - {'provider', 'session'}
                or lead.get('provider') not in (None, *PROVIDERS)
                or (lead.get('session') is not None
                    and (lead.get('provider') is None or not token(lead['session'], 256)))
                or not isinstance(rows, list)):
            raise ValueError
        data['lead'] = {'provider': lead.get('provider'), 'session': lead.get('session')}
        for row in rows:
            validate_checkout(row, pending=False)
        pending = data.get('pending')
        if 'pending' in data:
            validate_checkout(pending, pending=True)
        members = rows + ([pending] if pending else [])
        if (members and sum(row['role'] == 'lead' for row in members) != 1
                or len({row['project'] for row in members}) > 1
                or len({row['target'] for row in members}) > 1
                or len({row['checkout'] for row in members}) != len(members)
                or len({row['path'] for row in members}) != len(members)
                or len({row['grant'] for row in rows}) != len(rows)):
            raise ValueError
    except (TypeError, ValueError, RecursionError):
        raise LifecycleError('invalid workspace.json') from None
    return data


def snapshot(folder, name):
    try:
        record, mode = maps.snapshot(folder, name)
    except FileNotFoundError:
        return None, None
    return record['text'], mode


def load_workspace(folder, project_id=None):
    text, _ = snapshot(folder, WORKSPACE)
    data = parse_workspace(text) if text is not None else {'lead': {'provider': None, 'session': None},
                                                           'checkouts': []}
    members = data['checkouts'] + ([data['pending']] if 'pending' in data else [])
    if members and project_id != members[0]['project']:
        raise LifecycleError('workspace owner does not match the task project')
    return data


def check_workspace(path):
    project = path.parent.parent.parent
    with maps.directory(path.parent) as folder:
        if snapshot(folder, WORKSPACE)[0] is None:
            raise LifecycleError('workspace.json does not exist')
        metadata = identity.read(project / identity.METADATA)
        load_workspace(folder, metadata['id'] if metadata else None)


def require_standalone(workspace):
    if workspace['checkouts'] or 'pending' in workspace:
        raise LifecycleError('Reconcile legacy claims with Hstack 0.22 on the original host '
                             'before changing this task. Preserve workspace.json until verified.')


@contextmanager
def task_records(store, project, task):
    if not identity.valid_key(project) or not identity.valid_key(task):
        raise LifecycleError('project and task must be local record keys')
    with maps.records_lock(store) as fd, maps.directories(fd, (project, 'tasks', task)) as folder:
        yield folder


def project_metadata(store, project):
    data = identity.read(Path(store) / project / identity.METADATA)
    if data is not None:
        identity.require_unique(identity.identities(Path(store)) | {project: data}, project)
    return data or {}


def project_id(store, project):
    return project_metadata(store, project).get('id')


def read_task(folder):
    text, mode = snapshot(folder, 'task.md')
    if text is None:
        raise LifecycleError('task does not exist')
    header = HEADER.match(text)
    if not header or len(re.findall(r'^state:', header['header'], re.M)) != 1:
        raise LifecycleError('task.md needs one state in its front matter')
    state = STATE.search(text, header.start('header'), header.end('header'))
    if state is None:
        raise LifecycleError('invalid task state')
    return text, mode, state


def mark_started(folder, stamp):
    text, mode, state = read_task(folder)
    if state[1] == 'doing':
        return False
    if state[1] != 'todo':
        raise LifecycleError('task is closed')
    log, log_mode = snapshot(folder, 'log.md')
    log = log or ''
    if not any(re.fullmatch(r'- \[\d{4}-\d{2}-\d{2} \d{2}:\d{2}\] ' + START_LOG, line)
               for line in log.splitlines()):
        # Publish the log first so a retry can finish the transition after an interruption.
        prefix = log + '\n' if log and not log.endswith('\n') else log
        maps.atomic_write(folder, 'log.md', f'{prefix}- [{stamp}] {START_LOG}\n'.encode(), log_mode)
    changed = text[:state.start(1)] + 'doing' + text[state.end(1):]
    maps.atomic_write(folder, 'task.md', changed.encode(), mode)
    return True


def binding(workspace, role):
    return next((row for row in workspace['checkouts'] if row['role'] == role), None)
