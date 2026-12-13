#!/usr/bin/env python3
"""Check an issue draft for this computer's real names before it goes to the public repository.

Usage: python3 check.py <draft>...

The real names are: project and work item folder names under the records root (except the
hstack project's own name, which is the product), the home path and user name, the host name,
git's user.name and user.email, the hub hosts (HSTACK_HUB_HOSTS, or the hub's launchd setting),
this computer's Tailscale name, and every real name and private word in the alias map
(HSTACK_ISSUE_ALIASES, default ~/.local/share/hstack/issue-aliases.json):

    {"aliases": {"<real name>": "project-a"}, "private": ["<private word>"]}

Prints "<draft>: <real name>" for each one found and exits 1; exits 0 when none is found.
"""
import json
import os
import re
import socket
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
HSTACK = os.path.join(HERE, '..', '..', '..', 'bin', 'hstack')
PRODUCT = 'hstack'
HUB_PLIST = os.path.expanduser('~/Library/LaunchAgents/com.hstack.hub.plist')


def run(args):
    try:
        return subprocess.run(args, capture_output=True, text=True, timeout=10).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ''


def record_names():
    root = run([sys.executable, HSTACK, 'records', 'where'])
    if not os.path.isdir(root):
        return []
    names = []
    for project in os.listdir(root):
        folder = os.path.join(root, project)
        if project.startswith('.') or not os.path.isdir(folder):
            continue
        if project != PRODUCT:
            names.append(project)
        tasks = os.path.join(folder, 'tasks')
        if os.path.isdir(tasks):
            names += [w for w in os.listdir(tasks) if not w.startswith('.')]
    return names


def hub_hosts():
    hosts = os.environ.get('HSTACK_HUB_HOSTS', '')
    if not hosts and os.path.isfile(HUB_PLIST):
        m = re.search(r'<key>HSTACK_HUB_HOSTS</key>\s*<string>([^<]*)</string>', open(HUB_PLIST, encoding='utf-8').read())
        hosts = m.group(1) if m else ''
    hosts = [h.strip() for h in hosts.split(',') if h.strip()]
    return hosts + [h.split('.')[0] for h in hosts]


def tailscale_name():
    try:
        name = json.loads(run(['tailscale', 'status', '--json']) or '{}').get('Self', {}).get('DNSName', '')
    except ValueError:
        return []
    name = name.rstrip('.')
    return [name, name.split('.')[0]] if name else []


def alias_names():
    path = os.environ.get('HSTACK_ISSUE_ALIASES') or os.path.expanduser('~/.local/share/hstack/issue-aliases.json')
    try:
        data = json.load(open(path, encoding='utf-8'))
    except (OSError, ValueError):
        return []
    return list(data.get('aliases', {})) + list(data.get('private', []))


def real_names():
    home = os.path.expanduser('~')
    host = socket.gethostname()
    names = record_names() + alias_names() + hub_hosts() + tailscale_name()
    names += [home, os.path.basename(home), host, host.split('.')[0]]
    names += [run(['git', 'config', '--global', key]) for key in ('user.name', 'user.email')]
    return sorted({n for n in names if len(n) >= 3}, key=len, reverse=True)


def main(drafts):
    if not drafts:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    names = real_names()
    found = False
    for draft in drafts:
        text = open(draft, encoding='utf-8').read()
        for name in names:
            # a name counts when it stands alone, not inside a longer word
            if re.search(r'(?<![A-Za-z0-9])' + re.escape(name) + r'(?![A-Za-z0-9])', text, re.I):
                print(f'{draft}: {name}')
                found = True
    return 1 if found else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
