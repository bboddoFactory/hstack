# Rewrite one migrated project

For one project after `records.py migrate`: the script left stubs that point to the old files. This request has an implementer fill them with the content and remove the old files, so the project reads as if it had been kept in the current shape. One project per implementer; the main fills the `<...>` slots and runs several at once.

---

# Rewrite the migrated records of <project>

You rewrite the records of one project. The main wrote this request; you write the records. You do not change code, other projects, or anything outside the scope below; you do not commit, install anything, or call other agents.

## Read first
- What a delegate keeps: <hstack-root>/docs/agent-calls.md, **What a delegate keeps**
- The record definitions: <hstack-root>/records/project.md, product.md, conventions.md, task.md, log.md, layers.md, history.md, interaction.md, interaction-plane.md, interaction-touchpoint.md
- How records are written: <hstack-root>/always/5-records.md
- The project: <records-root>/<project>/
- What the script dropped, still readable in the old records' git (read only): `git -C <old-repo> show <commit>:<old-path>/<project>/log.md`, and `decisions.md`, `journal.md` the same way when they exist (`git -C <old-repo> ls-tree --name-only <commit> <old-path>/<project>/`)

## What to do
1. **product.md** into the template from `files/old-product.md` and the old project log: the goal and principles that hold now, who uses it and in which scenes, what is not done, what works now, and the open questions, including the live context the old log holds. Keep the summary line. Where old goals conflict and the current one is not clear, write what is clearly current and put the conflict in Open questions.
2. **conventions.md**, when it points to `files/old-project-guide.md`: each standard the old guide holds as one line with its Why and Source.
3. **Each open work item** (`state: todo` or `doing`) **into task.md**, from `files/old-task.md`, `files/old-log.md`, `files/old-layers.md` and the other old materials in `files/` (requests, reports): why, the spec, candidate means, what was decided and by whom, results and what is open, as they stand now. A candidate with only a title and a reason gets only those. When `old-layers.md` has rows not done, write `layers.md` by its definition. In `log.md`, replace the line that links the old log with `- [<now>] Migrated from hstack 0.18 records; task.md holds the state carried over.` and change nothing else in it.
4. **DESIGN.md and design/**, when present: into `interaction/` by its definition, keeping what was decided; then remove them.
5. **Remove the old files**: the project's `files/`, and in each open work item the `files/` folder the migration made. Keep a file only when the next step of the work cannot go on without it (a script or data the work runs); give it an English kebab-case name and say in task.md what it is. Leave `pages/`, `.raw/`, `<kind>/<topic>/` folders, closed work items and history.md as they are.
6. **hstack-version**: <version>.

Write in English; quote the user's words in the user's language, as they were written.

## Stop and report instead of deciding
- Something the old records state that you cannot place in the definitions.
- A file whose purpose you cannot tell and that open work may need.

## Check before you finish
- `python3 <hstack-root>/records/records.py lint "<records-root>/<project>"` prints nothing.
- `grep -rln "](files/old-" --exclude-dir=.raw "<records-root>/<project>"` finds no link to an old file, `find "<records-root>/<project>" -path "*/files/old-*" -not -path "*/.raw/*"` finds no old file, and the project has no `files/` at its top. Text that only names an old file (a report, a request, a page) is fine.

## Report
Write to <report-path>, in English, appending as you work:
- One line per open work item: what task.md now carries; files you kept and why.
- product.md's goal and principles as you wrote them, word for word (the main shows them to the user).
- What you could not place, and conflicts you put in Open questions.
- The two checks and their output.
- Last line: done, done-with-concerns, blocked or needs-context, with one sentence when it is not done.
