"""Read-only onboarding eligibility and local task handoff evidence."""
import json
import os
import re
import tempfile
from pathlib import Path

import identity
import maps


PRODUCT_GROUPS = {
    'Purpose': ('Problem', 'Goal'),
    'Users': ('Personas', 'Scenes'),
    'Value': ('Core Value', 'Success Criteria'),
    'Principles': ('Product Principles', 'Non-goals'),
}
PRODUCT_HEADINGS = [heading for group, children in PRODUCT_GROUPS.items()
                    for heading in (f'## {group}', *(f'### {child}' for child in children))]
PRODUCT_TEMPLATE = '---\n{summary_line}\n---\n\n# {title}\n\n' + '\n\n'.join(PRODUCT_HEADINGS) + '\n'
TASK_NAME = 'onboarding'
HANDOFF_FILE = 'onboarding-handoff.json'


class OnboardingError(Exception):
    pass


def product_sections(text):
    """Return headings and contents outside comments and fenced examples."""
    sections = {}
    headings = []
    section = None
    for line in maps.markdown_lines(text):
        heading = maps.ATX_HEADING.match(line)
        if heading and len(heading[1]) <= 3:
            section = f'{heading[1]} {heading[2]}'
            headings.append(section)
        elif section and not heading and line.strip():
            sections[section] = True
    return [heading for heading in headings if not heading.startswith('# ')], sections


def uses_current_product(text):
    headings, _ = product_sections(text)
    return any(heading in headings for heading in ('## Purpose', '## Users', '## Value')) and not any(
        heading in headings for heading in ('## Goal', '## Users and scenes'))


def product_structure_issue(text):
    headings, _ = product_sections(text)
    if headings != PRODUCT_HEADINGS:
        return 'expected Product headings in order: ' + ', '.join(PRODUCT_HEADINGS)


def task_info(folder):
    with maps.directory(folder.parent.parent) as project, maps.directories(project, ('tasks', folder.name)) as fd:
        record, _ = maps.current_record(fd, Path('task.md'))
    text = record['text'] or ''
    header = re.match(r'\A---\n(.*?)\n---(?:\n|$)', text, re.S)
    metadata = header[1].splitlines() if header else []
    # The original folder name also covers a manually created onboarding task.
    if folder.name != TASK_NAME and 'kind: onboarding' not in metadata:
        return None
    states = [line.removeprefix('state:').strip() for line in metadata if line.startswith('state:')]
    if len(states) != 1 or states[0] not in ('todo', 'doing', 'done', 'cancelled'):
        raise OnboardingError('onboarding task has an invalid state')
    return states[0]


def task_key(name):
    return name == TASK_NAME or bool(re.fullmatch(r'onboarding-[1-9]\d*', name))


def open_task(project):
    tasks = project / 'tasks'
    if not tasks.exists() and not tasks.is_symlink():
        return None
    with maps.directory(tasks) as fd:
        candidates = sorted(name for name in os.listdir(fd) if task_key(name))
        open_names = [name for name in candidates if task_info(tasks / name) in ('todo', 'doing')]
    if len(open_names) > 1:
        raise OnboardingError('multiple unfinished onboarding tasks; resolve them before continuing')
    return open_names[0] if open_names else None


def project_gaps(project, *, require_current_product=False):
    if not project.exists():
        return ['Product', 'Story Map', 'Project Map']
    with maps.directory(project) as fd:
        product, story, overview = [maps.current_record(fd, path)[0]['text'] or '' for path in (
            Path('product.md'), Path('story-map.md'), maps.OVERVIEW)]
    gaps = []
    headings, content = product_sections(product)
    if not require_current_product and '## Goal' in headings and '## Users and scenes' in headings:
        product_ready = all(content.get(heading) for heading in ('## Goal', '## Users and scenes'))
    else:
        product_ready = headings == PRODUCT_HEADINGS and all(
            content.get(heading) for heading in PRODUCT_HEADINGS if heading.startswith('### '))
    if not product_ready:
        gaps.append('Product')
    if not any(re.search(r'\w', line) and not maps.ATX_HEADING.match(line)
               for line in maps.markdown_lines(story)):
        gaps.append('Story Map')
    if any(maps.overview_issues(overview)):
        gaps.append('Project Map')
    return gaps


def status(store, cwd, *, manual=False, skipped=False):
    if skipped and not manual:
        return {'onboarding': 'suppressed', 'reason': 'session-skip'}
    key = identity.resolve(store, cwd)
    project = store / key
    metadata = identity.read(project / identity.METADATA)
    outcome = {'project': key}
    if not manual and metadata and metadata.get('onboarding') == 'disabled':
        return outcome | {'onboarding': 'suppressed', 'reason': 'project-opt-out'}
    if work := open_task(project):
        return outcome | {'onboarding': 'resume', 'task': work}
    gaps = project_gaps(project)
    return outcome | {'onboarding': 'start' if gaps or manual else 'complete', 'gaps': gaps}


def begin(store, cwd, stamp, initialize_project):
    """Create one task for this project or return the unfinished task on retry."""
    context = identity.context(store, cwd)
    store.mkdir(parents=True, exist_ok=True)
    with maps.records_lock(store) as root:
        key = identity.resolve(store, cwd)
        project = store / key
        if work := open_task(project):
            return {'onboarding': 'resume', 'project': key, 'task': work}

        def create_task(project):
            with maps.directory(project) as fd, maps.directory('tasks', fd, create=True) as tasks_fd:
                tasks = project / 'tasks'
                names = set(os.listdir(tasks_fd))
                work = TASK_NAME
                number = 2
                while work in names:
                    work = f'{TASK_NAME}-{number}'
                    number += 1
                with tempfile.TemporaryDirectory(dir=tasks, prefix='.') as temporary:
                    staging = Path(temporary)
                    identity.write_text(staging / 'task.md',
                                        '---\nstate: todo\nkind: onboarding\n---\n\n# Onboard project\n\n## Why\n\n## Spec\n')
                    identity.write_text(staging / 'log.md', f'- [{stamp}] created\n')
                    staging.rename(tasks / work)
                return work

        existing = project.is_dir()
        if existing:
            with maps.directory(key, root):
                metadata = identity.read(project / identity.METADATA)
        else:
            metadata = None
        data = metadata or identity.fresh()
        if not data.get('bindings'):
            identity.bind(data, key, identity.identities(store), *context)
        data.pop('onboarding_only', None)
        if existing:
            initialize_project(project)
            identity.write(project, data)
            work = create_task(project)
        else:
            with tempfile.TemporaryDirectory(dir=store, prefix='.') as temporary:
                staging = Path(temporary)
                initialize_project(staging)
                identity.write(staging, data)
                work = create_task(staging)
                staging.rename(project)
        return {'onboarding': 'start', 'project': key, 'task': work}


def parse_evidence(text):
    """Check the form of the evidence the lead reviewed against project sources."""
    def nonblank(value):
        return isinstance(value, str) and bool(value.strip())

    def notes(value):
        return isinstance(value, list) and all(nonblank(item) for item in value)

    try:
        evidence = json.loads(text or '')
    except (ValueError, RecursionError):
        raise OnboardingError('handoff evidence must be a JSON object') from None
    if not isinstance(evidence, dict) or not nonblank(evidence.get('lead_session')):
        raise OnboardingError('handoff evidence needs a lead_session ID')
    scenarios = evidence.get('scenarios')
    if not isinstance(scenarios, list) or not scenarios:
        raise OnboardingError('handoff evidence needs reviewed scenarios')
    questions = set()
    for scenario in scenarios:
        if not isinstance(scenario, dict) or not nonblank(scenario.get('question')):
            raise OnboardingError('each scenario needs a question')
        question = ' '.join(scenario['question'].split()).casefold()
        if question in questions:
            raise OnboardingError('handoff scenarios need distinct questions')
        questions.add(question)
        reader = scenario.get('reader_session')
        if not nonblank(reader) or reader.strip() == evidence['lead_session'].strip():
            raise OnboardingError('each scenario needs a reader session independent of the lead')
        if (not notes(scenario.get('evidence')) or not scenario['evidence']
                or not notes(scenario.get('unresolved')) or scenario.get('result') not in ('pass', 'fail')):
            raise OnboardingError('each scenario needs evidence, unresolved points, and a pass or fail result')
    return evidence


def validate_handoff(project, task):
    """Raise if the onboarding task lacks completion evidence and project records."""
    if task.parent != project / 'tasks':
        raise OnboardingError('handoff task must belong to the project')
    with maps.directory(project) as project_fd, maps.directories(project_fd, ('tasks', task.name)) as fd:
        record, _ = maps.current_record(fd, Path('files') / HANDOFF_FILE)
    if record['text'] is None:
        raise OnboardingError('onboarding closure requires independent handoff evidence')
    scenarios = parse_evidence(record['text'])['scenarios']
    if len(scenarios) < 2 or any(scenario['result'] != 'pass' for scenario in scenarios):
        raise OnboardingError('onboarding closure requires at least two distinct passing handoff scenarios')
    if gaps := project_gaps(project, require_current_product=True):
        raise OnboardingError('onboarding records are incomplete: ' + ', '.join(gaps))


def handoff(store, project, work, *, check=False, text=None):
    if not identity.valid_key(project) or not identity.valid_key(work):
        raise OnboardingError('expected a project key and an onboarding task key')
    project = store / project
    task = project / 'tasks' / work
    with maps.directory(project) as fd, maps.directory('tasks', fd) as tasks:
        with maps.directory(work, tasks) as folder:
            state = task_info(task)
            if state is None:
                raise OnboardingError('expected an onboarding task')
            if check and state != 'cancelled':
                validate_handoff(project, task)
            else:
                if state not in ('todo', 'doing'):
                    raise OnboardingError('handoff evidence can only be saved for an open onboarding task')
                evidence = parse_evidence(text)
                with maps.directory('files', folder, create=True) as files:
                    current, mode = maps.current_record(folder, Path('files') / HANDOFF_FILE)
                    content = json.dumps(evidence, ensure_ascii=False, indent=2) + '\n'
                    if content != current['text']:
                        maps.atomic_write(files, HANDOFF_FILE, content.encode('utf-8'), mode)
