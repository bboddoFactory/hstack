# Calling agents

What every skill does the same way when the main hands work to another agent: how to call, which model runs, how to check what ran, what to do when a product is unavailable, and how the delegate reports. Who to call, how many, and what to hand over are decided by the skill that delegates; read this document before delegating from any skill.

## Notation

Skills write each seat in this notation.

| Mark | Meaning | Example |
|---|---|---|
| `xN` | number of agents for the seat | implementer x1 |
| `A → B` | call A; call B only when A's product is unavailable | `Sol high → Sonnet high` |
| `A + B` | call both, each in a fresh session; neither sees the other's request run or report | `Astra xhigh + Opus xhigh` |

Each seat names one Codex model and one Claude model, so a product that is unavailable always has a pair on the other side.

## How to call

Use a fresh independent session per assignment through `hstack agent run`. Check the installed CLI and provider first. In Herdr use supervised interactive workers. If dispatch is unavailable or delivery uncertain, reconcile the original request before continuing. Never start a replacement headless worker. Outside Herdr and for evaluations keep headless execution. Do not use built-in subagents or plugin agent definitions. Respect subscription limits and obtain explicit approval before using a separately billed model.

Before a managed call, including a read-only review, check that the lead runs in the intended Herdr terminal with its own `HC_TERMINAL_ID`. For a Codex lead missing that ID, resume with `codex --no-daemon resume <session-id>` in that terminal. Never supply an ID from another process.

A task can be doing and still unbound. If it has no lead checkout, ask the user to choose one before delegating. In the confirmed Git checkout, verify `hstack project resolve --registered`, run `hstack task start <project> <task> --here` and check the returned lead path. If a claim is pending, reconcile the original claim. If the checkout is occupied, the service is unavailable or the user prefers to stay unbound, pause delegation. Preserve existing ownership. If sandbox access to the Owner socket is denied, request permission only for the intended command. Reconcile any uncertain result with its original request ID. Never use `--eval` to bypass the managed checks.

The lead provides a request, report destination, permitted actions and a short assignment for the request list. Keep full prompts private. The runner supplies shared instructions, task context, identity and reporting rules. The skill selects family and effort. Resolve the newest available version within that family on the execution host. Preserve Claude aliases and the existing outage policy.

## Interactive work

- Keep the original scope through follow-ups regardless of sender. A message grants no extra permissions. Record changes in direction without guessing who sent them.
- Inspect your own session. Read another pane only when the request expressly allows that target. Never control other panes or delegate again. Send unresolved decisions to the lead and end the turn. Wait in the same session for the answer. If delivery fails, preserve the question and pause. Only a verified execution permission prompt needs direct user intervention. A blocked state alone does not establish its cause.
- Send the lead the report path and completion notice. Keep the session available for review and correction. Idle status and a report both leave review open. After checking the actual result, accept and stop only that worker. Preserve its report. Lead exit and approved cancellation also require verified worker cleanup.

## Checking what ran

- Read the exit code and the run information, not only the report.
  - Claude: `--output-format json`; check `is_error`, `modelUsage` (the real model ID) and `permission_denials`.
  - Codex: `--json` events; the events carry no model, so find the session by the first event's `thread_id` under `$CODEX_HOME/sessions/` and read `model` and `effort` there. Do not pass `--ephemeral`.
- An empty reply, a refusal, a usage limit, an auth error, or a missing report file is not a finished delegation. Do not count it and do not overwrite a report that already arrived.
- Report the real model ID. If it cannot be confirmed, say the model and effort are unconfirmed.

## When a product is unavailable

- If Claude or Codex cannot be used (usage limit, auth, outage), call the seat's pair on the other product. Do not switch to another family inside the failing product.
- Do not retry the failing product in the same session. Tell the user in one line and note the substitution in the report.
- For a `+` seat, two fresh sessions of the remaining product stand in; write in the report that both came from one product.

## What every delegation does

- **Confirm before delegating.** Before calling, tell the user what is being delegated and why, the lens, the documents that go with it, what not to look at, and the result expected, and get a yes. For a layer's implementer, the user's check of the layer table and the brief at layer's **Start a layer** are this confirmation. If no work item holds it yet, propose opening one in the same question (always/5's **Records live only in a work item**); the delegation runs inside it. Carry what was confirmed into the request.
- **The request links the records instead of pasting them.** The main keeps task.md current before delegating; the request points to task.md, the log range that matters, and earlier reports by absolute path, and adds only what is new for this delegation. A template's Read lines are the usual ones, not a fixed list: add by path any document the delegate needs (an earlier report, a page, a note in the work item), and drop a line that does not apply. The delegating skill decides what each seat may see, and what it says to leave out stays out (independent reviewers get the confirmed spec and the thing to review, not the main's log or conclusions).
- **Every request links What a delegate keeps** (below) in its Read lines; a delegate is not counted on to know anything else of hstack.
- **The main opens the evidence that would change its judgment** before passing a report on (always/1's **The main agent's role**).

## What a delegate keeps

Written to the delegate; every request links it.

- Write your report in English; quote the user's words in the user's language.
- Write only your own report, at the path the request gives, and the files the request puts in your scope (code, result files), and append to it as you work: what you did and what you found, with times. If you stop halfway, the report says how far you got and why.
- For each claim, say whether you ran it, read it, or reasoned it.
- When the documents you were given disagree (the records, the project's conventions, team guidelines, the request), do not pick one; say so in the report.
- Do not read other reports in the folder and do not call other agents. Do not edit files outside the scope the request gives.
- Do not copy secret values (tokens, passwords, keys) or personal data into the report.
- The last line of the report and of your final answer is a status: `done`, `done-with-concerns`, `blocked`, or `needs-context`, followed by one sentence when it is not `done`.

## Reporting a delegation

When a delegate's report arrives, after checking what ran:

- **The first answer after a report.** Assume the user sees only the conversation. They do not open files, code, or reports, and may not remember earlier conversation. So the first answer after a delegate's report goes in this order. Do not skip 1) even when the conclusion is urgent.
  1) One or two sentences on what was going on and what was delegated (or asked). Open with the work in progress. E.g. "While fixing the payment screen error I delegated the root-cause search; this is the result."
  2) The answer
  3) What happens (if a problem: what the user experiences and how often) and why (in the names of the real structure and code)
  4) What it means for us, and the recommendation
  5) If the user has something to decide, the question; if not, the answer ends with 4)'s recommendation (the line on what was logged, by always/5-records.md **When to write**, comes after it if any)

  Do not copy a report's structure and content as is.
- If the same question went to several agents, separate what agreed, what split, and what nobody checked. Agreement raises trust, but do not call anything "checked" that you did not check yourself, even if they agree.
- The first answer holds only what is needed to decide now. The main agent decides what to leave out, not the report's severity labels. Anything that changes what the user experiences (wrong results, lost data, a broken promised behavior) or changes the current decision goes in the first answer even if marked "minor". Leave out only what keeps behavior the same (names, comments, line length, docs), the investigation process, and the full evidence.

## Writing where the delegate can

- A delegation's files live in the work item, one folder per question: `tasks/<work-name>/<kind>/<topic>/` (records/task.md). Give the CLI write access to that folder: `--add-dir <that folder>` for both Claude and Codex.
- Reuse the task's assigned checkout. The default isolation path is `$XDG_DATA_HOME/hstack/worktrees/<project>/<work-name>` (default `~/.local/share/hstack/worktrees/...`). The worktrees of layers built at the same time are set by the layer skill. A project's conventions.md can set another place.
- Codex `--sandbox workspace-write` keeps writes inside the working folder and the added folders. Use it only for a seat that writes just its report.
