# interaction/

Holds what a person meets in this product, decided with the user: the flow,
the arrangement and the look (Structure, Skeleton, Surface), in any medium,
so the same situation gets the same answer.

Path: `<records-root>/<project>/interaction/`. One per project. Each file is
created when its first line appears; no empty file. When it is read and written: always/5-records.md, **Keeping records**.

## Files

| Name | Holds | Definition |
|---|---|---|
| README.md | The index: each file, what it holds, when to read it | below |
| structure.md | Structure: the touchpoints, the ways between them, behaviour across the product | [plane files](interaction-plane.md) |
| skeleton.md | Skeleton: components and their arrangement | [plane files](interaction-plane.md) |
| surface.md | Surface: tokens, motion, the base style and what was changed on it | [plane files](interaction-plane.md) |
| touchpoints/ | One file per touchpoint, one place a person meets the product: a page, one command's output, a video's opening | [touchpoint files](interaction-touchpoint.md) |

README.md:

```markdown
# Interaction: <project>

| File | Holds | Read when |
|---|---|---|
```

## Rules

- README.md is an index only. Its table lists every file that exists.
- Something that fits one touchpoint only goes to touchpoints/; what holds across
  touchpoints goes to the plane file.
- Where code holds a value or a shape (a token, an API response, a CLI output that
  scripts read), the code is its one source; point to it. Here goes what the person
  meets that the code does not fix: wording, order, what shows in which state.
- A team design document in the repository is team guidance
  (always/5-records.md, **Keeping records**): read it alongside this folder; do not copy it here.

Not here: why something changed and how it went (the work item's log); purpose, for
whom and the feeling words (product.md); a work item's spec (task.md); project
standards that are not about what a person meets (conventions.md).

`records/records.py lint` checks the names, sections and line shapes in this
definition and the two it links. When it reports a file or section the template does
not have, the main proposes an existing place for it, and the user decides.
