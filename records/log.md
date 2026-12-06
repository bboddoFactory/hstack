# log.md (work item log)

Keeps, in time order, how a work item got where it is (decisions and reasons, what was done, the user's corrections, problems found, what to do next), so the work can be picked up after the conversation is compacted or a new session starts. task.md is rewritten to the current state; the history of how it changed, and the user's own words, live only here. When it is read and written: always/5-records.md, **Keeping records**.

Path: `<records-root>/<project>/tasks/<work-name>/log.md`. One per work item.

## Template

```markdown
- [YYYY-MM-DD HH:MM] <what happened, was decided, or was found, and why; readable on its own>
- [YYYY-MM-DD HH:MM] Decided (user): <decision> — "<the user's words, verbatim>"
- [YYYY-MM-DD HH:MM] Reopened: <what was decided before>; <what broke>; <the question reopened>
```

## Rules

- Every line starts with `- [YYYY-MM-DD HH:MM] `. No title, no time zone tag. Take the time from the clock (`TZ=Asia/Seoul date '+%Y-%m-%d %H:%M'`).
- Append only; never edit old lines.

`records/records.py lint` checks the line format.
