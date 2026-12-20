"""Resolve projects from metadata in the local records store."""
import json
import os
import re
import stat
import subprocess
import sys
import tempfile
import uuid
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlsplit

METADATA = 'project.json'
REMOTE = re.compile(r'[a-z0-9.-]+(?::[0-9]+)?/[A-Za-z0-9_./~-]+')


class IdentityError(Exception):
    pass


def records_root():
    return os.environ.get('HSTACK_RECORDS') or os.path.join(os.environ.get('XDG_DATA_HOME') or os.path.expanduser('~/.local/share'), 'hstack', 'projects')


def valid_key(key):
    return bool(key) and not key.startswith('.') and not any(c in key for c in '/\\\r\n\0')


@dataclass(frozen=True)
class Location:
    kind: str
    path: Path
    device: int
    inode: int

    @classmethod
    def at(cls, kind, path):
        info = path.stat()
        if not stat.S_ISDIR(info.st_mode):
            raise IdentityError('project location must be a directory')
        return cls(kind, path, info.st_dev, info.st_ino)

    def birth(self):
        seconds = getattr(self.path.stat(), 'st_birthtime', None)
        if seconds is not None:
            return str(seconds)
        if sys.platform.startswith('linux'):
            # Python's stat does not expose Linux birth time. GNU stat uses statx when available.
            try:
                result = subprocess.run(['stat', '-c', '%w', '--', str(self.path)],
                                        capture_output=True, text=True,
                                        env={**os.environ, 'LC_ALL': 'C', 'TZ': 'UTC'})
            except FileNotFoundError:
                return None
            if result.returncode == 0 and result.stdout.strip() not in ('', '-'):
                return result.stdout.strip()
        return None

    def binding(self):
        return {'kind': self.kind, 'device': self.device, 'inode': self.inode,
                'path': str(self.path), 'birth': self.birth()}

    def matches(self, binding):
        if (self.kind, self.device, self.inode) != (binding['kind'], binding['device'], binding['inode']):
            return False
        birth = self.birth()
        if birth is not None or binding['birth'] is not None:
            return birth == binding['birth']
        return str(self.path) == binding['path']


def read(path):
    """Read and validate one metadata file. A missing legacy file is allowed."""
    try:
        info = path.lstat()
    except FileNotFoundError:
        return None
    if not stat.S_ISREG(info.st_mode):
        raise IdentityError('project identity must be a regular file')
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
        if not isinstance(data, dict) or str(uuid.UUID(data.get('id', ''))) != data.get('id'):
            raise ValueError
        if data.get('onboarding', 'enabled') not in ('enabled', 'disabled'):
            raise ValueError
        if 'onboarding_only' in data and (
                data['onboarding_only'] is not True or data.get('onboarding') != 'disabled'):
            raise ValueError
        bindings = data.get('bindings', [])
        remotes = data.get('remotes', [])
        if not isinstance(bindings, list) or not isinstance(remotes, list):
            raise ValueError
        for remote in remotes:
            if not isinstance(remote, str) or not REMOTE.fullmatch(remote):
                raise ValueError
        for binding in bindings:
            if (not isinstance(binding, dict) or binding.get('kind') not in ('git', 'folder')
                    or not isinstance(binding.get('path'), str) or not Path(binding['path']).is_absolute()
                    or '\0' in binding['path'] or type(binding.get('device')) is not int
                    or type(binding.get('inode')) is not int
                    or 'birth' not in binding or (binding['birth'] is not None and not isinstance(binding['birth'], str))):
                raise ValueError
    except (ValueError, TypeError, AttributeError, UnicodeError):
        raise IdentityError('invalid project identity metadata') from None
    return data


def identity_only(project, data):
    return (data is not None and data.get('onboarding_only') is True
            and set(entry.name for entry in project.iterdir() if not entry.name.startswith('.')) == {METADATA})


def write_text(path, content):
    with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, prefix='.', delete=False) as f:
        temporary = Path(f.name)
        try:
            f.write(content)
            f.close()
            temporary.replace(path)
        finally:
            temporary.unlink(missing_ok=True)


def write(project, data):
    path = project / METADATA
    if read(path) != data:
        write_text(path, json.dumps(data, indent=2) + '\n')


@contextmanager
def store_lock(root):
    if os.name != 'posix':
        raise IdentityError('Run this project operation on the Mac or WSL Core host.')
    import fcntl
    # Lock the store directory itself so first registration and onboarding cannot race.
    root.mkdir(parents=True, exist_ok=True)
    fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        yield
    finally:
        os.close(fd)


def git(cwd, *args):
    # An inherited Git directory or config override describes another invocation.
    env = {key: value for key, value in os.environ.items() if not key.startswith('GIT_')}
    env.update(LC_ALL='C', GIT_CONFIG_NOSYSTEM='1', GIT_CONFIG_GLOBAL=os.devnull)
    return subprocess.run(['git', '-C', str(cwd), *args], capture_output=True,
                          text=True, errors='surrogateescape', env=env)


def git_location(cwd):
    try:
        result = git(cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir')
    except FileNotFoundError:
        return None
    if result.returncode:
        if 'not a git repository' in result.stderr:
            return None
        raise IdentityError('could not identify the local Git repository')
    common = Path(result.stdout.removesuffix('\n')).resolve(strict=True)
    return Location.at('git', common)


def remote_hint(value):
    if any(char.isspace() for char in value):
        return None
    if '://' in value:
        try:
            url = urlsplit(value)
            if url.scheme not in ('https', 'http', 'ssh', 'git') or not url.hostname:
                return None
            host, port, path = url.hostname, url.port, url.path
            if port and port != {'https': 443, 'http': 80, 'ssh': 22, 'git': 9418}[url.scheme]:
                host = f'{host}:{port}'
        except ValueError:
            return None
    else:
        match = re.fullmatch(r'(?:[^@/:\s]+@)?([a-zA-Z0-9.-]+):([^?#]+)(?:[?#].*)?', value)
        if not match:
            return None
        host, path = match.groups()
        if len(host) == 1 and path.startswith('/'):  # An absolute Windows path.
            return None
    hint = f"{host.lower()}/{path.strip('/').removesuffix('.git')}"
    return hint if REMOTE.fullmatch(hint) and not {'.', '..'}.intersection(hint.split('/')) else None


def remote_hints(cwd):
    result = git(cwd, 'config', '--local', '--no-includes', '-z', '--get-regexp', r'^remote\..*\.url$')
    if result.returncode not in (0, 1):
        raise IdentityError('could not read local Git remote hints')
    return {hint for entry in result.stdout.split('\0') if '\n' in entry
            if (hint := remote_hint(entry.split('\n', 1)[1])) is not None}


def identities(root):
    try:
        entries = list(root.iterdir())
    except FileNotFoundError:
        return {}
    projects = {}
    for folder in entries:
        if valid_key(folder.name) and not folder.is_symlink() and folder.is_dir():
            try:
                data = read(folder / METADATA)
            except (IdentityError, OSError):
                continue
            if data is not None:
                projects[folder.name] = data
    return projects


def require_unique(projects, key):
    project_id = projects[key]['id']
    if sum(data['id'] == project_id for data in projects.values()) != 1:
        raise IdentityError('multiple project records have the same ID')


def local_match(projects, location):
    matches = [key for key, data in projects.items()
               if any(location.matches(binding) for binding in data.get('bindings', []))]
    if len(matches) > 1:
        raise IdentityError('multiple project records match the current folder')
    if matches:
        require_unique(projects, matches[0])
        return matches[0]
    return None


def locations(cwd, repository):
    if repository is not None:
        yield repository
        # A previously bound plain folder can be initialized as a Git repo later.
        if repository.path.name == '.git':
            yield Location.at('folder', repository.path.parent)
    else:
        for path in (cwd, *cwd.parents):
            yield Location.at('folder', path)


def confirmed_owner(projects, cwd, repository):
    if any(data.get('bindings') for data in projects.values()):
        for location in locations(cwd, repository):
            if owner := local_match(projects, location):
                return owner
    return None


def resolve(root, cwd, registered=False):
    cwd = cwd.resolve(strict=True)
    repository = git_location(cwd)
    projects = identities(root)
    if key := confirmed_owner(projects, cwd, repository):
        return key
    if repository is not None and any(data.get('remotes') for data in projects.values()):
        hints = remote_hints(cwd)
        candidates = sorted(key for key, data in projects.items() if hints.intersection(data.get('remotes', [])))
        if candidates:
            raise IdentityError('confirm the current folder with records.py new-project <project> "<summary>" --here. Candidates: '
                                + ', '.join(repr(key) for key in candidates))
    key = repository.path.parent.name if repository is not None else cwd.name
    folder = root / key
    if not valid_key(key) or folder.is_symlink():
        raise IdentityError('no project matches the current folder')
    if folder.is_dir():
        data = read(folder / METADATA)
        if data is not None:
            require_unique(projects | {key: data}, key)
        if data is None or not data.get('bindings'):
            return key              # Preserve the address of an unbound legacy record.
    elif not registered and not folder.exists():
        return key                  # Preserve the suggested name returned by the legacy query.
    raise IdentityError('no project matches the current folder. Confirm it with records.py new-project <project> "<summary>" --here')


def context(root, cwd):
    cwd = cwd.resolve(strict=True)
    repository = git_location(cwd)
    location = repository or Location.at('folder', cwd)
    # A linked checkout sits outside its common Git directory; protect both.
    source = cwd
    if repository is not None:
        result = git(cwd, 'rev-parse', '--show-toplevel')
        if result.returncode:
            raise IdentityError('could not identify the local Git checkout')
        source = Path(result.stdout.removesuffix('\n')).resolve(strict=True)
    records = root.resolve()
    if (records.is_relative_to(source)
            or (repository is not None and records.is_relative_to(repository.path.parent))):
        raise IdentityError('the records store must be outside the project source')
    return cwd, repository, location


def bind(data, key, projects, cwd, repository, location):
    if repository is not None:
        existing = (local_match(projects, item) for item in locations(cwd, repository))
    else:
        existing = (local_match(projects, location),)
    if any(owner not in (None, key) for owner in existing):
        raise IdentityError('the current folder already belongs to another project')
    bindings = data.setdefault('bindings', [])
    for index, binding in enumerate(bindings):
        if location.matches(binding):
            bindings[index] = location.binding()
            break
    else:
        bindings.append(location.binding())
    if repository is not None:
        data['remotes'] = sorted(set(data.get('remotes', [])) | remote_hints(cwd))


def fresh():
    return {'id': str(uuid.uuid4())}
