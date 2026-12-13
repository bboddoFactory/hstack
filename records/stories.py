"""Story Map validation, selection and legacy Product extraction."""

import json
import os
import re
from dataclasses import dataclass
from pathlib import PurePosixPath
from urllib.parse import unquote, urlsplit

import maps

STORY = PurePosixPath('story-map.md')
PENDING = '.story-selection.json'
WORK = re.compile(r'[a-z0-9]+(?:-[a-z0-9]+)*')
DIVIDER = re.compile(r':?-{3,}:?')
PIPE = re.compile(r'\\.|\|')
LINK_SEPARATOR = re.compile(r'(?:[ \t,;]|<br\s*/?>)*', re.I)
PRODUCT_STRUCTURE = {
    'Purpose': ('Problem', 'Goal'),
    'Users': ('Personas', 'Scenes'),
    'Value': ('Core Value', 'Success Criteria'),
    'Principles': ('Product Principles', 'Non-goals'),
}
EMBEDDED_STORY = {'story map', 'story-map', 'user story map', 'user journeys', 'journeys'}


def visible_lines(text):
    """Keep line numbers and character offsets while ignoring comments and fenced examples."""
    text = re.sub(r'<!--.*?(?:-->|\Z)', lambda match: re.sub(r'[^\r\n]', ' ', match[0]), text, flags=re.S)
    fence = None
    for index, line in enumerate(text.splitlines()):
        match = maps.FENCE.match(line)
        if fence:
            if match and match[1].startswith(fence) and not match[2].strip():
                fence = None
        elif match:
            fence = match[1]
        else:
            yield index, line


def cells(line):
    columns = []
    left = 0
    for match in PIPE.finditer(line):
        if match[0] == '|':
            columns.append((left, match.start(), line[left:match.start()].strip()))
            left = match.end()
    if not columns:
        return []
    columns.append((left, len(line), line[left:].strip()))
    if line.lstrip().startswith('|'):
        columns.pop(0)
    if line.rstrip().endswith('|') and left == len(line.rstrip()):
        columns.pop()
    return columns


def task_links(text):
    links = []
    end = 0
    for match in maps.LINK.finditer(text):
        label, angled, bare, _ = match.groups()
        if not label.strip() or not LINK_SEPARATOR.fullmatch(text[end:match.start()]) or not (angled or bare):
            break
        try:
            destination = maps.link_destination(STORY, re.sub(r'\\([()])', r'\1', angled or bare))
        except (ValueError, maps.MapError):
            break
        if destination is None:
            break
        path, _ = destination
        if (len(path.parts) != 3 or path.parts[0] != 'tasks' or path.name != 'task.md'
                or path.parts[1].startswith('.')):
            break
        links.append(path)
        end = match.end()
    if not LINK_SEPARATOR.fullmatch(text[end:]) or (text and not links):
        raise maps.MapError('Tasks must contain only links to tasks/<work-name>/task.md')
    if len(set(links)) != len(links):
        raise maps.MapError('Tasks contains a repeated task link')
    return tuple(links)


@dataclass(frozen=True)
class Row:
    index: int
    outcome: str
    links: tuple
    task_column: tuple

    def append_task(self, text, work):
        lines = text.splitlines(keepends=True)
        start, stop, current = self.task_column
        original = lines[self.index]
        cell = original[start:stop]
        link = f'[{work}](tasks/{work}/task.md)'
        if current:
            stop = start + len(cell.rstrip())
            addition = ', ' + link
        else:
            addition = ('' if cell else ' ') + link + ' '
        lines[self.index] = original[:stop] + addition + original[stop:]
        return ''.join(lines)


def story_rows(text):
    """Return current-format rows and diagnostics. Older tables without Tasks remain readable."""
    rows, issues = [], []
    if not text.strip():
        return rows, ['Story Map is empty']
    lines = dict(visible_lines(text))
    if not any((heading := maps.ATX_HEADING.match(line)) and heading[1] == '#'
               for line in lines.values()):
        issues.append('Story Map needs a level-one title')
    for index, line in lines.items():
        header = [value for _, _, value in cells(line)]
        if not header or 'Tasks' not in header:
            continue
        if (len(header) < 3 or header[0] != 'Outcome' or header[-1] != 'Tasks' or not all(header)
                or len(set(header)) != len(header)):
            issues.append(f'line {index + 1}: use Outcome, distinct activity columns and final Tasks')
            continue
        divider = cells(lines.get(index + 1, ''))
        if len(divider) != len(header) or not all(DIVIDER.fullmatch(value) for _, _, value in divider):
            issues.append(f'line {index + 2}: Story Map table needs one divider per column')
            continue
        row_index = index + 2
        while columns := cells(lines.get(row_index, '')):
            number = row_index + 1
            row_index += 1
            if len(columns) != len(header):
                issues.append(f'line {number}: expected {len(header)} table cells')
                continue
            outcome = columns[0][2]
            if not outcome:
                issues.append(f'line {number}: Outcome cannot be empty')
            for _, _, value in columns[1:-1]:
                if value and not re.fullmatch(r'[✓○][ \t]+\S.*', value):
                    issues.append(f'line {number}: activity cells must be empty or start with ✓ or ○ and a description')
            try:
                links = task_links(columns[-1][2])
            except maps.MapError as exc:
                issues.append(f'line {number}: {exc}')
                continue
            rows.append(Row(number - 1, outcome, links, columns[-1]))
    return rows, issues


def story_issues(project, text):
    rows, issues = story_rows(text)
    for path in sorted({link for row in rows for link in row.links}):
        current, _ = maps.current_record(project, path)
        if current['text'] is None:
            issues.append(f'links {path}, which does not exist')
    return rows, issues


def pending_selection(project):
    current, _ = maps.current_record(project, PurePosixPath(PENDING))
    if current['text'] is None:
        return None
    try:
        data = json.loads(current['text'])
    except ValueError as exc:
        raise maps.MapError('invalid pending Story Map selection') from exc
    if (not isinstance(data, dict) or set(data) != {'outcome', 'work', 'title'}
            or any(not isinstance(value, str) or not value.strip() or value.splitlines() != [value]
                   or '\x00' in value for value in data.values())
            or not WORK.fullmatch(data['work'])):
        raise maps.MapError('invalid pending Story Map selection')
    return data


def require_row(rows, outcome):
    matching = [row for row in rows if row.outcome == outcome]
    if len(matching) != 1:
        raise maps.MapError('expected exactly one matching outcome in a Story Map table with a Tasks column')
    return matching[0]


def linked_task(project, path):
    current, _ = maps.current_record(project, path)
    if current['text'] is None:
        raise maps.MapError(f'linked task does not exist: {path}')
    text = current['text'].replace('\r\n', '\n')
    header = re.match(r'\A---\n(.*?)\n---(?:\n|\Z)', text, re.S)
    if header:
        states = re.findall(r'^state:[ \t]*(todo|doing|done|cancelled)[ \t]*$', header[1], re.M)
        if len(states) == 1:
            title = re.match(r'\s*# (.+)', text[header.end():])
            return states[0], title[1].strip() if title else None
    raise maps.MapError(f'linked task needs a valid state in its front matter: {path}')


def occupied(project, work):
    try:
        with maps.directory('tasks', project) as tasks:
            os.stat(work, dir_fd=tasks, follow_symlinks=False)
    except FileNotFoundError:
        return False
    return True


def pending_row(project, rows, pending):
    row = require_row(rows, pending['outcome'])
    path = PurePosixPath('tasks', pending['work'], 'task.md')
    if any(link != path and linked_task(project, link)[0] in ('todo', 'doing') for link in row.links):
        raise maps.MapError('pending Story Map selection conflicts with another linked open task')
    return row, path


def select(project, outcome, work, title, create_task):
    """Call only while holding the records lock."""
    pending = pending_selection(project)
    current, mode = maps.current_record(project, STORY)
    if mode is None:
        raise maps.MapError('story-map.md does not exist')
    rows, issues = story_issues(project, current['text'])
    if issues:
        raise maps.MapError('; '.join(issues))
    row = require_row(rows, outcome)
    if pending is not None:
        interrupted, path = pending_row(project, rows, pending)
        if path not in interrupted.links:
            if not occupied(project, pending['work']):
                create_task(project, pending['work'], pending['title'])
            linked_task(project, path)
            recovered = interrupted.append_task(current['text'], pending['work'])
            maps.atomic_write(project, STORY.name, recovered.encode(), mode)
        os.unlink(PENDING, dir_fd=project)
        if pending['outcome'] == outcome:
            return {'status': 'recovered', 'task': str(path)}
        current, mode = maps.current_record(project, STORY)
        rows, _ = story_rows(current['text'])
        row = require_row(rows, outcome)

    open_tasks = [path for path in row.links if linked_task(project, path)[0] in ('todo', 'doing')]
    if len(open_tasks) > 1:
        raise maps.MapError('outcome links more than one open task; choose the task before selecting')
    if open_tasks:
        return {'status': 'reused', 'task': str(open_tasks[0])}
    path = PurePosixPath('tasks', work, 'task.md')
    updated = row.append_task(current['text'], work)
    if occupied(project, work):
        state, existing_title = linked_task(project, path)
        if state not in ('todo', 'doing') or existing_title != title:
            raise maps.MapError('requested task name already exists; choose a new name')
        maps.atomic_write(project, STORY.name, updated.encode(), mode)
        return {'status': 'reused', 'task': str(path)}
    intent = json.dumps({'outcome': outcome, 'work': work, 'title': title}, ensure_ascii=False)
    maps.atomic_write(project, PENDING, intent.encode(), None)
    create_task(project, work, title)
    maps.atomic_write(project, STORY.name, updated.encode(), mode)
    os.unlink(PENDING, dir_fd=project)
    return {'status': 'created', 'task': str(path)}


def product_headings(text):
    return [(index, heading[1], heading[2]) for index, line in visible_lines(text)
            if (heading := maps.ATX_HEADING.match(line))]


def product_outline(text):
    outline = []
    for _, level, heading in product_headings(text):
        if level == '##':
            outline.append((heading, []))
        elif level == '###' and outline:
            outline[-1][1].append(heading)
    return outline


def product_template(sections):
    newline = '\n'
    return ''.join(
        newline * 2 + f'## {section}' + ''.join(
            newline * 2 + f'### {subsection}' + sections.get(subsection, '').rstrip('\r\n')
            for subsection in subsections)
        for section, subsections in PRODUCT_STRUCTURE.items()
    ) + newline


def legacy_sections(text):
    """Locate complete level-two sections, keeping original text and line endings."""
    lines = text.splitlines(keepends=True)
    headings = [(index, title) for index, level, title in product_headings(text) if level == '##']
    ends = [index for index, _ in headings[1:]] + [len(lines)]
    return [(title, ''.join(lines[start:end]), ''.join(lines[start + 1:end]))
            for (start, title), end in zip(headings, ends)]


def legacy_body(body):
    # Reserve level three for the Product hierarchy while retaining nested headings and anchors.
    lines = body.splitlines(keepends=True)
    for index, level, _ in product_headings(body):
        if 3 <= len(level) < 6:
            lines[index] = re.sub(r'^( {0,3})#', r'\1##', lines[index], count=1)
    return ''.join(lines)


def product_fragment(link):
    try:
        url = urlsplit(link)
    except ValueError:
        return None
    if not (url.scheme or url.netloc) and url.path in ('', 'product.md', './product.md'):
        return url


def definitions(text):
    found = {}
    for _, line in visible_lines(text):
        if match := maps.DEFINITION.match(line):
            found.setdefault(match[1].casefold(), line)
    return found


def inherited_definitions(content, source):
    missing = definitions(source)
    for key in definitions(content):
        missing.pop(key, None)
    needed = {}
    for _, line in visible_lines(content):
        if maps.DEFINITION.match(line):
            continue
        for match in maps.LINK.finditer(maps.INLINE_CODE.sub('', line)):
            label, angled, bare, reference = match.groups()
            key = (reference or label).casefold()
            if angled is None and bare is None and key in missing:
                needed[key] = missing[key]
    return '\n'.join(needed.values())


def retarget_extracted_links(extracted, retained_anchors, moved_anchors):
    """Route old self-links to the file that now owns their anchor."""
    lines = extracted.splitlines(keepends=True)
    for index, line in visible_lines(extracted):
        definition = maps.DEFINITION.match(line)
        if definition:
            matches = [definition]
        else:
            line = maps.INLINE_CODE.sub(lambda match: ' ' * len(match[0]), line)
            matches = list(maps.LINK.finditer(line))
        for match in reversed(matches):
            group = 2 if match[2] is not None else 3
            if not match[group] or not (url := product_fragment(match[group])):
                continue
            fragment = unquote(url.fragment)
            if fragment in moved_anchors:
                target = ''
            elif fragment in retained_anchors:
                target = 'product.md'
            else:
                continue
            start, end = match.span(group)
            destination = target + (f'?{url.query}' if url.query else '') + f'#{url.fragment}'
            lines[index] = lines[index][:start] + destination + lines[index][end:]
    return ''.join(lines)


def old_product_plan(text, standalone):
    legacy = legacy_sections(text)
    mapped = {'Goal': 'Goal', 'Users and scenes': 'Scenes',
              'Principles': 'Product Principles', 'Not doing': 'Non-goals'}
    recognized = set(mapped) | {'Works now', 'Open questions'}
    by_name = {}
    for name, original, body in legacy:
        key = 'Story Map' if name.casefold() in EMBEDDED_STORY else name
        if key not in recognized | {'Story Map'} or key in by_name:
            raise maps.MapError(f'legacy Product heading needs review: {name}')
        by_name[key] = (original, body)
    if not legacy:
        raise maps.MapError('Product does not have recognizable legacy sections')

    findings = []
    original, questions = by_name.get('Open questions', ('', ''))
    if questions.strip():
        findings.append({
            'section': 'Open questions',
            'destination': 'Review for an existing task’s Results and open, its log or approved follow-up.',
            'status': 'needs-review',
            'text': questions.strip(),
        })
    works_now, availability = by_name.get('Works now', ('', ''))
    if availability.strip():
        findings.append({
            'section': 'Works now',
            'destination': 'story-map.md',
            'status': 'legacy-evidence',
        })
    embedded, embedded_body = by_name.get('Story Map', ('', ''))
    if not embedded_body.strip():
        embedded = ''
    extracted = embedded
    if availability.strip():
        heading, _, rest = works_now.partition('\n')
        history = heading.replace('Works now', 'Legacy Works now', 1) + '\n<a id="works-now"></a>\n' + rest
        extracted = extracted.rstrip('\r\n') + ('\n\n' if extracted else '') + history

    first_section = next(index for index, level, _ in product_headings(text) if level == '##')
    prefix = ''.join(text.splitlines(keepends=True)[:first_section]).rstrip('\r\n')
    sections = {}
    for name, subsection in mapped.items():
        if name in by_name:
            body = by_name[name][1]
            if name in ('Users and scenes', 'Not doing'):
                slug = 'users-and-scenes' if name == 'Users and scenes' else 'not-doing'
                body = f'\n<a id="{slug}"></a>\n' + body
            sections[subsection] = legacy_body('\n' + body)
    updated = prefix + product_template(sections)
    if inherited := inherited_definitions(updated, text):
        updated += '\n' + inherited + '\n'

    draft = standalone
    if extracted:
        retained = maps.markdown_anchors(updated)
        moved = maps.markdown_anchors(extracted)
        if any((url := product_fragment(link)) and unquote(url.fragment) in moved - retained
               for link, _ in maps.local_links(updated)):
            raise maps.MapError('Product links to a moving Story Map anchor; reconcile the reference first')
        extracted = retarget_extracted_links(extracted, retained, moved)
        original_map = retarget_extracted_links(embedded, retained, moved).rstrip('\r\n')
        inherited = retarget_extracted_links(inherited_definitions(extracted, text), retained, moved)
        if standalone is None:
            # Choose a title that does not steal an anchor from the extracted headings.
            name = 'Story Map'
            while maps.markdown_anchors('# ' + name) & maps.markdown_anchors(extracted):
                name += ' record'
            draft = '# ' + name + '\n\n' + (inherited + '\n\n' if inherited else '') + extracted.rstrip('\r\n') + '\n'
        elif original_map and not contains_sections(standalone, original_map):
            raise maps.MapError('embedded and standalone Story Maps differ; reconcile both records')
        if standalone is not None and availability.strip():
            history = retarget_extracted_links(history, retained, moved)
            stored = [body.strip() for name, _, body in legacy_sections(standalone) if name == 'Legacy Works now']
            history_body = history.split('\n', 1)[1].strip()
            if stored and stored != [history_body]:
                raise maps.MapError('legacy Works now evidence differs from the standalone Story Map')
            if not stored:
                draft = standalone.rstrip('\r\n') + '\n\n' + history.rstrip('\r\n') + '\n'
        if standalone is not None and inherited:
            saved = definitions(draft)
            needed = definitions(inherited)
            if any(key in saved and saved[key].strip() != line.strip() for key, line in needed.items()):
                raise maps.MapError('embedded and standalone Story Map link definitions differ')
            missing = [line for key, line in needed.items() if key not in saved]
            if missing:
                lines = draft.splitlines(keepends=True)
                first = next((index for index, level, _ in product_headings(draft) if level == '##'), len(lines))
                before = ''.join(lines[:first]).rstrip('\r\n')
                draft = before + '\n\n' + '\n'.join(missing) + '\n\n' + ''.join(lines[first:])

    return updated, draft, findings


def contains_sections(text, subset):
    expected = [(name, body.rstrip('\r\n')) for name, _, body in legacy_sections(subset)]
    current = [(name, body.rstrip('\r\n')) for name, _, body in legacy_sections(text)]
    return bool(expected) and any(current[index:index + len(expected)] == expected for index in range(len(current)))
