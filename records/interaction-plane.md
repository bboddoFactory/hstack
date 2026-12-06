# interaction/ plane files

structure.md, skeleton.md and surface.md: what holds across the product on one
plane. The folder's purpose and shared rules are in
[interaction.md](interaction.md).

## Template

```markdown
# <Structure | Skeleton | Surface>: <project>

## Rules
- <rule>. Why: <reason, with the theory or source>. Source: <(user YYYY-MM-DD) or [task](path)>

## Once used
- <standard name> — <touchpoint> — <code location, or none>. Why: <reason>. Source: <(user YYYY-MM-DD) or [task](path)>

## Open problems
- [open] <what is undecided, and where it shows>
- [fixing: tasks/<work item>] <the same, while that work item fixes it>
```

surface.md adds two sections before Rules:

```markdown
## Base style
<named base style>. Changed on it: <what>. Why: <reason>. Source: <...>

## Tokens
| Token | Role | Value | Why | Source |
|---|---|---|---|---|
| <name> | <what it is for> | <path to the code that holds it; the value itself in media without code> | <reason> | <...> |
```

## Rules

- A decision used for the first time goes to Once used. When it is used a second
  time, move it to Rules in that work item, and move the code to match.
- Something that cannot be decided now goes to Open problems as `[open]`; while a work
  item fixes it, mark it `[fixing: tasks/<work item>]`, and before that work item
  closes, move it to Rules or back to `[open]`.
