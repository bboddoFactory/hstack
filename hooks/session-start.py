"""Report fresh local context and, for an identified lead, a read-only offer."""
import json
import os
import socket
import sys
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'records'))
import identity
import lifecycle
import maps
import onboarding
import records


def session_host(event):
    # Codex also sets CLAUDE_PLUGIN_ROOT. A parent shell's thread ID can
    # belong to another conversation. Prefer this event's own transcript.
    sid = event.get('session_id')
    path = event.get('transcript_path')
    if isinstance(path, str) and path and isinstance(sid, str) and sid:
        name = Path(path).name
        if name.startswith('rollout-') and name.endswith(('-' + sid + '.jsonl', '_' + sid + '.jsonl')):
            return 'codex', True
        if name == sid + '.jsonl':
            return 'claude', True
        return 'unknown', False
    if os.environ.get('CODEX_PLUGIN_ROOT') or (sid and sid == os.environ.get('CODEX_THREAD_ID')):
        return 'codex', False
    if os.environ.get('CLAUDE_PLUGIN_ROOT'):
        return 'claude', False
    return 'unknown', False


def session_role(event, identified):
    if event.get('agent_id') or event.get('agent_type'):
        return 'delegate'
    signals = {signal for signal in (event.get('role'), os.environ.get('HSTACK_ROLE'))
               if isinstance(signal, str) and signal}
    if not signals and identified:
        return 'lead'
    if len(signals) == 1 and signals <= {'lead', 'delegate'}:
        return signals.pop()
    return 'unknown'


def session_task(store, project, checkout, runtime, session):
    """A conversation hint only. The Owner verifies grants before any edit."""
    if not project or not isinstance(session, str) or not session or runtime == 'unknown':
        return None
    try:
        metadata = identity.read(store / project / identity.METADATA)
        if not metadata:
            return None
        found = []
        with maps.directory(store / project) as base, maps.directory('tasks', base) as tasks:
            for key in os.listdir(tasks):
                if not identity.valid_key(key):
                    continue
                with maps.directory(key, tasks) as folder:
                    workspace = lifecycle.load_workspace(folder, metadata['id'])
                    if workspace['lead'] != dict(provider=runtime, session=session):
                        continue
                    lead = lifecycle.binding(workspace, 'lead')
                    if lead and lead['path'] == checkout and lifecycle.read_task(folder)[2][1] == 'doing':
                        found.append(key)
        return found[0] if len(found) == 1 else None
    except (identity.IdentityError, lifecycle.LifecycleError, maps.MapError, OSError, ValueError):
        return None


def context(event):
    if not isinstance(event, dict) or event.get('hook_event_name') != 'SessionStart':
        return None
    source = event.get('source')
    if source not in ('startup', 'clear', 'resume', 'compact'):
        return None
    raw_cwd = event.get('cwd')
    if not isinstance(raw_cwd, str) or '\0' in raw_cwd or not Path(raw_cwd).is_absolute():
        return None
    session_id = event.get('session_id')
    runtime, identified = session_host(event)
    role = session_role(event, identified)
    store = Path(records.root())
    cwd = Path(raw_cwd).resolve(strict=True)
    project = worktree = None
    try:
        project = identity.resolve(store, cwd, registered=True)
    except (identity.IdentityError, OSError):
        pass
    try:
        git_root = identity.git(cwd, 'rev-parse', '--show-toplevel')
        if git_root.returncode == 0:
            worktree = git_root.stdout.removesuffix('\n')
    except OSError:
        pass
    task = None if role == 'delegate' else session_task(
        store, project, worktree or str(cwd), runtime, session_id)
    if task and role == 'unknown' and not (event.get('role') or os.environ.get('HSTACK_ROLE')):
        role = 'lead'
    context = {'runtime': runtime, 'host': socket.gethostname(), 'project': project,
               'worktree': worktree, 'task': task, 'role': role}
    message = 'Current hstack session context: ' + json.dumps(context, ensure_ascii=False)
    if (source == 'startup' and role == 'lead' and isinstance(session_id, str) and session_id.strip()):
        try:
            result = onboarding.status(store, cwd)
        except (identity.IdentityError, maps.MapError, onboarding.OnboardingError, OSError):
            return message
        if result['onboarding'] in ('start', 'resume'):
            message += ('\nOnboarding eligibility: ' + json.dumps(result, ensure_ascii=False)
                        + '\nWhen the request concerns this project, offer to start or resume onboarding, '
                          'skip this session, or stop automatic offers for this project. Wait for acceptance '
                          'before opening a task or inspecting project material. Keep a session skip in '
                          'conversation context. Permanent opt-out requires the user to choose it explicitly.')
    return message


if __name__ == '__main__':
    try:
        message = context(json.load(sys.stdin))
    except (ValueError, OSError, RuntimeError):
        message = None
    if message:
        print(json.dumps({'hookSpecificOutput': {'hookEventName': 'SessionStart', 'additionalContext': message}}))
