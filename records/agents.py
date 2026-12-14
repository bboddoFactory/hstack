"""Resolve delegates and submit supervised Herdr worker operations."""

import argparse
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import shlex
import stat
import subprocess
import sys
import uuid

from identity import valid_key
from lifecycle import TERMINAL


ROOT = Path(__file__).resolve().parents[1]
CODEX_FAMILIES = {"astra", "luna", "sol", "terra"}
CLAUDE_FAMILIES = {"fable", "haiku", "opus", "sonnet"}
EFFORTS = {
    "claude": {"low", "medium", "high", "xhigh", "max"},
    "codex": {"minimal", "low", "medium", "high", "xhigh", "max"},
}
REQUEST_ID = re.compile(r"[0-9a-f]{32}")
MAX_MARKDOWN = 256 * 1024
REPORT_STATUS = re.compile(r"done|(done-with-concerns|needs-context|blocked)(?:[\s:—.-].*)?")
# A version 1 owner can silently ignore the managed fields and launch a legacy worker.
MANAGED_LAUNCH_VERSION = 2


class AgentError(Exception):
    """Refuse an operation before requesting side effects."""


def parser_for(action):
    parser = argparse.ArgumentParser(prog=f"hstack agent {action}", allow_abbrev=False)
    if action == "run":
        parser.description = (
            "Start a delegate. Herdr requires a lead terminal and a bound checkout. "
            "Submit once to the target service and return its worker receipt. "
            "Outside Herdr and for --eval, stream the headless provider output."
        )
        parser.add_argument("--family", required=True, type=str.lower,
                            choices=sorted(CODEX_FAMILIES | CLAUDE_FAMILIES))
        parser.add_argument("--effort", required=True, help="Reasoning effort for the selected family")
        parser.add_argument("--role", required=True, help="Worker role from the delegation skill")
        parser.add_argument("--assignment", required=True, help="Short description for the request list")
        parser.add_argument("--request", required=True, help="Path to the approved Markdown request")
        parser.add_argument("--cwd", help="Working directory for headless runs (defaults to current directory)")
        parser.add_argument("--checkout", help="Verified Herdr checkout ID")
        parser.add_argument("--project", help="Herdr task's Hstack project UUID")
        parser.add_argument("--task", help="Herdr task folder key")
        parser.add_argument("--grant", help="Herdr checkout grant")
        parser.add_argument("--request-id", help="Managed operation ID (32 lowercase hexadecimal digits)")
        parser.add_argument("--eval", action="store_true", help="Run a headless evaluation inside or outside Herdr")
    else:
        parser.description = "After reviewing a report, ask the service to end only the worker owned by this lead."
        parser.add_argument("worker", help="Local worker terminal address from the launch receipt")
        parser.add_argument("--launch", required=True, help="Original request ID from the launch receipt")
    parser.add_argument("--report", required=True, help="Markdown report path")
    parser.add_argument("--dry-run", action="store_true", help="Validate and print the plan without launching or contacting Herdr")
    return parser


def label(value, name, limit):
    if not value or len(value) > limit or not value.isprintable() or value != value.strip():
        raise AgentError(f"{name} must be 1–{limit} printable characters without surrounding space")
    return value


def markdown_path(value, name):
    label(value, name, 4096)
    path = Path(value)
    if path.suffix != ".md" or path.is_symlink():
        raise AgentError(f"{name} must be a Markdown file, without a symbolic link")
    try:
        return path.parent.resolve(strict=True) / path.name
    except (OSError, RuntimeError):
        raise AgentError(f"{name} parent must be an existing directory") from None


def read_markdown(path, name, *, missing_ok=False):
    # A FIFO or symlink supplied as a request/report must not block or redirect a run.
    try:
        info = path.lstat()
    except FileNotFoundError:
        if missing_ok:
            return None
        raise AgentError(f"{name} does not exist") from None
    if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
        raise AgentError(f"{name} must be a regular Markdown file with no additional links")
    flags = os.O_RDONLY | getattr(os, "O_NONBLOCK", 0) | getattr(os, "O_NOFOLLOW", 0)
    fd = os.open(path, flags)
    with os.fdopen(fd, "rb") as stream:
        opened = os.fstat(stream.fileno())
        if (not stat.S_ISREG(opened.st_mode) or opened.st_nlink != 1
                or (opened.st_dev, opened.st_ino) != (info.st_dev, info.st_ino)):
            raise AgentError(f"{name} changed while being opened")
        raw = stream.read(MAX_MARKDOWN + 1)
    if len(raw) > MAX_MARKDOWN:
        raise AgentError(f"{name} is too large")
    if b"\0" in raw:
        raise AgentError(f"{name} must contain text")
    try:
        return raw.decode("utf-8")
    except UnicodeError:
        raise AgentError(f"{name} must be UTF-8 Markdown") from None


def report_status(path):
    text = read_markdown(path, "report").strip()
    last_line = text.splitlines()[-1] if text else ""
    status = REPORT_STATUS.fullmatch(last_line.strip())
    if not status or not text[: -len(last_line)].strip():
        raise AgentError("report must contain evidence and end with a delegate status")
    return status[1] or "done"


def model_for(family, effort):
    provider = "claude" if family in CLAUDE_FAMILIES else "codex"
    if effort not in EFFORTS[provider]:
        raise AgentError(f"unsupported effort for {family}")
    if provider == "claude":
        return provider, family
    result = subprocess.run(
        ["sh", str(ROOT / "scripts" / "codex-model.sh"), family],
        capture_output=True, text=True, timeout=10,
    )
    model = result.stdout.strip()
    if result.returncode or not re.fullmatch(rf"gpt-\d+(?:\.\d+)*-{family}", model, re.I):
        raise AgentError(f"no available Codex model for family {family}; check the local model list")
    return provider, model


def herdr_context():
    return any(os.environ.get(key) for key in ("HC_TERMINAL_ID", "HERDR_ENV", "HSTACK_OWNER"))


def lead_terminal():
    lead = os.environ.get("HC_TERMINAL_ID", "")
    if not lead and os.environ.get("HERDR_ENV"):
        raise AgentError(
            "HC_TERMINAL_ID is missing. Run inside the Herdr lead terminal. "
            "For Codex, start or resume the lead with codex --no-daemon."
        )
    if not TERMINAL.fullmatch(lead):
        raise AgentError("a managed worker requires a local Herdr lead terminal")
    return lead


def owner_directory():
    override = os.environ.get("HSTACK_OWNER")
    app = os.environ.get("HERDR_APP_HOME")
    if override is not None:
        path = Path(override)
    elif app:
        profile = Path(app)
        nested = profile / "owner"
        path = profile.parent / "owner" if profile.name == "app" and not os.path.lexists(nested) else nested
    else:
        raise AgentError("the Herdr Sidebar owner directory is unavailable")
    if not path.is_absolute():
        raise AgentError("the Herdr Sidebar owner directory must be absolute")
    return path


def delegate_prompt(args, request, report, *, lead=None, context):
    routing = (
        f"Lead terminal: {lead} on this Herdr target. Use the identity verified by the launcher "
        "in the Herdr launch receipt appended below. If missing or conflicting, stop with needs-context. "
        "Do not repeat terminal discovery or read other panes. For an authorized lead message use "
        "hc send to that lead. If sandbox access to the socket is required, request one-time "
        "approval for that exact send before executing it. Never retry an uncertain send. "
        "Send decision questions to that lead with evidence and impact, then "
        "end this turn and wait in the same session. If the lead cannot be reached, leave the "
        "issue pending and report needs-context. Prompt the user directly only for a verified "
        "execution permission block on an assigned action. A tool name, waiting indicator or "
        "generic blocked state does not verify a permission block. A permission grant does not "
        "authorize a scope or design change. Read other panes only if the assignment explicitly "
        "permits it. Clarify an ambiguous target without reading it. Never send commands to "
        "other panes. Notify the lead with the report path on completion and stay available "
        "for review and corrections in this session."
        if lead else
        "Record decisions outside your assignment as needs-context in the report for the lead. "
        "Keep execution permission requests within the configured provider policy."
    )
    return (
        f"You are the delegated worker for role {args.role}. Assignment: {args.assignment}.\n"
        f"Execution context: {context}.\n"
        f"Read and follow the approved request at {json.dumps(str(request), ensure_ascii=False)}. "
        "The lead confirms the scope and outcome before delegation. Work only within the "
        "approved scope and permissions. Decide private implementation details "
        "within scope and preserve any stricter stop rules. Never redelegate. "
        "Handle follow-ups according to the assignment and permissions without inferring the "
        "sender or expanding your authority. Record course changes and their effects.\n"
        f"{routing}\n"
        f"Write your report in English to {json.dumps(str(report), ensure_ascii=False)}. "
        "Append evidence as you work. State what you ran, read or reasoned, give evidence the "
        "lead can check and identify unverified outcomes. Keep secrets and personal data out. "
        "Preserve the report during follow-ups. End it with done, done-with-concerns, blocked "
        "or needs-context, adding a sentence when the status is not done."
    )


def emit(state, **fields):
    print(json.dumps({"state": state, **fields}, ensure_ascii=False))


def submit_worker(owner, request_id, **payload):
    """Use the installed Sidebar client's transport and keep the caller's peer identity."""
    root = owner.lstat()
    if (not stat.S_ISDIR(root.st_mode)
            or (os.name == "posix" and (root.st_uid != os.geteuid() or root.st_mode & 0o022))):
        raise AgentError("the Sidebar owner directory is not trusted")
    source = owner / "client.py"
    info = source.lstat()
    if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1
            or (os.name == "posix" and (info.st_uid != os.geteuid() or info.st_mode & 0o022))):
        raise AgentError("the Sidebar client is not a trusted local file")
    spec = importlib.util.spec_from_file_location("_hstack_sidebar_client", source)
    client = importlib.util.module_from_spec(spec)
    sys.path.insert(0, str(owner))  # Windows client imports its paired runtime module.
    try:
        spec.loader.exec_module(client)
        return client.submit(owner, request_id, **payload)
    finally:
        sys.path.pop(0)


def managed(owner, request_id, operation, payload, *, dry_run, plan):
    if dry_run:
        emit("planned", mode="managed", request_id=request_id, **plan)
        return 0
    try:
        reply = submit_worker(owner, request_id, op=operation, **payload)
    except PermissionError:
        emit("uncertain", request_id=request_id,
             message="Sidebar access failed with a permission error. Check the lead's access "
                     "to the Owner and reconcile the same request ID before proceeding.")
        return 1
    except (OSError, ValueError, KeyError, TypeError, ImportError, SyntaxError):
        reply = None
    if isinstance(reply, dict) and reply.get("ok") is True:
        if operation == "acceptWorker":
            emit("accepted", request_id=request_id, **plan)
            return 0
        worker = reply.get("worker")
        if isinstance(worker, str) and TERMINAL.fullmatch(worker) and worker != payload["lead"]:
            emit("launched", request_id=request_id, worker=worker, **plan)
            return 0
    if isinstance(reply, dict) and reply.get("ok") is False and reply.get("state") in ("blocked", "refused"):
        emit("blocked", request_id=request_id, message="The Sidebar service refused the worker operation.")
        return 1
    emit("uncertain", request_id=request_id,
         message="The Sidebar service did not confirm the operation. Reconcile the same request ID before proceeding.")
    return 1


def run_headless(args, provider, model, request, report, plan):
    try:
        cwd = Path(args.cwd or Path.cwd()).resolve(strict=True)
    except (OSError, RuntimeError):
        raise AgentError("the working directory does not exist") from None
    if not cwd.is_dir():
        raise AgentError("the working directory must be a directory")
    mode = "eval" if args.eval else "headless"
    if args.dry_run:
        emit("planned", mode=mode, cwd=str(cwd), **plan)
        return 0
    prompt = delegate_prompt(args, request, report, context=f"{mode} in {cwd}")
    if provider == "claude":
        argv = ["claude", "-p", "--model", model, "--effort", args.effort, "--safe-mode",
                "--no-session-persistence", "--permission-mode", "acceptEdits", "--output-format",
                "json", "--add-dir", str(request.parent), "--", prompt]
    else:
        argv = ["codex", "exec", "-m", model, "-c", f"model_reasoning_effort={args.effort}",
                "--sandbox", "workspace-write", "--add-dir", str(request.parent), "--json",
                "--skip-git-repo-check", "--", prompt]
    result = subprocess.run(argv, cwd=cwd, stdin=subprocess.DEVNULL, env=dict(os.environ, HSTACK_ROLE="delegate"))
    if result.returncode:
        raise AgentError(f"{provider} exited with status {result.returncode}; check its output")
    status = report_status(report)
    if status in ("blocked", "needs-context"):
        raise AgentError(f"delegate reported {status}; review its report before proceeding")
    return 0


def run(args):
    request = markdown_path(args.request, "request")
    report = markdown_path(args.report, "report")
    if request == report or request.parent != report.parent:
        raise AgentError("report must be a distinct file in the request directory")
    if not read_markdown(request, "request").strip():
        raise AgentError("request must contain the approved assignment")
    if read_markdown(report, "report", missing_ok=True) is not None:
        raise AgentError("report already exists; preserve it for review")
    label(args.role, "role", 64)
    label(args.assignment, "assignment", 160)
    provider, model = model_for(args.family, args.effort)
    plan = dict(provider=provider, model=model, family=args.family, effort=args.effort, role=args.role,
                assignment=args.assignment, request=str(request), report=str(report))
    managed_fields = (args.checkout, args.project, args.task, args.grant, args.request_id)
    if args.eval or not herdr_context():
        if any(value is not None for value in managed_fields):
            raise AgentError("Herdr binding options require a managed Herdr run")
        return run_headless(args, provider, model, request, report, plan)

    import closure
    import identity
    import lifecycle
    import maps
    import records

    store = Path(records.root()).resolve()
    if request.is_relative_to(store):
        parts = request.relative_to(store).parts
        if len(parts) < 4 or parts[1] != "tasks":
            raise AgentError("use a request in the assigned task folder")
        key, _, task = parts[:3]
        try:
            with lifecycle.task_records(store, key, task) as folder:
                closure.refuse_admission(folder)
                if lifecycle.read_task(folder)[2][1] != "doing":
                    raise AgentError("start this task before delegating")
                project_id = lifecycle.project_id(store, key)
                workspace = lifecycle.load_workspace(folder, project_id)
                binding = lifecycle.binding(workspace, "lead")
                if workspace.get("pending"):
                    raise AgentError("a checkout claim is pending. Reconcile the original request before delegating")
                if not binding:
                    command = shlex.join(["hstack", "task", "start", key, task, "--here"])
                    message = (
                        "This task is open but unbound. Managed delegation requires a lead checkout. "
                        "After confirming the intended Git checkout with the user, run "
                        f"this command and verify the returned checkout before retrying: {command}"
                    )
                    try:
                        lead_terminal()
                    except AgentError as error:
                        raise AgentError(f"{error} {message}") from None
                    raise AgentError(message)
                for field, value in (("task", task), ("project", project_id),
                                     ("grant", binding["grant"]), ("checkout", binding["checkout"])):
                    if getattr(args, field) not in (None, value):
                        raise AgentError("the requested worker belongs to a different checkout")
                    setattr(args, field, value)
                return run_managed(args, request, report, plan, provider, model)
        except (closure.CloseError, identity.IdentityError, lifecycle.LifecycleError, maps.MapError) as error:
            raise AgentError(str(error)) from error
    return run_managed(args, request, report, plan, provider, model)


def run_managed(args, request, report, plan, provider, model):
    lead = lead_terminal()
    owner = owner_directory()
    if args.cwd is not None:
        raise AgentError("the Sidebar service selects the managed working directory from the checkout")
    checkout = label(args.checkout, "checkout", 100)
    task = label(args.task, "task", 100)
    if not valid_key(task):
        raise AgentError("task must be a task folder key")
    try:
        project = str(uuid.UUID(args.project or ""))
    except ValueError:
        raise AgentError("project must be the Hstack project UUID") from None
    if not REQUEST_ID.fullmatch(args.grant or ""):
        raise AgentError("a verified checkout grant is required")
    if args.request_id is not None and not REQUEST_ID.fullmatch(args.request_id):
        raise AgentError("request ID must be 32 lowercase hexadecimal digits")
    context = f"Herdr project {project}, task {task}, checkout {checkout}"
    payload = dict(version=MANAGED_LAUNCH_VERSION, lead=lead, role=args.role, model=model,
                   command=provider, effort=args.effort,
                   assignment=args.assignment, prompt=delegate_prompt(args, request, report, lead=lead, context=context),
                   checkout=checkout, project=project, task=task, grant=args.grant)
    # Keep the same default ID even when the local model cache changes. A changed
    # payload on an existing ID must be reconciled by the service, never relaunched.
    intent = [lead, project, task, checkout, args.grant, args.role, args.family, args.effort,
              args.assignment, str(request), str(report)]
    request_id = args.request_id or hashlib.sha256(json.dumps(intent).encode()).hexdigest()[:32]
    payload["name"] = "worker-" + request_id[:25]
    plan.update(lead=lead, checkout=checkout, project=project, task=task)
    return managed(owner, request_id, "launchWorker", payload, dry_run=args.dry_run, plan=plan)


def accept(args):
    lead = lead_terminal()
    owner = owner_directory()
    if not TERMINAL.fullmatch(args.worker) or args.worker == lead:
        raise AgentError("worker must be a different local terminal from the lead")
    if not REQUEST_ID.fullmatch(args.launch):
        raise AgentError("launch ID must be 32 lowercase hexadecimal digits")
    report = markdown_path(args.report, "report")
    status = report_status(report)
    if status not in ("done", "done-with-concerns"):
        raise AgentError(f"report is {status}; keep the worker available to resolve it")
    request_id = hashlib.sha256(f"acceptWorker:{lead}:{args.launch}:{args.worker}".encode()).hexdigest()[:32]
    payload = dict(lead=lead, launch=args.launch, worker=args.worker)
    plan = dict(lead=lead, launch=args.launch, worker=args.worker, report=str(report), report_status=status)
    return managed(owner, request_id, "acceptWorker", payload, dry_run=args.dry_run, plan=plan)


def main(action, argv):
    args = parser_for(action).parse_args(argv)
    try:
        return run(args) if action == "run" else accept(args)
    except AgentError as error:
        print(f"hstack agent {action}: {error}", file=sys.stderr)
    except (OSError, subprocess.SubprocessError):
        print(f"hstack agent {action}: unable to read an input or run the selected command", file=sys.stderr)
    return 1
