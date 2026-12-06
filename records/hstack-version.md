# hstack-version

Marks which hstack rule version this project's records follow, so migrate can tell whether the records are behind the current release.

Path: `<records-root>/<project>/hstack-version`. One per project. Created with the project, set to the hstack version of that day (`.claude-plugin/plugin.json` `version`).

## Template

```
0.18.0
```

## Rules

- One line, `MAJOR.MINOR.PATCH`, nothing else.
- Only migrate changes it, after lint is clean.

`records/records.py lint` checks the rules above.
