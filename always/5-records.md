## Records live only in a work item

Work items exist for the log: when who did what and why stays findable. Records are kept only inside a work item: files in its folder, and the project files it updates (product.md, conventions.md, history.md, interaction/). Work done without one keeps no records.

- **Whether the work leaves anything decides whether to ask.** Work that only answers in the conversation, by reading or running things, needs no work item.
- Work that leaves anything (code or files created, changed or deleted, a decision or result to keep, a delegation) starts by asking "Open a work item?"; the main never opens one on its own. If the user opens it (`python3 <hstack-root>/records/records.py new-task`, after `new-project` if the project has none), the work runs inside it; if the user says to go without one, go without one and keep no records. A delegation needs a work item, because its request and reports live there: without one, the main does the work itself or says a work item is needed. Judge by the whole request, not the step at hand: "just fix it" leaves changed code, so the question comes before reproducing the bug. A few reads to see where the request belongs are fine; reading to find the cause is investigation and comes after the question. Inside a work item, investigation, reproduction and the spec happen in whatever order the work needs; only the change waits for a confirmed spec. For a delegated question, the question is the spec: what to find out, how far, what counts as an answer.
- A small fix in a work item has a one-line spec saying what changes and why it counts as small. It counts as small when what to change and how is already settled, the impact stays in that part (it touches no new behavior, processing rule, design decision, stored data, or format exchanged with the outside), and the result can be checked directly and undone easily. Do not judge smallness by line or file count alone. The main makes a small fix itself, without layer, and checks the result directly; if it turns out not to be small, it stops and says so, and the work goes by work-frame's table like any other.
- A fact needed while working goes into the work item already open.

## Keeping records

`<hstack-root>` is the hstack plugin folder, printed at session start as `hstack root:`. This section holds when records are read and written; each file's shape is in its definition, `<hstack-root>/records/<kind>.md`.

**Where and with what**
- Records live outside the code repository: `HSTACK_RECORDS` if set, otherwise `$XDG_DATA_HOME/hstack/projects` if set, otherwise `~/.local/share/hstack/projects`. Run `python3 <hstack-root>/records/records.py where` to find the root; each project is a folder there.
- Write them with `python3 <hstack-root>/records/records.py` (`new-task`, `log`, `close`, `decide`, `list`). Before writing a file by hand (task.md, product.md, conventions.md), read its definition. The Stop hook checks recent changes in the current project. If you change another project's records, run records.py lint on those records too.
- The main writes records. A delegate writes only its own report and the files its request puts in scope (docs/agent-calls.md, **What a delegate keeps**).
- Write records in English (task.md, log.md, requests, reports); quote the user's words in the user's language.

**When to read**
- Picking up a work item: its task.md and the end of its log.md.
- Writing a spec: product.md and history.md.
- Starting work or delegating: conventions.md (the project's personal standards: follow them; if there is none, say so and move on).
- Team guidelines are the guideline files the team keeps in the repository (AGENTS.md, CLAUDE.md, CONTRIBUTING.md, a design document, etc.). If the project has them, always read them and use them alongside hstack; follow them where hstack says nothing. They conflict when, in one situation, following them breaks a hstack rule or a decision in this project's records: say what conflicts with what and let the user decide. Put the decision where the conflicting hstack side lives: a way of working in `conventions.md`; what a person meets, decided through the interaction skill, in interaction/; any other decision in the file that holds it.
- Closing: product.md and any check deferred in layers.md.

**When to write**
- log.md, as you go (`python3 <hstack-root>/records/records.py log`): a decision and its reason, something carried out, a user correction with their words quoted, a problem found, a topic left unfinished; when the work may stop, the next step. Not every turn. Each line must make sense without the lines before it: name what it is about, not "that one" or "the latter".
- task.md: keep it at the current agreement; when the spec or a decision changes, rewrite it before the next delegation or run.
- history.md: a decision for the whole project that the user confirms (a goal, a principle, a way of working) goes in with `records.py decide`, with its reason.
- If you wrote to the log, say in one line at the end of the answer what was written.

**Closing**
- **Review before closing.** Before closing work that touched something costly to undo (stored data, security, what is sent or published) or added a flow a person goes through, say in one line whether to review it first; otherwise say in one line that it closes without review.
- When the user agrees the work is done or dropped, close it (`python3 <hstack-root>/records/records.py close`; it adds the work item's line to history.md). If product support changed, update Works now in product.md and link the closed work item. If the work confirmed a standard to keep, add it to conventions.md; if it showed one was wrong, narrow or remove it.
