## Records live only in a work item

Work items exist for the log: when who did what and why stays findable. Records are kept only inside a work item: files in its folder, and the project files it updates (Product, Story Map, Project Map, Conventions, History and Interaction). Work done without one keeps no records.

- **Whether the work leaves anything decides whether to ask.** Work that only answers in the conversation, by reading or running things, needs no work item.
- Work that leaves anything (code or files created, changed or deleted, a decision or result to keep, a delegation) starts by asking "Open a work item?"; the main never opens one on its own. If the user opens it (register the project first if needed), the work runs inside it; if the user says to go without one, go without one and keep no records. A delegation needs a work item, because its request and reports live there: without one, the main does the work itself or says a work item is needed. Judge by the whole request, not the step at hand: "just fix it" leaves changed code, so the question comes before reproducing the bug. A few reads to see where the request belongs are fine; reading to find the cause is investigation and comes after the question. Inside a work item, investigation, reproduction and the spec happen in whatever order the work needs; only the change waits for a confirmed spec. For a delegated question, the question is the spec: what to find out, how far, what counts as an answer.
- A small fix in a work item has a one-line spec saying what changes and why it counts as small. It counts as small when what to change and how is already settled, the impact stays in that part (it touches no new behavior, processing rule, design decision, stored data, or format exchanged with the outside), and the result can be checked directly and undone easily. Do not judge smallness by line or file count alone. The main makes a small fix itself, without layer, and checks the result directly; if it turns out not to be small, it stops and says so, and the work goes by work-frame's table like any other.
- A fact needed while working goes into the work item already open.

## Starting work

Registering a task creates only its records. Resolve the current project and list its open tasks. Stop on ambiguous identity. Use `start` to mark the selected task as doing. To resume it, read its task file and recent log. A task can span repositories and stays open when a terminal closes.

Before the first repository edit, including experiments or delegated edits, offer a separate worktree when possible. Respect a decision to stay. Verify the intended directory and branch before writing. Check for concurrent work independently of task status.

Read this project's open task summaries at lead entry. Compare scope before confirming a spec, shared contracts before design and change targets before implementation. Refresh changed peers and reconsider relevance when local scope changes. Independent edits can continue silently. Flag duplicate effort and consequential uncertainty. Pause only conflicting work. Use records first. Ask before contacting another lead.

## Shared knowledge

- Check the Story Map and Project Map independently. Apply the following update rules to each existing map. If one is missing, keep relevant findings in the task and continue without creating the map or prompting for setup. Record the absence at close.
- At definition and when scope changes, check the relevant journey in the existing Story Map. Record agreed new or changed outcomes, including needs raised in conversation before scheduling. Reuse the same row and any matching open task. A task need not belong to a row. Keep progress in the task.
- For structural questions start at the Project Map overview when available and follow relevant links. Otherwise check the primary sources directly. Record discoveries about existing behavior and evidence gaps. Keep branch changes in task records until the merged result has been checked.
- After merging, verify the resulting baseline and update affected Project Map pages. After deployment, check availability for the intended users before changing Story Map marks. Reconcile earlier manual changes discovered during related work, including after task closure. Leave accurate pages alone.
- For shared Markdown use the CLI to read a revision and write against it. If another edit wins, reread and reconcile the content. Ask about conflicting meaning. Never force an old draft over a new one.

## Keeping records

`<hstack-root>` is the hstack plugin folder, printed at session start as `hstack root:`. This section holds when records are read and written; each file's shape is in its definition, `<hstack-root>/records/<kind>.md`.

**Where and with what**
- Run `python3 <hstack-root>/records/records.py` for project and task records. Run it without arguments for usage. Use `resolve` for the current project, `list` for work items and `where` for the records root. Read the record definition before editing narrative files. Stop checks recent changes in this project. Explicitly lint other projects you edited.

**When to read**
- Picking up a work item: its task.md and the end of its log.md.
- Writing a spec: product.md and history.md.
- Starting work or delegating: conventions.md (the project's personal standards: follow them; if there is none, say so and move on).
- Team guidelines are the guideline files the team keeps in the repository (AGENTS.md, CLAUDE.md, CONTRIBUTING.md, a design document, etc.). If the project has them, always read them and use them alongside hstack; follow them where hstack says nothing. They conflict when, in one situation, following them breaks a hstack rule or a decision in this project's records: say what conflicts with what and let the user decide. Put the decision where the conflicting hstack side lives: a way of working in `conventions.md`; what a person meets, decided through the interaction skill, in interaction/; any other decision in the file that holds it.
- Closing: product.md and any check deferred in layers.md.

**When to write**
- log.md, as you go: a decision and its reason, something carried out, a user correction with their words quoted, a problem found, a topic left unfinished; when the work may stop, the next step. Not every turn. Each line must make sense without the lines before it: name what it is about, not "that one" or "the latter".
- task.md: keep it at the current agreement; when the spec or a decision changes, rewrite it before the next delegation or run.
- history.md: a decision for the whole project that the user confirms (a goal, a principle, a way of working) goes here with its reason.
- If you wrote to the log, say in one line at the end of the answer what was written.

**Closing**
- **Review before closing.** Before closing work that touched something costly to undo (stored data, security, what is sent or published) or added a flow a person goes through, say in one line whether to review it first; otherwise say in one line that it closes without review.
- For either outcome review task.md, log.md, the actual changes and verification results. Present five findings in conversation. Check Product direction, Story Map journeys and delivery, Project Map evidence on the merged baseline, Interaction decisions and Conventions. Give an update reference or a specific reason for no change for each, including missing documents. Check deferred verification, local changes and merge state for every checkout used by the task.
- Ask the user to confirm done or cancelled. Silence or refusal leaves the task open. Use `close --preview` with the reviewed findings, then `--confirm` with the returned token and unchanged arguments after approval. If work or evidence changes, repeat the review and obtain fresh approval. Verify History, Log and task status. Retain the checkouts and tabs. Removal requires its own request and fresh checks.
