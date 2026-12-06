# Project record folder

`<records-root>` is the path printed by `python3 <hstack-root>/records/records.py where`.

Path: `<records-root>/<project>/`. One folder per product or repository. Only these names at its top:

| Name | Definition |
|---|---|
| `product.md` | [product.md](product.md) |
| `hstack-version` | [hstack-version](hstack-version.md) |
| `history.md` | [history.md](history.md) |
| `conventions.md` | [conventions.md](conventions.md) |
| `interaction/` | [interaction.md](interaction.md) |
| `tasks/` | one folder per work item: [task.md](task.md), [log.md](log.md) |

`records/records.py lint` reports any other name at the top of a project folder.
