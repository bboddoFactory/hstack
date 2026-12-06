#!/usr/bin/env python3
"""Apply shared basics to the managed part of Codex's global instructions."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shlex
import shutil
import tempfile
from datetime import datetime, timezone

START = '<!-- hstack:basics:start -->'
END = '<!-- hstack:basics:end -->'


def render(root):
    files = sorted((root / 'always').glob('[0-9]*.md')) + [root / 'always' / 'work-frame.md']
    source = '\n\n'.join(f'File: always/{f.name}\n' + f.read_text(encoding='utf-8').rstrip() for f in files) + '\n'
    version = json.loads((root / '.claude-plugin/plugin.json').read_text())['version']
    marketplace = json.loads((root / '.claude-plugin/marketplace.json').read_text())
    versions = [p['version'] for p in marketplace['plugins'] if p['name'] == 'hstack']
    if versions != [version]:
        raise ValueError('The plugin and marketplace versions differ.')
    if START in source or END in source:
        raise ValueError('The source cannot contain managed section markers.')
    body = f'hstack root: {root}\n{source}'
    # Resolve Markdown file references relative to hstack.
    def link(match):
        value = match.group(1)
        if value.startswith(('http:', 'https:', '/', '#', '~')):
            return match.group(0)
        return '](' + (root / value).as_posix() + ')'
    body = re.sub(r'\]\(([^\s)]+)\)', link, body)
    digest = hashlib.sha256(source.encode()).hexdigest()
    rendered_digest = hashlib.sha256(body.encode()).hexdigest()
    metadata = json.dumps({'version': version, 'root': str(root),
                           'source_sha256': digest, 'rendered_sha256': rendered_digest},
                          ensure_ascii=False)
    return f'{START}\n<!-- {metadata} -->\n{body.rstrip()}\n{END}'


def merge(old, block):
    if not old.count(START) and not old.count(END):
        return old + ('\n\n' if old and not old.endswith('\n\n') else '') + block + '\n'
    if old.count(START) != 1 or old.count(END) != 1:
        raise ValueError('Managed section markers are missing or duplicated. The file was left unchanged.')
    begin, end = old.index(START), old.index(END)
    if begin >= end:
        raise ValueError('Managed section markers are in the wrong order.')
    return old[:begin] + block + old[end + len(END):]


HSTACK_HOOKS = (
    ('UserPromptSubmit', 'bash', 'hooks/remind.sh'),
    ('Stop', 'python3', 'hooks/records-check.py'),
)


def is_managed_hook(hook, executable, script):
    command = hook.get('command')
    if hook.get('type') != 'command' or not isinstance(command, str):
        return False
    try:
        args = shlex.split(command)
    except ValueError:
        return False
    if len(args) < 2 or Path(args[0]).name != executable:
        return False
    return args[1] == script or args[1].endswith('/' + script)


def merge_hooks(old_text, root):
    """Register one copy of each hstack hook, keeping every other hook."""
    data = json.loads(old_text) if old_text.strip() else {}
    hooks = data.setdefault('hooks', {})
    for event, executable, script in HSTACK_HOOKS:
        path = str(root / script)
        quoted_path = shlex.quote(path)
        if quoted_path == path:
            quoted_path = f"'{path}'"
        expected_hook = {'type': 'command', 'command': f'{executable} {quoted_path}', 'timeout': 10}
        groups = []
        found = False
        for group in hooks.get(event, []):
            original = group.get('hooks', [])
            remaining = []
            for hook in original:
                if not is_managed_hook(hook, executable, script):
                    remaining.append(hook)
                elif hook == expected_hook and not group.get('matcher') and not found:
                    remaining.append(hook)
                    found = True
            if remaining == original:
                groups.append(group)
            elif remaining:
                groups.append({**group, 'hooks': remaining})
        if not found:
            groups.append({'hooks': [expected_hook]})
        hooks[event] = groups
    return json.dumps(data, ensure_ascii=False, indent=2) + '\n'


def write_atomic(target, text, prefix):
    if target.exists():
        stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
        backup = target.with_name(target.name + '.backup-' + stamp)
        shutil.copy2(target, backup)
        print(f'Backup: {backup}')
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(dir=target.parent, prefix=prefix)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as output:
            output.write(text)
        if target.exists():
            os.chmod(name, target.stat().st_mode & 0o777)
        os.replace(name, target)
    finally:
        if os.path.exists(name):
            os.unlink(name)
    if target.read_text(encoding='utf-8') != text:
        raise ValueError(f'Saved contents differ from the expected contents: {target}')


def sync_hooks(root, codex_home, check):
    """Codex runs hooks only after the user trusts them once in an interactive session."""
    target = codex_home / 'hooks.json'
    old = target.read_text(encoding='utf-8') if target.exists() else ''
    expected = merge_hooks(old, root)
    names = ' and '.join(f'{event} ({script})' for event, _, script in HSTACK_HOOKS)
    if old.strip() and json.loads(old) == json.loads(expected):
        print(f'Hstack hooks {names} are up to date in {target}.')
        return 0
    if check:
        print(f'Hstack hooks {names} need an update in {target}.')
        return 1
    write_atomic(target, expected, '.hstack-hooks-')
    print(f'Registered Hstack hooks {names} in {target}.')
    print('Open Codex interactively and approve the hooks so they can run.')
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Check whether the file is up to date without changing it')
    parser.add_argument('--target', type=Path, help='Output file for testing (default: Codex global file)')
    args = parser.parse_args()
    root = Path(__file__).resolve().parent.parent
    codex_home = Path(os.environ.get('CODEX_HOME') or Path.home() / '.codex').expanduser()
    target = (args.target or codex_home / 'AGENTS.md').expanduser().absolute()
    override = codex_home / 'AGENTS.override.md'
    if args.target is None and override.exists() and override.read_text().strip():
        raise ValueError('The global AGENTS.override.md takes precedence. Check the target path first.')
    old = target.read_text(encoding='utf-8') if target.exists() else ''
    expected = merge(old, render(root))
    if args.check:
        if old != expected:
            print(f'Update needed: {target}')
            status = 1
        else:
            print(f'Contents and paths match the latest version: {target}')
            status = 0
    elif expected == old:
        print(f'Already up to date: {target}')
        status = 0
    else:
        write_atomic(target, expected, '.hstack-agents-')
        print(f'Update complete: {target} ({len(expected.encode())} bytes)')
        status = 0
    if args.target is not None:
        return status
    return max(status, sync_hooks(root, codex_home, args.check))


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except (ValueError, OSError, KeyError) as error:
        print(f'Error: {error}')
        raise SystemExit(2)
