"""Task membership in the local records store and verified Herdr grants."""

import json
import os
import re
import socket
import stat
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


def uncertain(message):
    return LifecycleError(message, 'uncertain')


def token(value, limit=100):
    return (isinstance(value, str) and 0 < len(value) <= limit
            and value == value.strip() and value.isprintable())


def receipt(value):
    return isinstance(value, str) and RECEIPT.fullmatch(value) is not None


def absolute_path(value):
    return isinstance(value, str) and '\0' not in value and Path(value).is_absolute()


def uuid_string(value):
    return isinstance(value, str) and str(uuid.UUID(value)) == value


def current_lead():
    if os.environ.get('HSTACK_ROLE') not in (None, 'lead'):
        return None
    codex = os.environ.get('CODEX_THREAD_ID')
    claude = {os.environ[key] for key in ('CLAUDE_CODE_SESSION_ID', 'CLAUDE_SESSION_ID')
              if key in os.environ}
    has_claude = bool(claude or os.environ.get('CLAUDECODE'))
    if len(claude) > 1 or (codex is not None and has_claude):
        raise uncertain('the current lead session identity is ambiguous')
    provider, session = ('claude', next(iter(claude), None)) if has_claude else ('codex', codex)
    if session is None:
        return dict(provider=provider, session=None) if has_claude else None
    try:
        if uuid_string(session):
            return dict(provider=provider, session=session)
    except ValueError:
        pass
    raise uncertain('the current lead session ID could not be verified')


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


def save_workspace(folder, data):
    text = json.dumps(data, indent=2) + '\n'
    parse_workspace(text)
    _, mode = snapshot(folder, WORKSPACE)
    maps.atomic_write(folder, WORKSPACE, text.encode(), mode)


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


def owner_root():
    override = os.environ.get('HSTACK_OWNER')
    home = os.environ.get('HERDR_APP_HOME')
    value = override if override is not None else home
    if value is None:
        if os.environ.get('HERDR_ENV') or os.environ.get('HC_TERMINAL_ID'):
            raise uncertain('Herdr session has no configured Owner directory')
        return None
    if not absolute_path(value):
        raise LifecycleError('Owner directory must be an absolute path')
    if override is not None:
        return Path(value)
    app = Path(value)
    # Packages place app/ and owner/ next to each other.
    nested = app / 'owner'
    return app.parent / 'owner' if app.name == 'app' and not os.path.lexists(nested) else nested


class Owner:
    def __init__(self):
        self.root = owner_root()
        if self.root is None:
            raise uncertain('no local Herdr Owner is configured')
        try:
            with maps.directory(self.root) as folder:
                info = os.fstat(folder)
                if info.st_uid != os.getuid() or info.st_mode & 0o022:
                    raise PermissionError
                settings, _ = maps.snapshot(folder, 'settings.json')
                generation, _ = maps.snapshot(folder, 'generation')
                ipc = os.stat('ipc', dir_fd=folder, follow_symlinks=False)
                if ipc.st_uid != os.getuid() or not stat.S_ISSOCK(ipc.st_mode):
                    raise PermissionError
            config = json.loads(settings['text'])
            self.target, self.folder = config['target'], config['folder']
            self.generation = generation['text']
            if (not token(self.target) or not absolute_path(self.folder)
                    or not token(self.generation)):
                raise ValueError
        except (OSError, maps.MapError, KeyError, TypeError, ValueError, RecursionError):
            raise uncertain('could not verify the local Herdr Owner endpoint') from None

    def request(self, op, request_id=None, **payload):
        req = {'id': request_id or uuid.uuid4().hex, 'version': 1, 'target': self.target,
               'folder': self.folder, 'generation': self.generation, 'op': op, **payload}
        try:
            with socket.socket(socket.AF_UNIX) as conn:
                conn.settimeout(5)
                try:
                    conn.connect(str(self.root / 'ipc'))
                except PermissionError:
                    raise uncertain('Herdr Owner socket permission denied before sending. '
                                    'Check access from the lead terminal and reconcile any pending claim.') from None
                conn.sendall(json.dumps(req).encode() + b'\n')
                with conn.makefile('rb') as stream:
                    limit = 4 * 1024 * 1024
                    raw = stream.read(limit + 1)
            if len(raw) > limit:
                raise ValueError
            response = json.loads(raw)
            if not isinstance(response, dict) or type(response.get('ok')) is not bool:
                raise ValueError
            return response
        except (OSError, ValueError, RecursionError):
            raise uncertain('Herdr Owner reply could not be verified') from None

    def catalog(self):
        result = self.request('tree', spaces=[], display=False)
        rows = []
        projects = result.get('projects')
        if result['ok'] and isinstance(projects, list):
            for project in projects:
                if (not isinstance(project, dict) or not token(project.get('label'), 4096)
                        or not isinstance(project.get('rows'), list)):
                    break
                for row in project['rows']:
                    if (not isinstance(row, dict) or not token(row.get('id'))
                            or not absolute_path(row.get('path')) or type(row.get('warning')) is not bool
                            or not token(row.get('label'), 4096)):
                        raise uncertain('Herdr Owner returned an invalid checkout')
                    rows.append((project['label'], row))
            else:
                if len({row['id'] for _, row in rows}) == len(rows):
                    return rows
        raise uncertain('Herdr Owner catalog could not be verified')

    def checkout(self, *, path=None, checkout=None):
        rows = [(label, row) for label, row in self.catalog()
                if row['id'] == checkout or row['path'] == path]
        if len(rows) != 1 or rows[0][1]['warning']:
            raise uncertain('Herdr could not verify a unique checkout')
        label, row = rows[0]
        return {'project': label, 'worktree': row['label'], 'path': row['path'], 'checkout': row['id']}


def worktree(path):
    try:
        source = Path(path).resolve(strict=True)
        if not source.is_dir():
            raise OSError
        repository = identity.git_location(source)
        if repository is None:
            return str(source), None, False
        root = identity.git(source, 'rev-parse', '--show-toplevel')
        git_dir = identity.git(source, 'rev-parse', '--absolute-git-dir')
        if root.returncode or git_dir.returncode:
            raise OSError
        checkout = Path(root.stdout.removesuffix('\n')).resolve(strict=True)
        checkout_git_dir = Path(git_dir.stdout.removesuffix('\n')).resolve(strict=True)
        return str(checkout), repository, checkout_git_dir != repository.path
    except (OSError, IdentityError) as error:
        raise LifecycleError('could not verify the local checkout directory') from error


def owner_fields(row, task):
    return dict(project=row['project'], task=task, role=row['role'], checkout=row['checkout'])


def request_grant(owner, op, row, task, request_id=None):
    if owner.target != row['target']:
        raise uncertain('the configured Herdr Owner is on a different target')
    fields = owner_fields(row, task)
    if 'grant' in row:
        fields['grant'] = row['grant']
    return owner.request(op, request_id, **fields)


def verify_grant(owner, row, task):
    result = request_grant(owner, 'occupancy', row, task)
    fields = owner_fields(row, task)
    del fields['checkout']
    if (result['ok'] is not True or result.get('state') != 'occupied'
            or result.get('grant') != row['grant'] or result.get('owner') != fields):
        raise uncertain('Herdr could not verify the recorded checkout grant')


def verify_claims(workspace, task):
    """Close preflight. Call under task_records before changing task state."""
    if 'pending' in workspace:
        raise uncertain('a checkout claim is pending reconciliation')
    if workspace['checkouts']:
        owner = Owner()
        for row in workspace['checkouts']:
            verify_grant(owner, row, task)


def release_claims(workspace, task):
    """Release matching grants after durable closure. Retry the same receipts on interruption."""
    if 'pending' in workspace:
        raise uncertain('a checkout claim is pending reconciliation')
    if workspace['checkouts']:
        owner = Owner()
        for row in workspace['checkouts']:
            release_id = uuid.uuid5(uuid.NAMESPACE_OID, 'hstack:release:' + row['grant']).hex
            result = request_grant(owner, 'release', row, task, release_id)
            if (result['ok'] is not True or result.get('state') != 'released'
                    or result.get('grant') != row['grant']):
                raise uncertain('Herdr could not confirm release of the recorded grant')


def binding(workspace, role):
    return next((row for row in workspace['checkouts'] if row['role'] == role), None)


def reconcile(folder, workspace, owner, task):
    intent = workspace['pending']
    # Read current occupancy before replaying the exact request. A read alone
    # cannot distinguish a successful replay from another request by this owner.
    current = request_grant(owner, 'occupancy', intent, task)
    if current['ok'] is not True or current.get('state') not in ('free', 'occupied'):
        raise uncertain('pending checkout claim could not be reconciled')
    result = request_grant(owner, 'claim', intent, task, intent['request'])
    if result.get('state') == 'conflict' and result['ok'] is False:
        del workspace['pending']
        if workspace['checkouts']:
            save_workspace(folder, workspace)
        else:
            os.unlink(WORKSPACE, dir_fd=folder)
        raise LifecycleError('checkout is already claimed by an active task')
    grant = result.get('grant')
    if result['ok'] is not True or result.get('state') != 'occupied' or not receipt(grant):
        raise uncertain('pending checkout claim could not be reconciled')
    row = {key: value for key, value in intent.items() if key != 'request'} | {'grant': grant}
    verify_grant(owner, row, task)
    location = owner.checkout(checkout=row['checkout'])
    if location['path'] != row['path']:
        raise uncertain('the selected checkout path changed during admission')
    workspace['checkouts'].append(row)
    del workspace['pending']
    save_workspace(folder, workspace)
    return row


def claim(folder, workspace, owner, task, role, project, path, *, initiating_lead=None):
    if project is None:
        raise LifecycleError('register the local project identity before claiming a checkout', 'needs_choice')
    if not token(task):
        raise LifecycleError('task key is invalid for a Herdr claim')
    if 'pending' in workspace:
        pending = workspace['pending']
        if (role, path) != (pending['role'], pending['path']):
            raise uncertain('another checkout request is pending reconciliation')
        return reconcile(folder, workspace, owner, task), True
    selected = owner.checkout(path=path)
    existing = next((row for row in workspace['checkouts']
                     if row['checkout'] == selected['checkout']), None)
    if existing:
        if existing['role'] != role:
            raise LifecycleError('checkout already has a different role on this task')
        verify_grant(owner, existing, task)
        return existing, False
    intent = dict(role=role, project=project, target=owner.target, checkout=selected['checkout'],
                  path=path, request=uuid.uuid4().hex)
    current = request_grant(owner, 'occupancy', intent, task)
    if current['ok'] is True and current.get('state') == 'occupied':
        raise LifecycleError('checkout is already claimed by an active task')
    if current['ok'] is not True or current.get('state') != 'free':
        raise uncertain('Herdr could not verify that the checkout is available')
    workspace['pending'] = intent
    if initiating_lead is not None and not any(workspace['lead'].values()):
        # Keep the initiating identity with the pending claim so replay cannot
        # substitute a caller's session after a lost reply.
        workspace['lead'] = initiating_lead
    save_workspace(folder, workspace)
    return reconcile(folder, workspace, owner, task), True


def outcome(message, *, changed=False, checkout=None, **data):
    if checkout is not None:
        data['checkout'] = {key: value for key, value in checkout.items() if key != 'grant'}
    return dict(outcome='completed' if changed else 'already_satisfied', message=message, **data)


def start(folder, project, task, stamp, workspace, path=None):
    lead = binding(workspace, 'lead')
    pending = workspace.get('pending')
    if lead:
        owner = Owner()
        verify_grant(owner, lead, task)
        location = owner.checkout(checkout=lead['checkout'])
        if location['path'] != lead['path']:
            raise uncertain('the recorded lead checkout path has changed')
        if path is not None and worktree(path)[0] != lead['path']:
            raise LifecycleError('task already has a different lead checkout')
        changed = mark_started(folder, stamp)
        return outcome('Task has a verified lead checkout.', changed=changed, checkout=lead)
    if pending:
        if path is not None and worktree(path)[0] != pending['path']:
            raise uncertain('another checkout request is pending reconciliation')
        lead = reconcile(folder, workspace, Owner(), task)
    else:
        checkout, repository, linked = worktree(path if path is not None else Path.cwd())
        owner = Owner() if (path is not None or linked) and owner_root() is not None else None
        if owner is not None and repository is not None:
            if path is None and not any(repository.matches(row) for row in project.get('bindings', [])):
                raise LifecycleError('select the lead checkout explicitly for this task', 'needs_choice')
            same_checkout = path is None or worktree(Path.cwd())[0] == checkout
            lead, _ = claim(folder, workspace, owner, task, 'lead', project.get('id'), checkout,
                            initiating_lead=current_lead() if same_checkout else None)
        elif owner is not None:
            owner.catalog()
    changed = mark_started(folder, stamp)
    if lead:
        return outcome('Task has a verified lead checkout.', changed=True, checkout=lead)
    message = 'Task is open for unbound work in the current environment.'
    if os.environ.get('HERDR_ENV') or os.environ.get('HC_TERMINAL_ID') or os.environ.get('HSTACK_OWNER'):
        message += (' Before managed delegation, confirm a Git checkout with the user and '
                    'repeat task start with --here in that checkout. Verify the returned checkout.')
    return outcome(message, changed=changed)


def attach(folder, project, task, workspace, path):
    lead = binding(workspace, 'lead')
    if lead is None:
        raise LifecycleError('select and verify the lead checkout before attaching another', 'needs_choice')
    if read_task(folder)[2][1] != 'doing':
        raise uncertain('finish starting the task before attaching another checkout')
    owner = Owner()
    verify_grant(owner, lead, task)
    checkout, repository, _ = worktree(path)
    if repository is None:
        raise LifecycleError('an attached checkout must be a Git worktree')
    attached, changed = claim(folder, workspace, owner, task, 'attached', project, checkout)
    return outcome('Attached checkout verified.', changed=changed, checkout=attached)


def resume(folder, task, stamp, workspace):
    lead = binding(workspace, 'lead')
    if lead is None and 'pending' not in workspace:
        if read_task(folder)[2][1] != 'doing':
            raise LifecycleError('start the task before resuming it', 'needs_choice')
        return outcome('Continue the unbound task in this conversation.')
    owner = Owner()
    if 'pending' in workspace:
        reconcile(folder, workspace, owner, task)
        lead = binding(workspace, 'lead')
    if owner.target != lead['target']:
        raise uncertain('the configured Herdr Owner is on a different target')
    location = owner.checkout(checkout=lead['checkout'])
    if location['path'] != lead['path']:
        raise uncertain('the recorded lead checkout path has changed')
    if read_task(folder)[2][1] == 'todo':
        verify_grant(owner, lead, task)
        mark_started(folder, stamp)

    # The launch service verifies the grant and handles in-flight receipts.
    # A separate occupancy lookup would reject an in-flight launch before it
    # could be reconciled.
    data = dict(target=owner.target, location=location, lead=workspace['lead'])
    try:
        result = request_grant(owner, 'task_resume', lead, task)
    except LifecycleError as error:
        return dict(outcome=error.outcome, message=str(error), **data)
    terminal = result.get('terminal')
    if (result['ok'] is True and result.get('fresh') is True
            and token(result.get('space')) and token(result.get('tab'))
            and token(terminal) and TERMINAL.fullmatch(terminal)):
        location.update(space=result['space'], tab=result['tab'], terminal=terminal)
        return outcome('Herdr verified a live lead terminal.', changed=result.get('existing') is not True, **data)
    return dict(outcome='uncertain', message='Herdr could not verify a live lead terminal.', **data)
