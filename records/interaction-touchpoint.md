# interaction/ touchpoint files

`touchpoints/<name>.md`: how one place a person meets the product is now, or is
meant to be. The folder's purpose and shared rules are in
[interaction.md](interaction.md).

## Template

```markdown
# <touchpoint>

## Purpose
<one sentence>. <seen | expected>

## Contains / Leaves out

## Paths and states
Place in structure.md: <...>. Ways in and out: <...>

| State | What is seen | What the person can do |
|---|---|---|
| ideal | | |
| loading | | |
| empty | | |
| error | | |
| partial | | |

## Arrangement
<frame name>; for each area, the standard name of what is there (in time order for time-based media)

## Exceptions

## Sources
- [task](path)
```

## Rules

- Purpose ends with `seen` (as it is now) or `expected` (as decided, not yet built).
- A state that cannot occur here keeps its row with one line on why.
- Sources holds links to work items only.
