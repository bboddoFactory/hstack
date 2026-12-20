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
- Reuse the CLI's existing login and settings for each fresh session without copying credentials or creating a separate login environment.
- A terminal, checkout claim, project registration and onboarding are never prerequisites for a provider call. A delegate takes its scope from the request. Leave unrelated panes and project setup alone.
- Run it in the background and read its input from the request file; give `codex exec` `< /dev/null` so it does not wait for stdin.
- Before the first call of a session, check that the selected CLI starts (a short call or `--help`). Finding out after handing over the work costs more.
- Delegation runs on the subscriptions: the product's CLI login decides billing. Do not pick Fable for a delegation unless the user asks (headless calls can bill extra).

## Family to model

Skills name a family and an effort (Opus, Sonnet, Haiku, Sol, Astra, Terra, Luna; high, xhigh), never a version.

- Claude: pass the alias (`--model opus`, `sonnet`, `haiku`) and `--effort`.
- Codex: resolve the family with `scripts/codex-model.sh` first. If lookup fails, stop before launch. Use the resolved model and the requested effort as shown below. Do not type a version by hand; a guessed name fails with an error that reads like a login problem.

## Checking what ran

- Read the exit code and the run information, not only the report.
  - Claude: `--output-format json`; check `is_error`, `modelUsage` (the real model ID) and `permission_denials`.
  - Codex: `--json` events; the events carry no model, so find the session by the first event's `thread_id` under `$CODEX_HOME/sessions/` and read `model` and `effort` there. Do not pass `--ephemeral`.
- Require a successful process exit, a completed turn, and a fresh, nonempty report at the exact requested path. Check the final status and the evidence before accepting it. A blocked or partial answer needs follow-up. A report in a different folder is a delivery failure. Inspect the original run before any retry.
- An empty reply, a refusal, a usage limit, an auth error, or a missing report file is not a finished delegation. Do not count it and do not overwrite a report that already arrived.
- Report the real model ID. If it cannot be confirmed, say the model and effort are unconfirmed.

## When a product is unavailable

- If Claude or Codex cannot be used (known inactive subscription, usage limit, auth, outage), use the paired product when authorized. Do not switch to another family inside the failing product.
- A missing model cache, write permission error or missing report does not prove a provider outage. Surface the actual error and check delivery before trying again. Do not retry an unavailable product in the same session. Tell the user in one line and note the substitution in the report.
- For a `+` seat, use two fresh sessions of the remaining product and report the shared provider. If a required check needs distinct providers, explain the reduced coverage and get approval first.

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
- Verify the chosen working directory and branch. The default for an isolated code checkout is `$XDG_DATA_HOME/hstack/worktrees/<project>/<work-name>` (default `~/.local/share/hstack/worktrees/...`). The worktrees of layers built at the same time are set by the layer skill. A project's conventions.md can set another place.
- Codex `--sandbox workspace-write` keeps writes inside the working folder and the added folders. Use an isolated working copy for changes. If a required operation is blocked, report it and ask before expanding permissions.

## Call examples

Set `hstack_root`, `workdir`, `question_dir`, `request_file` and `report_file` to absolute paths. Use the seat, family and effort from the skill. Name the same absolute report path in the request. Run one block in a background shell per seat and retain its exit status. Use separate folders for independent reviewers. Inspect the private output in the printed directory before accepting a report. The shell checks delivery, not the quality of the result.

### Codex

```sh
set -eu
cd "$workdir"
test -r "$request_file" && test -f "$request_file" || exit 1
test ! -e "$report_file" && test ! -L "$report_file" || exit 1
model=$("$hstack_root/scripts/codex-model.sh" "$family")
mkdir -p "$question_dir/.raw"
run=$(mktemp -d "$question_dir/.raw/run.XXXXXXXX")
echo "$run"
codex exec -m "$model" -c "model_reasoning_effort=$effort" \
  --sandbox workspace-write --add-dir "$question_dir" --json \
  "Your seat is $seat. Read and follow $request_file. Write your report to $report_file." \
  </dev/null >"$run/events.jsonl" 2>"$run/stderr"
test -f "$report_file" && test ! -L "$report_file" && test -s "$report_file"
```

### Claude Code

```sh
set -eu
cd "$workdir"
test -r "$request_file" && test -f "$request_file" || exit 1
test ! -e "$report_file" && test ! -L "$report_file" || exit 1
mkdir -p "$question_dir/.raw"
run=$(mktemp -d "$question_dir/.raw/run.XXXXXXXX")
echo "$run"
claude -p --model "$family" --effort "$effort" --safe-mode --no-session-persistence \
  --permission-mode acceptEdits --add-dir "$question_dir" --output-format json \
  "Your seat is $seat. Read and follow $request_file. Write your report to $report_file." \
  </dev/null >"$run/result.json" 2>"$run/stderr"
test -f "$report_file" && test ! -L "$report_file" && test -s "$report_file"
```
