"""Prepare, commit and recover a task close in the local records store."""
from __future__ import annotations

import hashlib
import importlib
import json
import os
import re
import stat
import uuid
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path, PurePosixPath

import identity
import maps
import lifecycle


FILENAME = 'close.json'
REVIEW_REQUIRED = 'close-review: required'
OUTCOMES = ('done', 'cancelled')
DOCUMENTS = {
    'product': 'product.md',
    'story-map': 'story-map.md',
    'project-map': 'map/',
    'interaction': 'interaction/',
    'conventions': 'conventions.md',
}
CLOSE_INPUT = '(--preview | --confirm <confirmation>) --findings <JSON>'
FINDINGS_HELP = ('Supply product, story-map, project-map, interaction and conventions as JSON keys. '
                 'Each value is {"updated":"project-relative.md"} or {"reason":"concrete reason for no change"}. '
                 'Run --preview first. After explicit chat agreement, pass its token with --confirm and the same findings. '
                 'Retry a committed close with the same arguments.')
STATE = re.compile(r'^state:[ \t]*(todo|doing|done|cancelled)[ \t]*\r?$', re.M)
FIELD = re.compile(r'^close-review:[ \t]*([^\r\n]*)\r?$', re.M)
HEADER = re.compile(r'\A---\r?\n(.*?)^---\r?\n', re.M | re.S)
TOKEN = re.compile(r'[0-9a-f]{64}')
STAMP = re.compile(r'\d{4}-\d{2}-\d{2} \d{2}:\d{2}')


class CloseError(Exception):
    pass


def uuid_string(value):
    return isinstance(value, str) and re.fullmatch(r'[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', value)


@dataclass(frozen=True)
class TaskHeader:
    state: str
    review: str | None
    start: int
    end: int
    text: str

    def commit(self, text, operation, outcome):
        newline = '\r\n' if text.startswith('---\r\n') else '\n'
        header = re.sub(r'^close-review:[^\n]*\n', '', self.text, flags=re.M)
        state = STATE.search(header)
        header = header[:state.start(1)] + outcome + header[state.end(1):]
        return text[:self.start] + header + f'close-review: {operation}{newline}' + text[self.end:]


def task_header(text):
    match = HEADER.match(text)
    header = match[1] if match else ''
    states = list(STATE.finditer(header))
    if len(states) != 1 or len(re.findall(r'^state:', header, re.M)) != 1:
        raise CloseError('front matter needs exactly one "state: todo | doing | done | cancelled"')
    fields = FIELD.findall(header)
    review = fields[0].strip() if fields else None
    if len(fields) > 1 or (fields and review != 'required' and not uuid_string(review)):
        raise CloseError('front matter has an invalid close-review field')
    return TaskHeader(states[0][1], review, match.start(1), match.end(1), header)


def single_line(value):
    return isinstance(value, str) and bool(value.strip()) and value.isprintable()


def require_findings(findings):
    if not isinstance(findings, dict) or findings.keys() != DOCUMENTS.keys():
        raise CloseError('findings must cover product, story-map, project-map, interaction and conventions')
    for document, finding in findings.items():
        if isinstance(finding, dict) and finding.keys() == {'reason'} and single_line(finding['reason']):
            continue
        if isinstance(finding, dict) and finding.keys() == {'updated'}:
            reference = finding['updated']
            location = DOCUMENTS[document]
            if single_line(reference):
                path = PurePosixPath(reference)
                if (str(path) == reference and '\\' not in reference and path.suffix == '.md'
                        and all(not part.startswith('.') and part != '/' for part in path.parts)
                        and (reference.startswith(location) if location.endswith('/') else reference == location)):
                    continue
        raise CloseError(f'{document} needs an update reference or a concrete one-line reason for no change')


def unique_keys(entries):
    data = {}
    for key, value in entries:
        if key in data:
            raise CloseError('close JSON cannot contain duplicate keys')
        data[key] = value
    return data


def parse_json(text):
    try:
        return json.loads(text, object_pairs_hook=unique_keys)
    except (ValueError, RecursionError):
        raise CloseError('invalid close JSON') from None


def encode(data):
    return json.dumps(data, ensure_ascii=True, separators=(',', ':'), sort_keys=True).encode('ascii')


def read_record(folder, name):
    try:
        return maps.snapshot(folder, name)
    except FileNotFoundError:
        return {'text': None, 'revision': maps.MISSING}, None


def write_record(folder, name, text):
    old, mode = read_record(folder, name)
    if old['text'] != text:
        maps.atomic_write(folder, name, text.encode('utf-8'), mode)


def walk_markdown(folder, prefix):
    revisions = {}
    for name in sorted(os.listdir(folder)):
        if name.startswith('.'):
            continue
        path = prefix + name
        info = os.stat(name, dir_fd=folder, follow_symlinks=False)
        if stat.S_ISDIR(info.st_mode):
            with maps.directory(name, folder) as child:
                revisions.update(walk_markdown(child, path + '/'))
        elif name.endswith('.md'):
            revisions[path] = maps.snapshot(folder, name)[0]['revision']
    return revisions


def evidence(project, findings):
    revisions = {}
    for location in DOCUMENTS.values():
        if not location.endswith('/'):
            revisions[location] = read_record(project, location)[0]['revision']
            continue
        try:
            with maps.directory(location[:-1], project) as folder:
                revisions.update(walk_markdown(folder, location))
        except FileNotFoundError:
            revisions[location] = maps.MISSING
    for document, finding in findings.items():
        if 'updated' in finding and revisions.get(finding['updated'], maps.MISSING) == maps.MISSING:
            raise CloseError(f'{document} update reference does not exist')
    return revisions


def validate_journal(data, project, task):
    if (not isinstance(data, dict) or data.keys() != {
            'version', 'project', 'projectId', 'task', 'operation', 'outcome', 'result', 'findings',
            'confirmation', 'stamp', 'grants', 'released'}
            or type(data['version']) is not int or data['version'] != 1
            or data['project'] != project or data['task'] != task
            or (data['projectId'] is not None and not uuid_string(data['projectId']))
            or not uuid_string(data['operation']) or data['outcome'] not in OUTCOMES
            or not single_line(data['result']) or not isinstance(data['confirmation'], str)
            or not TOKEN.fullmatch(data['confirmation']) or not isinstance(data['stamp'], str)
            or not STAMP.fullmatch(data['stamp'])):
        raise CloseError('invalid close.json operation or task identity')
    require_findings(data['findings'])
    require_grants(data['grants'], data['projectId'])
    released = data['released']
    if (not isinstance(released, list) or any(not single_line(grant) for grant in released)
            or len(set(released)) != len(released)
            or set(released) - {binding['grant'] for binding in data['grants']}):
        raise CloseError('invalid close.json release progress')
    return data


def require_grants(bindings, project_id):
    if not isinstance(bindings, list) or (bindings and not uuid_string(project_id)):
        raise CloseError('unverified task checkout ownership')
    for binding in bindings:
        if (not isinstance(binding, dict) or binding.keys() != {'target', 'checkout', 'role', 'grant', 'project', 'path'}
                or binding['role'] not in ('lead', 'attached') or binding['project'] != project_id
                or not all(map(single_line, binding.values())) or not Path(binding['path']).is_absolute()
                or not re.fullmatch(r'[0-9a-f]{32}', binding['grant'])):
            raise CloseError('unverified task checkout ownership')
    if (len({binding['grant'] for binding in bindings}) != len(bindings)
            or len({(binding['target'], binding['checkout']) for binding in bindings}) != len(bindings)
            or (bindings and sum(binding['role'] == 'lead' for binding in bindings) != 1)):
        raise CloseError('ambiguous task checkout ownership')


def check_pair(header, journal):
    if header.state in OUTCOMES:
        if header.review is None and journal is None:
            return  # preserve closed tasks from before close review
        if journal is None or (header.review, header.state) != (journal['operation'], journal['outcome']):
            raise CloseError('closed task needs matching close.json evidence and a committed close-review operation')
    elif header.review not in (None, 'required') or (journal is not None and journal['released']):
        raise CloseError('open task has an inconsistent close operation')


def lint_pair(path, header=None):
    with maps.directory(path.parent) as folder:
        if header is None:
            task, _ = read_record(folder, 'task.md')
            if task['text'] is None:
                raise CloseError('missing task.md for close.json')
            header = task_header(task['text'])
        stored, _ = read_record(folder, FILENAME)
    project = path.parent.parent.parent
    journal = None
    if stored['text'] is not None:
        journal = validate_journal(parse_json(stored['text']), project.name, path.parent.name)
        previous = identity.read(project / identity.METADATA)
        if journal['projectId'] is not None and (previous is None or previous['id'] != journal['projectId']):
            raise CloseError('close.json does not match the current project identity')
    check_pair(header, journal)


def refuse_admission(folder):
    """Call with the lifecycle records lock already held, before starting a task."""
    stored, _ = read_record(folder, FILENAME)
    if stored['text'] is not None:
        raise CloseError('task has a close operation; resume that close before admitting work')


def optional_module(name):
    try:
        return importlib.import_module(name)
    except ModuleNotFoundError as exc:
        if exc.name != name:
            raise
        return None


class CloseRecords:
    def __init__(self, store, project, task):
        self.store = store
        self.project = project
        self.task = task

    @contextmanager
    def locked(self):
        with maps.records_lock(self.store) as store:
            with maps.directory(self.project, store) as project:
                with maps.directories(project, ('tasks', self.task)) as task:
                    yield project, task

    def current(self, folder):
        current, _ = read_record(folder, 'task.md')
        if current['text'] is None:
            raise CloseError('work item is missing task.md')
        header = task_header(current['text'])
        stored, _ = read_record(folder, FILENAME)
        journal = None if stored['text'] is None else validate_journal(
            parse_json(stored['text']), self.project, self.task)
        check_pair(header, journal)
        data = identity.read(self.store / self.project / identity.METADATA)
        project_id = data['id'] if data else None
        if journal and journal['projectId'] is not None and project_id != journal['projectId']:
            raise CloseError('close.json does not match the current project identity')
        return current['text'], header, journal, project_id

    def request(self, project_id, outcome, result, findings):
        return dict(project=self.project, projectId=project_id, task=self.task,
                    outcome=outcome, result=result, findings=findings)

    def review(self, project, folder, task_text, request):
        workspace, _ = read_record(folder, 'workspace.json')
        if workspace['text'] is not None:
            try:
                lifecycle.require_standalone(lifecycle.parse_workspace(workspace['text']))
            except lifecycle.LifecycleError as exc:
                raise CloseError(str(exc)) from exc
        documents = evidence(project, request['findings'])
        handoff = self.handoff_revision(folder, request['outcome'])
        info = os.fstat(folder)
        revision = hashlib.sha256(encode([
            request, task_text, read_record(folder, 'log.md')[0]['revision'], documents,
            workspace['revision'], handoff, info.st_dev, info.st_ino,
        ])).hexdigest()
        return revision

    def handoff_revision(self, folder, outcome):
        if outcome != 'done':
            return None
        onboarding = optional_module('onboarding')
        if onboarding is None:
            return None
        project = self.store / self.project
        task = project / 'tasks' / self.task
        try:
            if onboarding.task_info(task) is None:
                return None
            onboarding.validate_handoff(project, task)
            return maps.current_record(folder, Path('files', onboarding.HANDOFF_FILE))[0]['revision']
        except onboarding.OnboardingError as exc:
            raise CloseError(str(exc)) from exc

    def repair_entries(self, project, folder, journal):
        marker = f'<!-- close:{journal["operation"]} -->'
        stamp, outcome, result = (journal[key] for key in ('stamp', 'outcome', 'result'))
        history = f'- [{stamp}] {outcome}: {self.task} — {result} [task](tasks/{self.task}/task.md) {marker}'
        append_once(project, 'history.md', history, marker)
        append_once(folder, 'log.md', f'- [{stamp}] {outcome}: {result} {marker}', marker)

    def run(self, request_args, preview, confirmation, now):
        with self.locked() as (project, folder):
            text, header, journal, project_id = self.current(folder)
            request = self.request(journal['projectId'] if journal and header.state in OUTCOMES else project_id,
                                   *request_args)
            if journal and any(row['grant'] not in journal['released'] for row in journal['grants']):
                raise CloseError('Finish the pending Hstack 0.22 close on the original host first')
            if header.state in OUTCOMES:
                if (preview or not journal or any(journal[key] != value for key, value in request.items())
                        or journal['confirmation'] != confirmation):
                    raise CloseError('task is already closed; retry only the original confirmed close')
                self.repair_entries(project, folder, journal)
                return
            if journal and journal['outcome'] != request['outcome']:
                raise CloseError('task has a prepared close with a different outcome')
            revision = self.review(project, folder, text, request)
            if preview:
                return dict(confirmation=revision, checkouts=[])
            if revision != confirmation:
                raise CloseError('close evidence changed; preview again and get fresh agreement')
            if not journal:
                journal = dict(version=1, operation=str(uuid.uuid4()), stamp=now(), released=[], grants=[])
            journal.update(request, confirmation=confirmation)
            write_journal(folder, journal)
            text, header, current, project_id = self.current(folder)
            if (current != journal or project_id != journal['projectId']
                    or self.review(project, folder, text, request) != confirmation):
                raise CloseError('close evidence changed; preview again and get fresh agreement')
            write_record(folder, 'task.md', header.commit(text, journal['operation'], journal['outcome']))
            self.repair_entries(project, folder, journal)


def append_once(folder, name, line, marker):
    record, _ = read_record(folder, name)
    text = record['text'] or ''
    if not any(entry.endswith(' ' + marker) for entry in text.splitlines()):
        write_record(folder, name, text + ('\n' if text and not text.endswith('\n') else '') + line + '\n')


def write_journal(folder, journal):
    write_record(folder, FILENAME, json.dumps(journal, ensure_ascii=False, indent=2) + '\n')


def close(store, project, task, outcome, result, options, now):
    if outcome not in OUTCOMES:
        raise CloseError('outcome must be done or cancelled')
    if not single_line(result):
        raise CloseError('result must be one non-empty line')
    preview = len(options) == 3 and options[0] == '--preview'
    confirmed = (len(options) == 4 and options[0] == '--confirm' and TOKEN.fullmatch(options[1]))
    if not (preview or confirmed) or options[-2] != '--findings':
        raise CloseError('close needs explicit confirmation and findings; see records.py usage')
    if not identity.valid_key(project) or not identity.valid_key(task):
        raise CloseError('project and task must be individual record folder names')
    findings = parse_json(options[-1])
    require_findings(findings)
    return CloseRecords(Path(store), project, task).run(
        (outcome, result.strip(), findings), preview, None if preview else options[1], now)
