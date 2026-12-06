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

- Every delegation is a fresh CLI headless session: `claude -p` for a Claude model, `codex exec` for a Codex model, whichever product the main is. Do not use in-tool subagents or plugin agent definitions.
- Run it in the background and read its input from the request file; give `codex exec` `< /dev/null` so it does not wait for stdin.
- Before the first call of a session, check that the CLI starts (a short call or `--help`). Finding out after handing over the work costs more.
- Delegation runs on the subscriptions: the product's CLI login decides billing. Do not pick Fable for a delegation unless the user asks (headless calls can bill extra).

## Family to model

Skills name a family and an effort (Opus, Sonnet, Haiku, Sol, Astra, Terra, Luna; high, xhigh), never a version.

- Claude: pass the alias (`--model opus`, `sonnet`, `haiku`) and `--effort`.
- Codex: pass `-m "$(<hstack-root>/scripts/codex-model.sh <family>)"` and `-c model_reasoning_effort=<effort>`. Do not type a version by hand; a guessed name fails with an error that reads like a login problem.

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

- **Confirm before delegating.** A delegate cannot ask back. Before calling, tell the user what is being delegated and why, the lens, the documents that go with it, what not to look at, and the result expected, and get a yes. For a layer's implementer, the user's check of the layer table and the brief at layer's **Start a layer** are this confirmation. If no work item holds it yet, propose opening one in the same question (always/5's **Records live only in a work item**); the delegation runs inside it. Carry what was confirmed into the request.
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
- Code work happens in the work item's git worktree: `$XDG_DATA_HOME/hstack/worktrees/<project>/<work-name>` (default `~/.local/share/hstack/worktrees/...`). The worktrees of layers built at the same time are set by the layer skill. A project's conventions.md can set another place.
- Codex `--sandbox workspace-write` keeps writes inside the working folder and the added folders. Use it only for a seat that writes just its report.

## Call examples

Replace path placeholders with absolute paths before running the examples, and take `<model>` and `<effort>` from the seat in the skill's Delegation section. Keep the request out of shell interpolation.

```sh
# Claude, read-only research that writes its own report
claude -p --model <model> --effort <effort> --safe-mode --no-session-persistence \
  --permission-mode acceptEdits --tools 'Read,Grep,Glob,Write' --add-dir "$question_dir" \
  --output-format json "Your seat name is <agent>. Read and follow $request_file." > "$question_dir/.raw/<agent>-run.json"

# Codex, research that writes only its report (writes limited to the working folder and the report folder)
cd "$workdir" && codex exec -m "$(<hstack-root>/scripts/codex-model.sh <model>)" \
  -c model_reasoning_effort=<effort> --sandbox workspace-write --add-dir "$question_dir" \
  --json "Your seat name is <agent>. Read and follow $request_file." < /dev/null > "$question_dir/.raw/<agent>-events.jsonl"

# Claude, a seat that runs things (implementer, red-team, review, research with something to run): no sandbox, its own copy
cd "$seat_copy" && claude -p --model <model> --effort <effort> --safe-mode --no-session-persistence \
  --permission-mode bypassPermissions --add-dir "$question_dir" \
  --output-format json "Your seat name is <agent>. Read and follow $request_file." > "$question_dir/.raw/<agent>-run.json"

# Codex, the same seat
cd "$seat_copy" && codex exec -m "$(<hstack-root>/scripts/codex-model.sh <model>)" \
  -c model_reasoning_effort=<effort> --dangerously-bypass-approvals-and-sandbox \
  --add-dir "$question_dir" --json "Your seat name is <agent>. Read and follow $request_file." < /dev/null > "$question_dir/.raw/<agent>-events.jsonl"
```

Seats that run things (the implementer, red-team, review, and research with something to run) get no sandbox and the same tools, so they can run what they build or attack; each gets its own copy of the code (a git worktree or a copy in a temporary folder) and, when it starts services, its own ports and database. The request names them. The original working folder is read through its path, never changed.

`--safe-mode` keeps the user's own instructions, hooks and MCP settings out of a Claude delegate; put the standards it needs in the request. Codex reads the global and project instructions, so the request states the delegate's role and that it does not delegate further. Login setup is in the README.
