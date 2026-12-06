#!/bin/bash
# Add the reminder from reminder.md to the main agent's context on each user message (UserPromptSubmit).
# Put the [Picking up] line first if at least 10 minutes have passed since the previous user message in this session.
# Store the timestamp in a file for each session ID so concurrent sessions stay independent.
# A subagent completion notice does not signal the user's return, so leave the timestamp alone.
# With no session ID, add only the reminder.
# Read hook input from standard input. Passing it as an argument makes the hook fail on long messages.
python3 -I -c "$(cat <<'PY'
import json, os, re, sys, time

GAP = 600
text = open(sys.argv[1], encoding='utf-8').read().strip()
try:
    data = json.loads(sys.stdin.read() or '{}')
except ValueError:
    data = {}
if not isinstance(data, dict):
    data = {}
sid = str(data.get('session_id') or '')
prompt = str(data.get('prompt') or '')
if sid and re.fullmatch(r'[A-Za-z0-9_-]+', sid) and not prompt.lstrip().startswith('<task-notification>'):
    folder = os.path.expanduser('~/.cache/hstack/last-prompt')
    path = os.path.join(folder, sid)
    now = time.time()
    try:
        last = float(open(path).read().strip())
    except (OSError, ValueError):
        last = None
    try:
        os.makedirs(folder, exist_ok=True)
        with open(path, 'w') as f:
            f.write(str(now))
    except OSError:
        pass
    if last is not None and now - last >= GAP:
        minutes = int((now - last) // 60)
        gap = f'{minutes // 60} h {minutes % 60} min' if minutes >= 60 else f'{minutes} min'
        text = (f'[Picking up] The user returned to this session after {gap}. Before answering, state the current work item '
                'and its task file path, what was in progress, and any open decisions. If this session has no current work item, say so.\n\n' + text)
print(json.dumps({'hookSpecificOutput': {'hookEventName': 'UserPromptSubmit', 'additionalContext': text}}, ensure_ascii=False))
PY
)" "$(dirname "$0")/reminder.md"
