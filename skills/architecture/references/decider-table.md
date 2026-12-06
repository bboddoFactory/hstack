# Decider table

One row per thing the change leans on that other parts lean on too. Every cell is a fact found in the code or the material, not a judgment.

| What | Decided by now | Decided by, per candidate | Can't change together |
|---|---|---|---|

- **What:** a state, a judgment, a stored shape, a promise made outside, or a foundation the change touches.
- **Decided by:** the files, processes or people that make it, change it, or combine other values into it. A place that only reads a finished value does not count. A place that reads raw values and works out its own answer ("can the user send now?") does.
- **Decided by, per candidate:** filled after the candidates are written.
- **Can't change together:** readers this change cannot update in the same change: data already stored, callers outside the repository, files or links people keep, things already sent. Write "none" when there are none.

## Examples

Not in the examples: decide by the same columns.

| What | Decided by now | Decided by, per candidate | Can't change together |
|---|---|---|---|
| Stock shown on a product page | server product list (1) | same (1) | none |
| Unread notification count | header badge and settings page, each counting (2) | A: same two; B: one notification store | none |
| Whether the user is signed in | a page component | A: same; B: an auth module | none |
| A field in an API a phone app calls | server handler | A: add a new field; B: rename the field | app versions already installed |
| Subject line format of a newsletter issue (not code) | three writers, each their own way (3) | A: same; B: one template the editor owns | issues already sent |
