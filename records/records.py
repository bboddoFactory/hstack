#!/usr/bin/env python3
"""Create, update, list and check hstack project records (definitions: records/*.md).

Usage:
  records.py new-project <project> "<summary>" [--here]
  records.py opt-out     <project>
  records.py new-task    <project> <work-name> "<title>"
  records.py start       <project> <work-name> [--here | --checkout <path>]
  records.py resume      <project> <work-name>
  records.py attach      <project> <work-name> <path | --here>
  records.py log         <project> <work-name> "<text>"
  records.py close       <project> <work-name> done|cancelled "<result>" (--preview | --confirm <confirmation>) --findings <JSON>
  records.py decide      <project> "<decision>"
  records.py list        [<project>] [--state todo|doing|done|cancelled]
  records.py lint        <project folder or record file> [...]
  records.py read        <project> <shared Markdown path>
  records.py write       <project> <shared Markdown path> --revision <revision>  (Markdown on stdin)
  records.py migrate     <project> [--dry-run]
  records.py migrate-product <project> [--dry-run]
  records.py story-select <project> <outcome> <work-name> "<title>"
  records.py resolve [--registered]
Records root: run records.py where. resolve prints the current folder's project name.
bin/hstack is the command in front of these operations.
lint prints one line per problem, "<path>: <problem>", and exits 2 if there is any.
Other commands exit 1 with a message on stderr and write nothing when they refuse.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import uuid
from datetime import datetime
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit
from zoneinfo import ZoneInfo

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import closure, identity, lifecycle, maps, stories, onboarding

PROBLEMS = []


def problem(path, text):
    PROBLEMS.append(f'{path}: {text}')


def front_matter(text):
    m = re.match(r'---\n(.*?)\n---\n', text, re.S)
    return (m.group(1), text[m.end():]) if m else (None, text)


def sections(body):
    return [m.group(1).strip() for m in re.finditer(r'^## (.+)$', body, re.M)]


def section_text(body, name):
    m = re.search(r'^## ' + re.escape(name) + r'\s*$(.*?)(?=^## |\Z)', body, re.M | re.S)
    return m.group(1) if m else ''


def normalize_newlines(text):
    return text.replace('\r\n', '\n').replace('\r', '\n')


def check_shared_file(path, check):
    path = Path(path)
    try:
        if os.name == 'posix':
            with maps.directory(path.parent) as folder:
                current, _ = maps.snapshot(folder, path.name)
            text = normalize_newlines(current['text'])
        else:  # Keep the legacy read-only lint available on native Windows.
            if path.is_symlink():
                raise maps.MapError('symbolic links are not allowed')
            text = path.read_text(encoding='utf-8')
        check(path, text)
    except (maps.MapError, OSError, UnicodeError) as exc:
        problem(path, str(exc))


LEGACY_PRODUCT_SECTIONS = ['Goal', 'Users and scenes', 'Principles', 'Not doing', 'Works now', 'Open questions']
PRODUCT_MAX = 6000
WORKS_NOW_LINE = re.compile(r'^- (?!\[\d{4}-\d{2}-\d{2}, (?:ran|read|read code|reasoned|user)\])\S.* — \[[^\]]+\]\(tasks/[^/()]+/task\.md\)$')
TASK_LINK = re.compile(r'\]\((tasks/[^)]+/task\.md)\)')


def check_product(project):
    path = os.path.join(project, 'product.md')
    if os.path.lexists(path):
        check_product_file(path)
    else:
        problem(path, 'missing (every project has one)')


def check_product_file(path):
    check_shared_file(path, check_product_text)


def check_product_text(path, text, report=problem):
    if len(text) > PRODUCT_MAX:
        report(path, f'{len(text)} characters, over {PRODUCT_MAX}; move details to task.md, history.md or conventions.md')
    head, body = front_matter(text)
    if head is None or not re.search(r'^summary:\s*\S', head, re.M):
        report(path, 'front matter needs a summary line')
    outline = stories.product_outline(body)
    found = [name for name, _ in outline]
    legacy = any(name in LEGACY_PRODUCT_SECTIONS and name != 'Principles' for name in found)
    expected = LEGACY_PRODUCT_SECTIONS if legacy else list(stories.PRODUCT_STRUCTURE)
    embedded = [name for name in found if name.casefold() in stories.EMBEDDED_STORY] if legacy else []
    for name in found:
        if name not in expected and name not in embedded:
            report(path, f'section "## {name}" is not in the template')
    for name in expected:
        if name not in found:
            report(path, f'section "## {name}" is missing')
    known = [name for name in found if name in expected]
    if known != [name for name in expected if name in known]:
        report(path, 'sections are out of order; expected ' + ', '.join(expected))
    if not legacy:
        headings = stories.product_headings(body)
        if not headings or headings[0][1] != '#':
            report(path, 'Product needs a level-one title before its sections')
        first_section = next((index for index, level, _ in headings if level == '##'), None)
        if any(level == '###' and (first_section is None or index < first_section)
               for index, level, _ in headings):
            report(path, 'Product subsections must be inside a level-two section')
        for section, subsections in outline:
            if section in stories.PRODUCT_STRUCTURE and tuple(subsections) != stories.PRODUCT_STRUCTURE[section]:
                report(path, f'under "## {section}", expected ' + ', '.join(
                    f'"### {name}"' for name in stories.PRODUCT_STRUCTURE[section]))
        for link, reference in maps.local_links(body):
            try:
                url = urlsplit(link)
            except ValueError:
                continue
            if reference and not (url.scheme or url.netloc) and os.path.normpath(unquote(url.path)) == 'story-map.md':
                report(path, 'Product cannot link to story-map.md')
                break
        return
    if len(embedded) > 1:
        report(path, 'legacy Product has more than one embedded Story Map')
    for line in section_text(body, 'Works now').splitlines():
        if line.startswith('- '):
            if not WORKS_NOW_LINE.fullmatch(line):
                report(path, f'Works now line needs a final link to tasks/<work-name>/task.md: {line[:60]}')
            else:
                link = list(TASK_LINK.finditer(line))[-1]
                if not os.path.isfile(os.path.join(os.path.dirname(path), link.group(1))):
                    report(path, f'Works now line links {link.group(1)}, which does not exist')


VERSION_LINE = re.compile(r'\d+\.\d+\.\d+\n?')


def check_hstack_version(project):
    path = os.path.join(project, 'hstack-version')
    if os.path.exists(path):
        check_hstack_version_file(path)
    else:
        problem(path, 'missing (every project has one)')


def check_hstack_version_file(path):
    if not VERSION_LINE.fullmatch(open(path, encoding='utf-8').read()):
        problem(path, 'must be one line MAJOR.MINOR.PATCH and nothing else')


HISTORY_LINE = re.compile(r'- \[\d{4}-\d{2}-\d{2} \d{2}:\d{2}\] (done|cancelled|decision): \S.*')


def check_history(project):
    path = os.path.join(project, 'history.md')
    if os.path.exists(path):  # created when the first work item ends
        check_history_file(path)


def check_history_file(path):
    project = os.path.dirname(path)
    for n, line in enumerate(open(path, encoding='utf-8').read().splitlines(), 1):
        if not line.strip():
            continue
        m = HISTORY_LINE.fullmatch(line)
        if not m:
            problem(path, f'line {n} is not "- [YYYY-MM-DD HH:MM] done|cancelled|decision: ...": {line[:60]}')
            continue
        if m.group(1) in ('done', 'cancelled'):
            link = TASK_LINK.search(line)
            if not link:
                problem(path, f'line {n} ({m.group(1)}) needs a link to tasks/<work-name>/task.md')
            elif not os.path.exists(os.path.join(project, link.group(1))):
                problem(path, f'line {n} links {link.group(1)}, which does not exist')


CONVENTIONS_MAX = 8000


def check_conventions(project):
    path = os.path.join(project, 'conventions.md')
    if os.path.lexists(path):  # created when the first confirmed standard appears
        check_conventions_file(path)


def check_conventions_file(path):
    check_shared_file(path, check_conventions_text)


def check_conventions_text(path, text, report=problem):
    if len(text) > CONVENTIONS_MAX:
        report(path, f'{len(text)} characters, over {CONVENTIONS_MAX}')
    if not re.match(r'# Conventions: \S', text):
        report(path, 'first line must be the title "# Conventions: <project>"')
    for n, line in enumerate(text.splitlines(), 1):
        if line.startswith('- ') and not ('Why:' in line and 'Source:' in line):
            report(path, f'line {n} needs "Why:" and "Source:": {line[:60]}')


def check_story_map_text(path, text, report=problem):
    try:
        with maps.directory(Path(path).parent) as folder:
            rows, issues = stories.story_issues(folder, text)
            if not issues and (pending := stories.pending_selection(folder)):
                stories.pending_row(folder, rows, pending)
        for issue in issues:
            report(path, issue)
    except (maps.MapError, OSError) as exc:
        report(path, str(exc))


def check_story_map_file(path):
    check_shared_file(path, check_story_map_text)


def check_story_map(project):
    path = Path(project) / 'story-map.md'
    if os.path.lexists(path):
        check_story_map_file(path)


TASK_SECTIONS = ['Why', 'Spec', 'Candidate means', 'Decided', 'Results and open']
TASK_STATES = ('todo', 'doing', 'done', 'cancelled')
TASK_MAX = 10000
DATE_IN_HEADING = re.compile(r'\d{4}-\d{2}-\d{2}|\b\d{2}-\d{2}\b')
TASK_FOLDER_NAMES = {'task.md', 'log.md', 'layers.md', 'pages', 'files', lifecycle.WORKSPACE, closure.FILENAME}
WORK_TOP_PROBLEM = 'not an allowed name at the top of a work item; put it in files/ (or pages/ for browser pages)'
# breaktest: folders written before the red team got its name; kept readable until each project migrates.
QUESTION_KINDS = {'research', 'design', 'redteam', 'breaktest', 'impl', 'review', 'eval'}
TOPIC_NAME = re.compile(r'[a-z0-9]+(?:-[a-z0-9]+)*')
REPORT_NAME = re.compile(r'[a-z0-9]+(?:-[0-9]+)?\.md')


def check_question_kind(path):
    if not os.path.isdir(path):
        problem(path, 'must be a folder containing topic folders')
        return
    for topic in sorted(os.listdir(path)):
        topic_path = os.path.join(path, topic)
        if not TOPIC_NAME.fullmatch(topic) or not os.path.isdir(topic_path):
            problem(topic_path, 'must be a topic folder named in English kebab-case')
            continue
        for name in sorted(os.listdir(topic_path)):
            entry = os.path.join(topic_path, name)
            if name.startswith('.'):
                continue
            if os.path.isfile(entry) and REPORT_NAME.fullmatch(name):
                continue
            problem(entry, 'not an allowed file in a question folder')


def check_task_file(path):
    text = open(path, encoding='utf-8').read()
    if len(text) > TASK_MAX:
        problem(path, f'{len(text)} characters, over {TASK_MAX}; move reports to their own files')
    _, body = front_matter(text)
    check_close_file(path, text)
    if not re.match(r'\s*# \S', body):
        problem(path, 'needs a title line "# <name>" right after the front matter')
    found = sections(body)
    for name in found:
        if DATE_IN_HEADING.search(name):
            problem(path, f'section "## {name}" has a date; dates belong in log.md')
        elif name not in TASK_SECTIONS:
            problem(path, f'section "## {name}" is not in the template')
    known = [n for n in found if n in TASK_SECTIONS]
    if known != [n for n in TASK_SECTIONS if n in known]:
        problem(path, 'sections are out of order; expected ' + ', '.join(TASK_SECTIONS))


def check_close_file(path, task_text=None):
    path = Path(path).absolute()
    try:
        header = None if task_text is None else closure.task_header(task_text)
        closure.lint_pair(path, header)
    except (closure.CloseError, identity.IdentityError, maps.MapError, OSError) as exc:
        problem(path, str(exc))


LOG_LINE = re.compile(r'- \[\d{4}-\d{2}-\d{2} \d{2}:\d{2}\] \S.*')


def check_work_log(path):
    for n, line in enumerate(open(path, encoding='utf-8').read().splitlines(), 1):
        if line.strip() and not LOG_LINE.fullmatch(line):
            problem(path, f'line {n} must start with "- [YYYY-MM-DD HH:MM] ": {line[:60]}')


LAYERS_HEADER = '| # | Layer | Done when | State |'


def check_layers(path):
    text = open(path, encoding='utf-8').read()
    if not re.match(r'# Layers: \S', text):
        problem(path, 'first line must be the title "# Layers: <work-name>"')
    if LAYERS_HEADER not in text.splitlines():
        problem(path, f'needs the table header line "{LAYERS_HEADER}"')


def check_workspace_file(path):
    try:
        lifecycle.check_workspace(Path(path))
    except (lifecycle.LifecycleError, identity.IdentityError, maps.MapError, OSError) as error:
        problem(path, str(error))


def check_tasks(project):
    root = os.path.join(project, 'tasks')
    if not os.path.isdir(root):
        return
    for work in sorted(os.listdir(root)):
        folder = os.path.join(root, work)
        if not os.path.isdir(folder) or work.startswith('.'):
            continue
        layers = os.path.join(folder, 'layers.md')
        if os.path.exists(layers):
            check_layers(layers)
        log = os.path.join(folder, 'log.md')
        if os.path.exists(log):
            check_work_log(log)
        task = os.path.join(folder, 'task.md')
        if os.path.exists(task):
            check_task_file(task)
        else:
            problem(task, 'missing (every work item folder has one)')
        workspace = os.path.join(folder, lifecycle.WORKSPACE)
        if os.path.lexists(workspace):
            check_workspace_file(workspace)
        for name in sorted(os.listdir(folder)):
            if name.startswith('.') or name in TASK_FOLDER_NAMES:
                continue
            if name in QUESTION_KINDS:
                check_question_kind(os.path.join(folder, name))
                continue
            problem(os.path.join(folder, name), WORK_TOP_PROBLEM)


INTERACTION_PLANES = {'structure.md': 'Structure', 'skeleton.md': 'Skeleton', 'surface.md': 'Surface'}
PLANE_SECTIONS = ['Rules', 'Once used', 'Open problems']
TOUCHPOINT_SECTIONS = ['Purpose', 'Contains / Leaves out', 'Paths and states', 'Arrangement', 'Exceptions', 'Sources']
INTERACTION_INDEX_HEADER = '| File | Holds | Read when |'
TOKENS_HEADER = '| Token | Role | Value | Why | Source |'
TOUCHPOINT_STATES = ('ideal', 'loading', 'empty', 'error', 'partial')


def interaction_entries(folder):
    for path in sorted(folder.iterdir()):
        if path.name.startswith('.'):
            continue
        if path.name == 'touchpoints' and path.is_dir():
            yield from (entry for entry in sorted(path.iterdir()) if not entry.name.startswith('.'))
        else:
            yield path


def allowed_interaction_file(path, folder):
    if path.parent == folder:
        return path.name == 'README.md' or path.name in INTERACTION_PLANES
    return path.parent == folder / 'touchpoints' and path.suffix == '.md'


def check_interaction_index(path, text):
    if INTERACTION_INDEX_HEADER not in text.splitlines():
        problem(path, f'needs the table header line "{INTERACTION_INDEX_HEADER}"')
    listed = {cell.strip().strip('`') for cell in re.findall(r'^\|([^|\n]+)\|', text, re.M)}
    listed = {name for name in listed if name != 'File' and not re.fullmatch(r':?-+:?', name)}
    folder = path.parent
    expected = {entry.relative_to(folder).as_posix() for entry in interaction_entries(folder)
                if entry != path and entry.is_file() and allowed_interaction_file(entry, folder)}
    for name in sorted(expected - listed):
        problem(path, f'index is missing {name}')
    for name in sorted(listed - expected - {'README.md'}):
        problem(path, f'index lists {name}, which is not an existing interaction record')


def check_interaction_plane(path, text, project):
    title = INTERACTION_PLANES[path.name]
    if not re.match(rf'# {title}: \S', text):
        problem(path, f'first line must be the title "# {title}: <project>"')
    allowed = ['Base style', 'Tokens', *PLANE_SECTIONS] if path.name == 'surface.md' else PLANE_SECTIONS
    found = sections(text)
    if found != [name for name in allowed if name in found]:
        problem(path, 'sections must follow this order: ' + ', '.join(allowed))
    if 'Tokens' in found and TOKENS_HEADER not in section_text(text, 'Tokens').splitlines():
        problem(path, f'Tokens needs the table header line "{TOKENS_HEADER}"')

    for section in ('Rules', 'Once used'):
        for line in section_text(text, section).splitlines():
            line = line.strip()
            if line and not re.match(r'- \S.*\sWhy: \S.*\sSource: \S', line):
                problem(path, f'{section} line needs "Why:" and "Source:": {line[:60]}')
    for line in section_text(text, 'Open problems').splitlines():
        line = line.strip()
        if not line or re.match(r'- \[open\] \S', line):
            continue
        fixing = re.match(r'- \[fixing: tasks/([^/\]]+)\] \S', line)
        if not fixing or not NAME.fullmatch(fixing[1]):
            problem(path, f'Open problems line needs "[open]" or "[fixing: tasks/<work>]": {line[:60]}')
        elif not (project / 'tasks' / fixing[1] / 'task.md').is_file():
            problem(path, f'Open problems refers to tasks/{fixing[1]}, which does not exist')


def check_touchpoint(path, text):
    if sections(text) != TOUCHPOINT_SECTIONS:
        problem(path, 'sections must appear in this order: ' + ', '.join(TOUCHPOINT_SECTIONS))
    purpose = section_text(text, 'Purpose').split()
    if len(purpose) < 2 or purpose[-1] not in ('seen', 'expected'):
        problem(path, 'Purpose must end with "seen" or "expected"')
    states = section_text(text, 'Paths and states')
    for state in TOUCHPOINT_STATES:
        if not re.search(rf'^\|[ \t]*{state}[ \t]*\|[^\n]*\|[^\n]*\|[ \t]*$', states, re.M):
            problem(path, f'Paths and states is missing the "{state}" row')
    for line in section_text(text, 'Sources').splitlines():
        line = line.strip()
        if line and not re.fullmatch(r'- \[[^\]]+\]\([^)]+\)', line):
            problem(path, f'Sources line must be a Markdown link: {line[:60]}')


def check_interaction_file(path, folder):
    if not path.is_file() or not allowed_interaction_file(path, folder):
        problem(path, 'not an allowed file in interaction/')
        return
    try:
        text = path.read_text(encoding='utf-8')
    except (OSError, UnicodeError) as error:
        problem(path, f'cannot read interaction record: {error}')
        return
    if not text.strip():
        problem(path, 'interaction record is empty')
    elif path == folder / 'README.md':
        check_interaction_index(path, text)
    elif path.parent == folder:
        check_interaction_plane(path, text, folder.parent)
    else:
        check_touchpoint(path, text)


def check_interaction(project):
    folder = Path(project) / 'interaction'
    if not folder.exists():
        return
    if not folder.is_dir():
        problem(folder, 'must be a folder')
        return
    entries = list(interaction_entries(folder))
    index = folder / 'README.md'
    if entries and index not in entries:
        problem(index, 'missing interaction index')
    for path in entries:
        check_interaction_file(path, folder)


def interaction_folder(path):
    for folder in path.parents:
        if folder.name == 'interaction' and (folder.parent / 'product.md').is_file():
            return folder

    # A file may be linted before the surrounding project files exist.
    parent = path.parent
    folder = parent.parent if parent.name == 'touchpoints' else parent
    if folder.name != 'interaction':
        return None
    # A project or work item can itself be named interaction.
    if (folder / 'product.md').is_file() or folder.parent.name == 'tasks':
        return None
    return folder


def work_item_folder(path):
    for folder in path.parents:
        if folder.parent.name == 'tasks' and (folder.parent.parent / 'product.md').is_file():
            return folder


PROJECT_NAMES = {'product.md', 'hstack-version', 'history.md', 'conventions.md', 'interaction', 'tasks',
                 identity.METADATA, 'map', 'story-map.md'}


def check_project_top(project):
    for name in sorted(os.listdir(project)):
        if name.startswith('.') or name in PROJECT_NAMES:
            continue
        problem(os.path.join(project, name), 'not an allowed name at the top of a project folder (records/project.md)')


def check_identity_file(path):
    try:
        return identity.read(Path(path))
    except (identity.IdentityError, OSError) as error:
        problem(path, str(error))
        return None


FILE_CHECKS = {'product.md': check_product_file, 'hstack-version': check_hstack_version_file,
               'history.md': check_history_file, 'conventions.md': check_conventions_file,
               'story-map.md': check_story_map_file, 'task.md': check_task_file, 'log.md': check_work_log,
               'layers.md': check_layers, identity.METADATA: check_identity_file,
               lifecycle.WORKSPACE: check_workspace_file, closure.FILENAME: check_close_file}
CHECKS = [check_project_top, check_product, check_hstack_version, check_history, check_conventions,
          check_story_map, check_interaction, check_tasks]


def map_project(path):
    for folder in (path, *path.parents):
        if folder.name == 'map' and (folder.parent / 'product.md').is_file():
            return folder.parent


def check_deleted(project, targets):
    task_targets = set()
    for path in targets:
        parts = path.relative_to(project).parts
        if parts in (('product.md',), ('hstack-version',)):
            if not path.exists() and not identity.identity_only(
                    project, check_identity_file(project / identity.METADATA)):
                problem(path, 'missing (every project has one)')
        elif parts == (identity.METADATA,) and not path.exists():
            problem(path, 'project identity was removed')
        elif parts == ('interaction', 'README.md') and not path.exists():
            folder = path.parent
            if folder.is_dir() and not folder.is_symlink() and any(interaction_entries(folder)):
                problem(path, 'missing interaction index')
        elif parts == ('tasks',) or len(parts) == 2 and parts[0] == 'tasks':
            task_targets.add(path)
        elif len(parts) == 3 and parts[0] == 'tasks' and path.name == closure.FILENAME and not path.exists():
            if (path.parent / 'task.md').is_file():
                check_close_file(path)
        elif len(parts) == 3 and parts[0] == 'tasks' and path.name == 'task.md' and not path.exists():
            if path.parent.is_dir():
                problem(path, 'missing (every work item folder has one)')
            task_targets.add(path)

    if not task_targets:
        return
    for name in ('product.md', 'history.md', 'story-map.md'):
        record = project / name
        if record.is_symlink() or not record.is_file():
            continue
        text = record.read_text(encoding='utf-8')
        if name == 'product.md':
            _, body = front_matter(text)
            text = section_text(body, 'Works now')
        links = ({str(link) for row in stories.story_rows(text)[0] for link in row.links}
                 if name == 'story-map.md' else set(TASK_LINK.findall(text)))
        for link in sorted(links):
            task = project / link
            if task_targets & {task, task.parent, task.parent.parent} and not task.exists():
                problem(record, f'links {link}, which does not exist')


def lint(targets, deleted_project=None, deleted_targets=()):
    interaction_indexes = set()
    question_folders = set()
    map_projects = {}
    for target in targets:
        path = Path(os.path.abspath(target))
        project = map_project(path)
        if project is not None:
            map_projects[project] = True
            if path != project / 'map' and not os.path.lexists(path):
                problem(path, 'map path does not exist')
            continue
        if os.path.isdir(target):
            data = check_identity_file(Path(target) / identity.METADATA)
            if identity.identity_only(Path(target), data):
                continue
            for check in CHECKS:
                check(target)
            map_projects.setdefault(path, False)
            continue
        folder = interaction_folder(path)
        work = work_item_folder(path)
        if folder is not None:
            index = folder / 'README.md'
            interaction_indexes.add(index)
            if path != index:
                check_interaction_file(path, folder)
        elif work is not None and path.parent != work:  # inside a folder of a work item: judge that folder as check_tasks does
            top = work / path.relative_to(work).parts[0]
            if top.name in QUESTION_KINDS:
                question_folders.add(top)
            elif top.name not in TASK_FOLDER_NAMES and not top.name.startswith('.'):
                problem(str(top), WORK_TOP_PROBLEM)
        elif work is not None and (path.name not in FILE_CHECKS or path.name == identity.METADATA):
            problem(target, WORK_TOP_PROBLEM)
        elif path.name in FILE_CHECKS:
            FILE_CHECKS[path.name](target)
        else:
            problem(target, 'not a project folder or a known record file')
    for kind in sorted(question_folders):
        check_question_kind(str(kind))
    for index in sorted(interaction_indexes):
        if index.exists():
            check_interaction_file(index, index.parent)
        else:
            problem(index, 'missing interaction index')
    if deleted_project is not None:
        check_deleted(deleted_project, deleted_targets)
    for project, required in sorted(map_projects.items()):
        for path, message in maps.check_map(project, required=required):
            problem(project / path, message)
    for p in PROBLEMS:
        print(p)
    return 2 if PROBLEMS else 0


# ---- commands that write records ----

class Refuse(Exception):
    pass


NAME = re.compile(r'[a-z0-9]+(-[a-z0-9]+)*')
def product_template(summary_line, title, goal=''):
    return f'---\n{summary_line}\n---\n\n# {title}' + stories.product_template({'Goal': goal})


def root():
    return os.environ.get('HSTACK_RECORDS') or os.path.join(os.environ.get('XDG_DATA_HOME') or os.path.expanduser('~/.local/share'), 'hstack', 'projects')


ROOT_GITIGNORE = """\
# Raw agent and tool output, and heavy files, stay on this computer (records/task.md)
.raw/
.DS_Store
node_modules/
__pycache__/
*.pyc
*.png
*.jpg
*.jpeg
*.webp
*.gif
*.mp4
*.webm
*.pdf
*.jsonl
"""


def ensure_root():
    path = Path(root())
    path.mkdir(parents=True, exist_ok=True)
    result = subprocess.run(['git', '-C', path, 'rev-parse', '--is-inside-work-tree'], capture_output=True, text=True)
    if result.returncode or result.stdout.strip() != 'true':
        try:
            with (path / '.gitignore').open('x', encoding='utf-8') as ignore:
                ignore.write(ROOT_GITIGNORE)
        except FileExistsError:
            pass
        subprocess.run(['git', '-C', path, 'init', '-q'], check=True)


def now():
    return datetime.now(ZoneInfo('Asia/Seoul')).strftime('%Y-%m-%d %H:%M')


def one_line(text):
    if '\n' in text or '\r' in text or not text.strip():
        raise Refuse('text must be one non-empty line')
    return text.strip()


def kebab(name):
    if not NAME.fullmatch(name):
        raise Refuse(f'"{name}" is not English kebab-case (lowercase letters, digits, single hyphens)')
    return name


def project_name(name):
    if not name or name in ('.', '..') or '/' in name:
        raise Refuse('project name must be a single non-empty folder name')
    return name


def project_dir(project):
    path = os.path.join(root(), project_name(project))
    if not os.path.isdir(path):
        raise Refuse(f'project "{project}" does not exist')
    return path


def shared_record_project(project):
    project = project_name(project)
    if any(char in project for char in ('\\', ':', '\x00')):
        raise Refuse('project name must be a single non-empty folder name')
    return project


def read_record(project, path):
    print(json.dumps(maps.read_record(root(), shared_record_project(project), path)))


SHARED_CHECKS = {'product.md': check_product_text, 'conventions.md': check_conventions_text,
                 'story-map.md': check_story_map_text}


def write_record(project, path, option, revision):
    if option != '--revision':
        raise Refuse('records write requires --revision <revision>')
    project = shared_record_project(project)

    def validate(record, draft):
        issues = []
        SHARED_CHECKS[record.name](Path(root(), project, record), normalize_newlines(draft),
                                   lambda file, message: issues.append((file, message)))
        return issues

    print(json.dumps(maps.write_record(root(), project, path, revision, sys.stdin.buffer.read(), validate)))


def task_dir(project, work):
    # an existing item keeps the folder name migration gave it; a name for a new item is checked by new_task
    existing = os.path.join(project_dir(project), 'tasks', work)
    path = existing if os.sep not in work and work not in ('.', '..') and os.path.isfile(os.path.join(existing, 'task.md')) else os.path.join(project_dir(project), 'tasks', kebab(work))
    if not os.path.isfile(os.path.join(path, 'task.md')):
        raise Refuse(f'work item "{work}" does not exist in "{project}"')
    return path


def append(path, line):
    with open(path, 'a', encoding='utf-8') as f:
        f.write(line + '\n')


def project_identity(project):
    if project.is_symlink() or (project.exists() and not project.is_dir()):
        raise Refuse('project records must be a directory inside the records store')
    return identity.read(project / identity.METADATA)


def new_project(project, summary, *options):
    if options not in ((), ('--here',)):
        raise Refuse('new-project takes a project, a summary and optional --here')
    summary = one_line(summary)
    if not identity.valid_key(project):
        raise Refuse('project name must be a single non-hidden folder name')
    store = Path(root())
    path = store / project
    context = identity.context(store, Path.cwd()) if options else None
    with identity.store_lock(store):
        previous = project_identity(path)
        onboarding_only = previous and previous.get('onboarding_only')
        if path.exists() and not onboarding_only and not options:
            raise Refuse(f'project "{project}" already exists')
        data = previous or identity.fresh()
        projects = identity.identities(store)
        if previous:
            identity.require_unique(projects | {project: previous}, project)
        if context is not None:
            identity.bind(data, project, projects, *context)
        if path.exists() and not onboarding_only:
            if not (path / 'product.md').is_file():
                raise Refuse(f'project "{project}" is missing product.md')
            identity.write(path, data)
            print(f'bound {path}')
            return
        ensure_root()
        if onboarding_only:
            # Existing files can be present after an interrupted upgrade. Preserve them on retry.
            write_project_files(path, summary)
            del data['onboarding_only']
            identity.write(path, data)
        else:
            with tempfile.TemporaryDirectory(dir=store, prefix='.') as temporary:
                staging = Path(temporary)
                write_project_files(staging, summary)
                identity.write(staging, data)
                staging.rename(path)
    print(f'created {path}')


def write_project_files(path, summary):
    plugin = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '.claude-plugin', 'plugin.json')
    with open(plugin, encoding='utf-8') as metadata:
        version = json.load(metadata)['version']
    product = product_template(summary_line=f'summary: {json.dumps(summary, ensure_ascii=False)}', title='Product')
    for name, content in [('hstack-version', version + '\n'), ('product.md', product)]:
        target = path / name
        if not os.path.lexists(target):
            identity.write_text(target, content)
        elif target.is_symlink() or not target.is_file():
            raise Refuse(f'{name} must be a regular file')


def opt_out(project):
    if not identity.valid_key(project):
        raise Refuse('project name must be a single non-hidden folder name')
    store = Path(root())
    path = store / project
    cwd, repository, location = identity.context(store, Path.cwd())
    with identity.store_lock(store):
        previous = project_identity(path)
        data = previous or identity.fresh()
        projects = identity.identities(store)
        if previous:
            identity.require_unique(projects | {project: previous}, project)
        if data.get('bindings'):
            if identity.confirmed_owner(projects, cwd, repository) != project:
                raise Refuse(f'confirm the current folder for "{project}" with project register --here')
        else:
            identity.bind(data, project, projects, cwd, repository, location)
        data['onboarding'] = 'disabled'
        if not path.exists():
            data['onboarding_only'] = True
            with tempfile.TemporaryDirectory(dir=store, prefix='.') as temporary:
                staging = Path(temporary)
                identity.write(staging, data)
                staging.rename(path)
        else:
            identity.write(path, data)
    print(f'onboarding disabled for {project}')


def new_task(project, work, title):
    project, work, title = shared_record_project(project), kebab(work), one_line(title)
    path = project_dir(project)
    with maps.records_lock(root()) as store, maps.directory(project, store) as folder:
        pending = stories.pending_selection(folder)
        if pending and pending['work'] == work:
            raise Refuse('task name is reserved by a pending Story Map selection; repeat story select')
        if stories.occupied(folder, work):
            raise Refuse(f'work item "{work}" already exists in "{project}"')
        create_task(folder, work, title)
    print(f'created {os.path.join(path, "tasks", work)}')


def create_task(project, work, title):
    """Publish task.md and log.md together while the records lock is held."""
    with maps.directory('tasks', project, create=True) as tasks:
        stage = f'.task-{uuid.uuid4().hex}'
        os.mkdir(stage, dir_fd=tasks)
        try:
            with maps.directory(stage, tasks) as folder:
                task = f'---\nstate: todo\n{closure.REVIEW_REQUIRED}\n---\n\n# {title}\n\n## Why\n\n## Spec\n'
                maps.atomic_write(folder, 'task.md', task.encode(), None)
                maps.atomic_write(folder, 'log.md', f'- [{now()}] created\n'.encode(), None)
                os.rename(stage, work, src_dir_fd=tasks, dst_dir_fd=tasks)
        finally:
            try:
                with maps.directory(stage, tasks) as folder:
                    for name in os.listdir(folder):
                        os.unlink(name, dir_fd=folder)
                os.rmdir(stage, dir_fd=tasks)
            except FileNotFoundError:
                pass


def story_select(project, outcome, work, title):
    project, work = shared_record_project(project), kebab(work)
    outcome, title = one_line(outcome), one_line(title)
    if any(value.splitlines() != [value] or '\x00' in value for value in (outcome, title)):
        raise Refuse('outcome and title must each be one non-empty line')
    with maps.records_lock(root()) as store, maps.directory(project, store) as folder:
        print(json.dumps(stories.select(folder, outcome, work, title, create_task), ensure_ascii=False))


def migrate_product(project, *options):
    if options not in ((), ('--dry-run',)):
        raise Refuse('migrate-product takes one project and optional --dry-run')
    project = shared_record_project(project)
    product_path = PurePosixPath('product.md')
    with maps.records_lock(root()) as store, maps.directory(project, store) as folder:
        product, product_mode = maps.current_record(folder, product_path)
        if product_mode is None:
            raise Refuse('product.md does not exist')
        text = product['text']
        current_outline = [(name, list(subsections)) for name, subsections in stories.PRODUCT_STRUCTURE.items()]
        if stories.product_outline(text) == current_outline:
            updated, draft, findings = text, None, []
            story, story_mode = {'text': None}, None
        else:
            story, story_mode = maps.current_record(folder, stories.STORY)
            updated, draft, findings = stories.old_product_plan(text, story['text'])
        issues = []
        check_product_text(product_path, updated.replace('\r\n', '\n'), lambda _, message: issues.append(message))
        if draft is not None:
            _, story_issues = stories.story_issues(folder, draft)
            issues.extend(story_issues)
        if issues:
            raise Refuse('; '.join(issues))
        result = {'status': 'already-current', 'findings': findings}
        if updated != text:
            result['status'] = 'would-migrate' if options else 'migrated'
        if any(finding['status'] == 'needs-review' for finding in findings):
            result['status'] = 'needs-review'
        elif updated != text and not options:
            if draft is not None and draft != story['text']:
                maps.atomic_write(folder, stories.STORY.name, draft.encode(), story_mode)
            if draft is not None and maps.current_record(folder, stories.STORY)[0]['text'] != draft:
                raise Refuse('standalone Story Map changed during migration; review both records')
            if maps.current_record(folder, product_path)[0]['revision'] != product['revision']:
                raise Refuse('Product changed during migration; review both records')
            maps.atomic_write(folder, product_path.name, updated.encode(), product_mode)
        print(json.dumps(result, ensure_ascii=False))
    return 1 if result['status'] == 'needs-review' and not options else 0


def log(project, work, text):
    folder = task_dir(project, work)
    with lifecycle.task_records(root(), project, work):
        append(os.path.join(folder, 'log.md'), f'- [{now()}] {one_line(text)}')


def close(project, work, outcome, result, *options):
    preview = closure.close(root(), project, work, outcome, result, options, now)
    if preview is not None:
        print(json.dumps(preview))


def task_lifecycle(cmd, args):
    try:
        if len(args) < 2:
            raise Refuse(f'{cmd} needs a project and task')
        project, task, *options = args
        path = None
        if cmd in ('start', 'attach') and options == ['--here']:
            path = Path.cwd()
        elif cmd == 'start' and len(options) == 2 and options[0] == '--checkout' and options[1]:
            path = options[1]
        elif cmd == 'attach' and len(options) == 1 and options[0] and not options[0].startswith('-'):
            path = options[0]
        elif options or cmd == 'attach':
            raise Refuse(f'wrong arguments for {cmd}; see usage')
        store = root()
        with lifecycle.task_records(store, project, task) as folder:
            if lifecycle.read_task(folder)[2][1] in ('done', 'cancelled'):
                raise Refuse('task is closed')
            if cmd in ('start', 'attach'):
                closure.refuse_admission(folder)
            metadata = lifecycle.project_metadata(store, project)
            owner = metadata.get('id')
            workspace = lifecycle.load_workspace(folder, owner)
            if cmd == 'start':
                result = lifecycle.start(folder, metadata, task, now(), workspace, path)
            elif cmd == 'attach':
                result = lifecycle.attach(folder, owner, task, workspace, path)
            else:
                result = lifecycle.resume(folder, task, now(), workspace)
    except lifecycle.LifecycleError as error:
        result = dict(outcome=error.outcome, message=str(error))
    except FileNotFoundError:
        result = dict(outcome='blocked', message='local task records were not found or became unavailable')
    except (Refuse, identity.IdentityError, maps.MapError, OSError) as error:
        result = dict(outcome='blocked', message=str(error))
    print(json.dumps(result))
    return 0 if result['outcome'] in ('completed', 'already_satisfied') else 1


def onboarding_status(*options):
    if options not in ((), ('--manual',), ('--skipped',)):
        raise Refuse('onboarding status accepts --manual or --skipped')
    print(json.dumps(onboarding.status(Path(root()), Path.cwd(), manual='--manual' in options,
                                       skipped='--skipped' in options), ensure_ascii=False))


def onboarding_skip():
    print('Skip onboarding for the rest of this session. Use onboarding status --skipped for later checks in this session.')


def onboarding_begin():
    def initialize(project):
        ensure_root()
        write_project_files(project, '')

    print(json.dumps(onboarding.begin(Path(root()), Path.cwd(), now(), initialize), ensure_ascii=False))


def onboarding_handoff(project, work, *options):
    if options not in ((), ('--check',)):
        raise Refuse('onboarding handoff accepts an optional --check')
    store = Path(root())
    if options:
        onboarding.handoff(store, project, work, check=True)
        print('Onboarding handoff is ready for closure.')
    else:
        text = sys.stdin.read()
        with maps.records_lock(store):
            onboarding.handoff(store, project, work, text=text)
        print('Recorded onboarding handoff evidence.')


def decide(project, decision):
    with maps.records_lock(root()):
        append(os.path.join(project_dir(project), 'history.md'), f'- [{now()}] decision: {one_line(decision)}')


def list_items(project=None, state=None):
    if state is not None and state not in TASK_STATES:
        raise Refuse('state must be one of ' + ', '.join(TASK_STATES))
    projects = [project_dir(project) and project] if project else sorted(
        d for d in os.listdir(root()) if os.path.isdir(os.path.join(root(), d)) and not d.startswith('.'))
    for proj in projects:
        tasks = os.path.join(root(), proj, 'tasks')
        for work in sorted(os.listdir(tasks)) if os.path.isdir(tasks) else []:
            task = os.path.join(tasks, work, 'task.md')
            if not os.path.isfile(task):
                continue
            text = open(task, encoding='utf-8').read()
            t = re.search(r'^# (.+)$', text, re.M)
            try:
                s = closure.task_header(text).state
            except closure.CloseError:
                s = '?'
            if state is None or s == state:
                print(f'{proj}/{work}\t{s}\t{t.group(1) if t else ""}')


def archive_project_record(path):
    files = path.parent / 'files'
    if files.is_symlink() or (files.exists() and not files.is_dir()):
        raise Refuse('project files/ must be a directory inside the project')
    archive = files / f'old-{path.name}'
    if os.path.lexists(archive):
        raise Refuse(f'file destination already exists: files/{archive.name}')
    files.mkdir(exist_ok=True)
    path.rename(archive)


def migrate(project, *options):
    if options not in ((), ('--dry-run',)):
        raise Refuse('migrate takes one project and optional --dry-run')
    project = project_name(project)
    old_root = os.environ.get('HSTACK_OLD_RECORDS') or os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data', 'story-map')
    old = os.path.join(old_root, project)
    dest = os.path.join(root(), project)
    if not os.path.exists(old) and os.path.isdir(dest):
        print(f'project "{project}" is already migrated')
        return
    if not os.path.isdir(old):
        raise Refuse(f'old project "{project}" does not exist')
    if os.path.exists(dest):
        raise Refuse(f'destination already exists: {dest}')

    def git(*args):
        result = subprocess.run(['git', '-C', old, *args], capture_output=True, text=True)
        if result.returncode:
            raise Refuse('old project must be in a git work tree; commit its records first')
        return result.stdout

    git('rev-parse', '--show-toplevel')
    if git('status', '--porcelain', '--untracked-files=all', '--', '.'):
        raise Refuse('old project has uncommitted files; commit its records first')
    ignored = [p for p in git('ls-files', '--others', '--ignored', '--exclude-standard', '-z', '--', '.').split('\0') if p]
    board_path = os.path.join(old, 'board.json')
    try:
        board = json.load(open(board_path, encoding='utf-8')) if os.path.isfile(board_path) else {}
        cards = {card['path']: card for card in board.get('tasks', [])}
    except (ValueError, KeyError, TypeError) as e:
        raise Refuse(f'cannot read board: {e}')
    tasks = os.path.join(old, 'tasks')
    work_items = []
    for work in sorted(os.listdir(tasks)) if os.path.isdir(tasks) else []:
        folder = os.path.join(tasks, work)
        if not os.path.isdir(folder) or work.startswith('.'):
            continue
        source = os.path.join(folder, '작업.md')
        card = cards.get(f'tasks/{work}/작업.md')
        missing = not os.path.isfile(source)
        if missing:
            title = card.get('name', work) if card else work
            print(f'no old task file: {work}; preserving its files')
        else:
            content = open(source, encoding='utf-8').read()
            match = re.search(r'^# (.+)$', content, re.M)
            if not match:
                raise Refuse(f'missing title in {source}')
            title = match.group(1)
        state = card.get('state') if card else 'todo'
        if state not in TASK_STATES:
            raise Refuse(f'invalid state for {work}: {state}')
        stamp = ''
        if state in ('done', 'cancelled'):
            stamp = git('log', '-1', '--format=%cd', '--date=format:%Y-%m-%d %H:%M', '--', folder if missing else source).strip()
            if missing and not stamp:
                stamp = git('log', '-1', '--format=%cd', '--date=format:%Y-%m-%d %H:%M', '--', board_path).strip()
            if not stamp:
                raise Refuse(f'no committed history for {source}; commit first')
        work_items.append((work, title, card, state, stamp, missing))
        if card is None:
            print(f'no board card: {work}; state will be todo')
    if any(item[3] in ('done', 'cancelled') for item in work_items) and os.path.exists(os.path.join(old, 'history.md')):
        raise Refuse('existing history.md would be overwritten')
    print(f'{"would migrate" if options else "migrating"} {old} -> {dest}')
    print('keep project files; convert tasks, pages and history; drop old board and stage records')
    if options:
        return

    ensure_root()
    with tempfile.TemporaryDirectory(prefix='.migrate-', dir=root()) as staging:
        target = os.path.join(staging, project)
        shutil.copytree(old, target, symlinks=True)
        product = Path(target, 'product.md')
        if product.is_file():
            head, body = front_matter(product.read_text(encoding='utf-8'))
            summary = re.search(r'^summary:[ \t]*\S.*$', head or '', re.M)
            title = re.search(r'^# (.+)$', body, re.M)
            summary_line = summary.group(0) if summary else 'summary: "Product description has yet to be rewritten."'
            archive_project_record(product)
            product.write_text(product_template(
                summary_line=summary_line,
                title=title.group(1) if title else project,
                goal='\n\nSee [old product](files/old-product.md). '
                     'Rewrite this file into the product.md template from it (migrate, step 3).',
            ), encoding='utf-8')
        guide = Path(target, 'project-guide.md')
        if guide.is_file():
            conventions = Path(target, 'conventions.md')
            if os.path.lexists(conventions):
                raise Refuse('existing conventions.md would be overwritten')
            archive_project_record(guide)
            conventions.write_text(
                f'# Conventions: {project}\n\n'
                'See [old project guide](files/old-project-guide.md). Rewrite the standards here from it (migrate, step 3).\n',
                encoding='utf-8')
        dropped = {'board.json', 'log.md', 'journal.md', 'decisions.md', 'understandings',
                   'designs', 'handoffs', 'builds', 'reviews', 'decisions-review', 'comps',
                   'experiments', 'records', 'research', 'eval'}  # eval/: project-level eval runs; runs now live in a work item's eval/<topic>/.raw/
        for rel in ignored:
            parts = rel.split('/')
            dropped_top = parts[0] in dropped or (parts[0].startswith('board-') and parts[0].endswith('.json')) or parts[0].startswith('retro-')
            if len(parts) >= 3 and parts[0] == 'tasks' and any(item[0] == parts[1] for item in work_items):
                destination = os.path.join(target, 'tasks', parts[1], '.raw', *(parts[3:] if parts[2] == '.raw' else parts[2:]))
            elif dropped_top:
                destination = os.path.join(target, '.raw', 'dropped', *parts)
            else:
                continue
            source = os.path.join(target, *parts)
            if source == destination:
                continue
            if os.path.lexists(destination):
                raise Refuse(f'ignored file destination already exists: {rel}')
            os.makedirs(os.path.dirname(destination), exist_ok=True)
            shutil.move(source, destination)
        for name in os.listdir(target):
            if name in dropped or (name.startswith('board-') and name.endswith('.json')) or name.startswith('retro-'):
                path = os.path.join(target, name)
                if os.path.isdir(path) and not os.path.islink(path):
                    shutil.rmtree(path)
                else:
                    os.unlink(path)
        history = []
        for work, title, card, state, stamp, missing in work_items:
            folder = os.path.join(target, 'tasks', work)
            if state in ('done', 'cancelled') and not missing:
                for name in os.listdir(folder):
                    if name == '.raw':
                        continue
                    path = os.path.join(folder, name)
                    if os.path.isdir(path) and not os.path.islink(path):
                        shutil.rmtree(path)
                    else:
                        os.unlink(path)
                history.append(f'- [{stamp}] {state}: {work} — {card.get("name", title)}. [task](tasks/{work}/task.md)')
                task_text = f'---\nstate: {state}\n---\n\n# {title}\n'
            else:
                os.makedirs(os.path.join(folder, 'files'), exist_ok=True)
                for name in os.listdir(folder):
                    if name in ('files', '.raw'):
                        continue
                    src = os.path.join(folder, name)
                    if not missing and os.path.isfile(src) and name == 'layers.md':
                        continue
                    if not missing and name == '자료' and os.path.isdir(src):
                        pages = os.path.join(folder, 'pages')
                        if os.path.exists(pages):
                            raise Refuse(f'page destination already exists: {pages}')
                        shutil.move(src, pages)
                        for page in os.listdir(pages):
                            original = os.path.join(pages, page, '원본.html')
                            if os.path.isfile(original):
                                if os.path.exists(os.path.join(pages, page, 'page.html')):
                                    raise Refuse(f'page.html already exists in {page}')
                                os.rename(original, os.path.join(pages, page, 'page.html'))
                            page_dir = os.path.join(pages, page)
                            for current, _, files in os.walk(page_dir):
                                for html in files:
                                    if html.endswith('.html'):
                                        path = os.path.join(current, html)
                                        with open(path, encoding='utf-8') as f:
                                            content = f.read()
                                        updated = content.replace('/data/story-map/hstack-diagram/viewer', '/viewer')
                                        if updated != content:
                                            with open(path, 'w', encoding='utf-8') as f:
                                                f.write(updated)
                        continue
                    raw = not missing and (name.endswith(('.jsonl', '.err')) or 'stderr' in name)
                    sub = '.raw' if raw else 'files'
                    renamed = {'작업.md': 'old-task.md', 'log.md': 'old-log.md', '레이어.md': 'old-layers.md'}.get(name, name)
                    os.makedirs(os.path.join(folder, sub), exist_ok=True)
                    destination = os.path.join(folder, sub, renamed)
                    if os.path.lexists(destination):
                        raise Refuse(f'file destination already exists: {work}/{sub}/{renamed}')
                    shutil.move(src, destination)
                if missing:
                    task_text = f'---\nstate: {state}\n---\n\n# {title}\n'
                    if state in ('done', 'cancelled'):
                        history.append(f'- [{stamp}] {state}: {work} — {card.get("name", title)}. [task](tasks/{work}/task.md)')
                else:
                    task_text = f'---\nstate: {state}\n---\n\n# {title}\n\n## Why\n\n## Spec\nSee [old task](files/old-task.md). Rewrite this file into the task.md template from it (migrate, step 3).\n'
                old_log = os.path.join(folder, 'files', 'old-log.md')
                if os.path.exists(old_log):
                    append(os.path.join(folder, 'log.md'), f'- [{now()}] Migrated previous work log: [old log](files/old-log.md).')
            with open(os.path.join(folder, 'task.md'), 'w', encoding='utf-8') as f:
                f.write(task_text)
        if history:
            with open(os.path.join(target, 'history.md'), 'w', encoding='utf-8') as f:
                f.write('\n'.join(sorted(history)) + '\n')
        os.rename(target, dest)
    shutil.rmtree(old)
    print(f'migrated {project}')


def main(argv):
    if not argv:
        print(__doc__.strip(), file=sys.stderr)
        return 1
    cmd, args = argv[0], argv[1:]
    if cmd == 'lint':
        if '--deleted' in args:
            i = args.index('--deleted')
            if i + 1 >= len(args):
                return 1
            project = Path(args[i + 1]).resolve()
            targets = [Path(p) for p in args[i + 2:]]
            if any(not p.is_absolute() or not p.is_relative_to(project) or '..' in p.parts
                   or not p.parent.resolve().is_relative_to(project) for p in targets):
                return 1
            return lint(args[:i], project, targets)
        return lint(args) if args else 1
    if cmd in ('start', 'resume', 'attach'):
        return task_lifecycle(cmd, args)
    try:
        if cmd == 'where' and not args:
            print(root())
            return 0
        if cmd == 'resolve':
            if args not in ([], ['--registered']):
                raise Refuse('resolve accepts optional --registered')
            print(identity.resolve(Path(root()), Path.cwd(), registered=bool(args)))
            return 0
        if cmd == 'list':
            state = None
            if '--state' in args:
                i = args.index('--state')
                if i + 1 >= len(args):
                    raise Refuse('--state needs a value')
                state = args[i + 1]
                args = args[:i] + args[i + 2:]
            if len(args) > 1:
                raise Refuse('list takes at most one project')
            list_items(args[0] if args else None, state)
            return 0
        commands = {'opt-out': opt_out, 'new-project': new_project, 'new-task': new_task, 'log': log, 'close': close,
                    'decide': decide, 'migrate': migrate, 'read': read_record, 'write': write_record,
                    'story-select': story_select, 'migrate-product': migrate_product,
                    'onboarding-status': onboarding_status, 'onboarding-skip': onboarding_skip,
                    'onboarding-begin': onboarding_begin, 'onboarding-handoff': onboarding_handoff}
        if cmd not in commands:
            raise Refuse(f'unknown command "{cmd}"')
        try:
            return commands[cmd](*args) or 0
        except TypeError:
            raise Refuse(f'wrong arguments for {cmd}; see usage')
    except maps.StaleRevision as e:
        print(json.dumps(e.current))
        print(f'refused: {e}', file=sys.stderr)
        return 1
    except (Refuse, closure.CloseError, identity.IdentityError, lifecycle.LifecycleError, maps.MapError, onboarding.OnboardingError) as e:
        print(f'refused: {e}', file=sys.stderr)
        return 1
    except OSError as e:
        if cmd not in ('read', 'write', 'story-select', 'migrate-product'):
            raise
        print(f'refused: {e}', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
