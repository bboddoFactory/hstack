# history.md

Records, one line each and in time order, what finished and what was decided for the whole project, so nobody has to open every work item to know the project's path. When it is read and written: always/5-records.md, **Keeping records**.

Path: `<records-root>/<project>/history.md`. One per project. Created when the first work item ends or the first project-wide decision is made. The hub shows the file's last change time as recent activity.

## Template

```markdown
- [YYYY-MM-DD HH:MM] done: <work-name> — <result>. Checked: <how>. Limits: <what is not covered>. [task](tasks/<work-name>/task.md)
- [YYYY-MM-DD HH:MM] cancelled: <work-name> — <why stopped, what is left>. [task](tasks/<work-name>/task.md)
- [YYYY-MM-DD HH:MM] decision: <project-wide decision, e.g. a goal or principle change> — <why>.
```

## Rules

- Only these three kinds of line; no title, no other text. The `done:`, `cancelled:`, `decision:` tag lets a search find each kind.
- `hstack task close` adds the `done:` or `cancelled:` line; `hstack project decide` adds a `decision:` line.
- `done` and `cancelled` lines link the work item's task.md, and the file exists.
- Take the time from the clock (`TZ=Asia/Seoul date '+%Y-%m-%d %H:%M'`). Append only; never edit old lines.
- Each line reads on its own: say what it is about, not "that one".

## Not here

| Tempting content | Goes to |
|---|---|
| Progress of a work item, discussion, reasons | the work item's log.md |
| The current goal and principles | product.md (history.md only notes that they changed) |
| Standards to keep | conventions.md |

`hstack records lint` checks the rules above.
