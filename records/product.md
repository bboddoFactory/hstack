# product.md

Keeps every work item aligned with the product's goal and principles. When it is read and written: always/5-records.md, **Keeping records**.

Path: `<records-root>/<project>/product.md`. One per project, in the hstack record folder, not in the code repository. Created with the project.

## Template

```markdown
---
summary: "One sentence: the goal"
---

# <Product name>

## Goal
What it is when done. Why we build it. What success looks like, in terms visible from outside.

## Users and scenes
- <who>: <their situation>. Uses it <when, where, on what device> (seen | expected)

## Principles
1. <rule every work item keeps>

## Not doing
- <what we deliberately do not do> — <why>

## Works now
- <what a user can do now, or a known limit> — [<work-name>](tasks/<work-name>/task.md)

## Open questions
- <open question about goal or scope>
```

## Rules

- The six `##` sections, in this order, and no others. `###` inside a section is fine.
- At most 6,000 characters. Study notes, candidate lists, and history do not belong here.
- `summary` is the goal in one sentence; the hub shows it under the project name.
- Current state only.
- "Works now" holds the current state and known limits. Each line ends with a link to the work item behind it; how it was checked belongs in that task's results. For a product getting records for the first time, link the work item that started them.
- For an existing product (e.g. at work), write "the goal as I understand it" and ask a person what code cannot tell.

## Not here

| Tempting content | Goes to |
|---|---|
| One feature's spec or behavior | the work item's task.md |
| Work state, candidates, plans | task.md state |
| Results of finished work, goal changes | history.md |
| Discussion and reasons | the work item's log.md |
| Standards to keep in this project | conventions.md |

`records/records.py lint` checks the rules above.
