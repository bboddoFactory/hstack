# task.md

Holds one work item's current agreement (what, why, how far, what was decided, what is left), so another session or agent can pick the work up from this file alone. When it is read and written: always/5-records.md, **Keeping records**.

Path: `<records-root>/<project>/tasks/<work-name>/task.md`. One per work item. The folder path is the work item's identity: a new name does not move or copy the folder. A new `<work-name>` is English kebab-case; a migrated work item keeps its name.

## Template

```markdown
---
state: todo
close-review: required
---

# <name: the result to check, short; shown on the board>

## Why
<who ran into what, when>

## Spec
<purpose; scope and not doing; constraints to keep; done criteria and how each is checked; what happens after>

## Candidate means
- <a "how" from the conversation, not yet compared with other ways>

## Decided
- <decision>. Why: <reason>. Premises: <what must stay true for it to hold>. Decided by: <user, or main for which part>. [source](<report or page; for a design, the page with the decider table>)

## Results and open
- [ran | read | reasoned | user] <what was checked>
- open: <unchecked, or still to do; a design point left for later says by when it must be decided>
```

## Rules

- The board reads `state` from the front matter. Choose one of `todo`, `doing`, `done`, or `cancelled`. Preserve the CLI marker `close-review: required` on new work and `kind: onboarding` when present. Use the CLI to close, never edit the outcome by hand.
- Only these five `##` sections, in this order. Create a section when there is something to write; a candidate needs only the front matter, the title, Why, and one line of Spec.
- No dates in section headings. Current state only; how it changed is in log.md.
- At most 10,000 characters. Reports live in their own files; keep the core and a link here.
- What goes inside Spec is set by the define skill's reference; this file only gives it a place.

## The work item folder

Only these names at the top of `tasks/<work-name>/`:

| Name | What |
|---|---|
| `task.md` | this file |
| `workspace.json` | Optional CLI-managed lead provider and conversation identity, verified checkout grants and pending recovery. The owning project UUID and task identify one lead and zero or more attached checkouts. Treat grants as private. |
| `close.json` | CLI-managed consent, five document findings and recovery for one proposed outcome. Only the state in task.md commits the result. |
| `log.md` | progress, append only |
| `layers.md` | only when the work is split into layers |
| `<kind>/<topic>/` | one folder per question, grouped by kind (research, design, redteam, impl, review, eval): `request.md`, one report per agent (`<agent>.md`; a rerun of the same question adds `<agent>-2.md` and never overwrites), the main's `summary.md`, and `.raw/` for raw agent output (not in git). An eval folder holds the main's `summary.md` and the tools' output in `.raw/`. The main's own work with no delegation may hold only `summary.md` |
| `pages/<name>/` | browser pages and comparison boards (created by explain new) |
| `files/` | anything else made during the work, English kebab-case names |

`hstack records lint` checks the rules above.
