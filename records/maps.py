"""Project Map validation and revision-checked shared Markdown writes."""

import errno
import hashlib
import os
import posixpath
import re
import stat
import time
import uuid
from contextlib import ExitStack, contextmanager
from pathlib import PurePosixPath
from urllib.parse import unquote, urlsplit

if os.name == 'posix':
    import fcntl


class MapError(Exception):
    """A shared record could not be read or saved."""


class StaleRevision(MapError):
    def __init__(self, current):
        super().__init__('the revision is stale; reconcile with the current record and retry')
        self.current = current


SHARED_FILES = {'product.md', 'story-map.md', 'conventions.md'}
OVERVIEW = PurePosixPath('map/overview.md')
OVERVIEW_SECTIONS = ('Overview', 'Structure and Relationships', 'Navigation', 'Coverage')
MISSING = 'missing'


def record_path(name):
    parts = name.split('/')
    if any(part in ('', '.', '..') or part.startswith('.') for part in parts) or any(
            char in name for char in ('\\', ':', '\x00')):
        raise MapError('expected a project-relative shared Markdown path')
    if name not in SHARED_FILES and not (len(parts) > 1 and parts[0] == 'map' and name.endswith('.md')):
        raise MapError('expected product.md, story-map.md, conventions.md or a Markdown page under map/')
    return PurePosixPath(name)


@contextmanager
def directory(name, parent=None, create=False):
    if os.name != 'posix':
        raise MapError('shared record operations require a POSIX filesystem')
    if create:
        try:
            os.mkdir(name, dir_fd=parent)
        except FileExistsError:
            pass
    try:
        fd = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)
    except OSError as exc:
        if exc.errno in (errno.ELOOP, errno.ENOTDIR):
            raise MapError(f'{name} must be a directory without symbolic links') from exc
        raise
    try:
        yield fd
    finally:
        os.close(fd)


@contextmanager
def records_lock(store, *, timeout=5):
    """Serialize cooperating writers on the store directory, releasing on process exit."""
    with directory(store) as fd:
        deadline = time.monotonic() + timeout
        while True:
            try:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                break
            except BlockingIOError as exc:
                delay = deadline - time.monotonic()
                if delay <= 0:
                    raise MapError('records store is busy; retry the operation') from exc
                time.sleep(min(0.02, delay))
        yield fd


@contextmanager
def directories(fd, parts, *, create=False):
    with ExitStack() as opened:
        for part in parts:
            fd = opened.enter_context(directory(part, fd, create))
        yield fd


def snapshot(folder, name):
    try:
        fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=folder)
    except OSError as exc:
        if exc.errno == errno.ELOOP:
            raise MapError(f'{name} must be a regular file without symbolic links') from exc
        raise
    with os.fdopen(fd, 'rb') as file:
        mode = os.fstat(file.fileno()).st_mode
        if not stat.S_ISREG(mode):
            raise MapError(f'{name} must be a regular file')
        data = file.read()
    return {'text': decode(data, name), 'revision': hashlib.sha256(data).hexdigest()}, mode


def decode(data, name):
    try:
        return data.decode('utf-8')
    except UnicodeDecodeError as exc:
        raise MapError(f'{name} must be UTF-8 Markdown') from exc


def current_record(project, path):
    try:
        with directories(project, path.parts[:-1]) as folder:
            return snapshot(folder, path.name)
    except FileNotFoundError:
        return {'text': None, 'revision': MISSING}, None


def read_record(store, project, path):
    path = record_path(path)
    with directory(store) as store_fd, directory(project, store_fd) as project_fd:
        current, _ = current_record(project_fd, path)
        return current


def atomic_write(folder, name, data, mode):
    temp = f'.records-{uuid.uuid4().hex}.tmp'
    fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o666, dir_fd=folder)
    try:
        with os.fdopen(fd, 'wb') as file:
            if mode is not None:
                os.fchmod(file.fileno(), mode & 0o777)
            file.write(data)
            file.flush()
            os.fsync(file.fileno())
        if mode is None:
            # A concurrent, non-cooperating create cannot be overwritten.
            os.link(temp, name, src_dir_fd=folder, dst_dir_fd=folder, follow_symlinks=False)
        else:
            os.replace(temp, name, src_dir_fd=folder, dst_dir_fd=folder)
    finally:
        try:
            os.unlink(temp, dir_fd=folder)
        except FileNotFoundError:  # os.replace moved the temporary file
            pass


def write_record(store, project, path, revision, data, validate):
    path = record_path(path)
    if revision != MISSING and not re.fullmatch(r'[0-9a-f]{64}', revision):
        raise MapError('use the revision returned by records read')
    draft = decode(data, path)
    with records_lock(store) as store_fd, directory(project, store_fd) as project_fd:
        current, mode = current_record(project_fd, path)
        if revision != current['revision']:
            raise StaleRevision(current)
        issues = [] if path.parts[0] == 'map' else validate(path, draft)
        if not issues:
            issues = map_issues(project_fd, replacement=(path, draft), creating=mode is None)
        if issues:
            raise MapError('\n'.join(f'{file}: {message}' for file, message in issues))
        with directories(project_fd, path.parts[:-1], create=True) as folder:
            try:
                atomic_write(folder, path.name, data, mode)
            except FileExistsError as exc:
                raise StaleRevision(current_record(project_fd, path)[0]) from exc
    return {'text': draft, 'revision': hashlib.sha256(data).hexdigest()}


def map_pages(folder, parent, pages, issues, replaced):
    for name in sorted(os.listdir(folder)):
        if name.startswith('.'):
            continue
        path = parent / name
        try:
            mode = os.stat(name, dir_fd=folder, follow_symlinks=False).st_mode
            if stat.S_ISLNK(mode):
                issues.append((path, 'symbolic links are not allowed in map/'))
            elif stat.S_ISDIR(mode):
                with directory(name, folder) as child:
                    map_pages(child, path, pages, issues, replaced)
            elif name.endswith('.md') and path != replaced:
                pages[path] = snapshot(folder, name)[0]['text']
        except (MapError, OSError) as exc:
            issues.append((path, str(exc)))


def map_issues(project, replacement=None, creating=False, required=False):
    """Validate the current map with the proposed single-file replacement overlaid."""
    pages = {}
    issues = []
    replaced = replacement[0] if replacement else None
    map_draft = replaced is not None and replaced.parts[0] == 'map'
    try:
        with directory('map', project) as folder:
            map_pages(folder, PurePosixPath('map'), pages, issues, replaced)
    except FileNotFoundError:
        if not map_draft and not required:
            return issues
    except (MapError, OSError) as exc:
        return [(PurePosixPath('map'), str(exc))]
    if map_draft:
        pages[replaced] = replacement[1]
    documents = pages if replacement is None or map_draft else {**pages, replaced: replacement[1]}

    if OVERVIEW not in pages:
        issues.append((OVERVIEW, 'missing Project Map overview'))
    else:
        issues.extend((OVERVIEW, message) for message in overview_issues(pages[OVERVIEW]))

    edges = {}
    for path, page in pages.items():
        if not page.strip():
            issues.append((path, 'map page is empty'))
        edges[path] = set()
        for link, navigable in local_links(page):
            try:
                destination = link_destination(path, link)
                if destination is None:
                    continue
                target, fragment = destination
                check_reference(project, documents, target, fragment)
                if navigable and target in pages:
                    edges[path].add(target)
            except (MapError, OSError, ValueError) as exc:
                issues.append((path, f'link to {link!r}: {exc}'))

    pending = [OVERVIEW] if OVERVIEW in pages else []
    reached = set(pending)
    while pending:
        for target in edges[pending.pop()] - reached:
            reached.add(target)
            pending.append(target)
    # Adding a detail page and linking to it are two single-file saves.
    # Creation can leave that one page unpublished; ordinary lint cannot.
    unreachable = pages.keys() - reached
    if creating:
        unreachable.discard(replaced)
    issues.extend((path, 'unreachable from map/overview.md') for path in sorted(unreachable))
    return issues


def check_map(project, *, required=False):
    if not required and not os.path.lexists(os.path.join(project, 'map')):
        return []
    try:
        with directory(project) as fd:
            return map_issues(fd, required=required)
    except (MapError, OSError) as exc:
        return [(PurePosixPath('map'), str(exc))]


FENCE = re.compile(r'^ {0,3}(`{3,}|~{3,})(.*)$')
ATX_HEADING = re.compile(r'^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$')


def markdown_lines(text):
    """Leave only lines outside fenced examples and HTML comments."""
    fence = None
    for line in re.sub(r'<!--.*?(?:-->|\Z)', '', text, flags=re.S).splitlines():
        match = FENCE.match(line)
        if fence:
            if match and match[1].startswith(fence) and not match[2].strip():
                fence = None
        elif match:
            fence = match[1]
        else:
            yield line


def overview_issues(text):
    sections = {}
    section = None
    for line in markdown_lines(text):
        heading = ATX_HEADING.match(line)
        if heading and len(heading[1]) <= 2:
            section = heading[2] if len(heading[1]) == 2 else None
            if section in sections and section in OVERVIEW_SECTIONS:
                yield f'duplicate section "## {section}"'
        elif section is not None and not heading and line.strip():
            sections[section] = True
        if section is not None:
            sections.setdefault(section, False)
    for name in OVERVIEW_SECTIONS:
        if name not in sections:
            yield f'missing section "## {name}"'
        elif not sections[name]:
            yield f'empty section "## {name}"'


# A destination can contain spaces in angle brackets or balanced parentheses.
DESTINATION = r'<([^<>\n]*)>|((?:\\[()]|[^\s()<>]|\([^\s()<>]*\))*)'
LINK = re.compile(
    r'(?<!\\)\[((?:\\.|[^\[\]\\])*)\]'
    r'(?:\(\s*(?:' + DESTINATION + r')(?:\s+(?:"[^"]*"|\'[^\']*\'|\([^()]*\)))?\s*\)|\[([^\]]*)\])?'
)
DEFINITION = re.compile(r'^ {0,3}\[([^\]]+)\]:\s*(?:' + DESTINATION + r')(?:\s|$)')
INLINE_CODE = re.compile(r'(`+).*?(?<!`)\1(?!`)')


def local_links(text):
    definitions = {}
    lines = []
    for line in markdown_lines(text):
        if match := DEFINITION.match(line):
            definitions.setdefault(match[1].casefold(), match[2] if match[2] is not None else match[3])
        else:
            lines.append(INLINE_CODE.sub('', line))
    content = '\n'.join(lines)
    for match in LINK.finditer(content):
        label, angled, bare, reference = match.groups()
        destination = angled if angled is not None else bare
        if destination is None:
            destination = definitions.get((reference or label).casefold())
        if destination is not None:
            image = match.start() > 0 and content[match.start() - 1] == '!'
            yield re.sub(r'\\([()])', r'\1', destination), not image


def link_destination(source, link):
    url = urlsplit(link)
    if url.scheme or url.netloc:
        return None
    path = unquote(url.path, errors='strict')
    if path.startswith('/') or any(char in path for char in ('\\', ':', '\x00')):
        raise MapError('local references must stay in the project folder')
    target = posixpath.normpath(str(source.parent / path)) if path else str(source)
    if target == '..' or target.startswith('../'):
        raise MapError('local references must stay in the project folder')
    return PurePosixPath(target), unquote(url.fragment, errors='strict')


def check_reference(project, documents, target, fragment):
    if target in documents:
        text = documents[target]
    else:
        try:
            if not target.parts:  # a link to the project directory itself
                return
            with directories(project, target.parts[:-1]) as parent:
                mode = os.stat(target.name, dir_fd=parent, follow_symlinks=False).st_mode
                if stat.S_ISLNK(mode):
                    raise MapError('symbolic links are not allowed')
                if not (stat.S_ISREG(mode) or stat.S_ISDIR(mode)):
                    raise MapError('target must be a file or directory')
                text = snapshot(parent, target.name)[0]['text'] if (
                    fragment and target.suffix.lower() == '.md' and stat.S_ISREG(mode)) else None
        except FileNotFoundError as exc:
            raise MapError('target does not exist') from exc
    if fragment and text is not None and fragment not in markdown_anchors(text):
        raise MapError(f'anchor #{fragment} does not exist')


def markdown_anchors(text):
    anchors = set()
    lines = list(markdown_lines(text))
    for index, line in enumerate(lines):
        anchors.update(re.findall(r'<(?:a|[a-z][a-z0-9]*)\b[^>]*\b(?:id|name)=["\']([^"\']+)["\']', line))
        heading = ATX_HEADING.match(line)
        if heading:
            title = heading[2]
        elif index and re.fullmatch(r' {0,3}(?:=+|-+)\s*', line) and lines[index - 1].strip():
            title = lines[index - 1].strip()
        else:
            continue
        slug = re.sub(r'[^\w -]', '', title.lower()).replace(' ', '-')
        anchor = slug
        suffix = 0
        while anchor in anchors:
            suffix += 1
            anchor = f'{slug}-{suffix}'
        anchors.add(anchor)
    return anchors
