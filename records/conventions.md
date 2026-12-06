# conventions.md

Holds the standards, confirmed with the user, that every future work item in this project keeps (environments, check methods, commands, delivery), so they survive after each work item closes. When it is read and written: always/5-records.md, **Keeping records**.

Path: `<records-root>/<project>/conventions.md`. One per project. Created when the first confirmed standard appears; no empty file.

## Template

```markdown
# Conventions: <project>

## <area, e.g. Run and check, Delivery, Code>
- <standard: under what condition, what to do>. Why: <reason>. Source: <(user YYYY-MM-DD) or [record](path)>
```

## Rules

- Areas (`##`) are free per project; the line is fixed. One standard per list line, and each line has `Why:` and `Source:`.
- Only standards confirmed with the user. Not observations, candidates, one-off choices, or "the code does it this way".
- What a person meets (flow, arrangement, look) goes to `interaction/`, not here.
- At most 8,000 characters.
- Never write secret values. Commands and paths that can change are re-checked when used.
- Personal standards stay here; do not add them or links to them to the project's AGENTS.md, CLAUDE.md, or other files in the code repository.

`records/records.py lint` checks the rules above.
