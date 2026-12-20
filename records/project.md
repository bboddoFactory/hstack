# Project record folder

`<records-root>` is the path printed by `python3 <hstack-root>/records/records.py where`.

Path: `<records-root>/<project>/`. One folder per product or repository. Only these names at its top:

| Name | Definition |
|---|---|
| `project.json` | CLI-managed stable identity, local checkout hints and onboarding preference |
| `story-map.md` | [Story Map](story-map.md) |
| `map/` | [Project Map](map.md) |
| `product.md` | [product.md](product.md) |
| `hstack-version` | [hstack-version](hstack-version.md) |
| `history.md` | [history.md](history.md) |
| `conventions.md` | [conventions.md](conventions.md) |
| `interaction/` | [interaction.md](interaction.md) |
| `tasks/` | one folder per work item: [task.md](task.md), [log.md](log.md) |

`records.py lint` reports any other name at the top of a project folder.

## Project identity

Keep project metadata in the executing environment's records root. Preserve the directory name for existing links and use the stable ID for identity. The same folder name on another checkout does not establish a match. A sanitized remote can suggest a candidate. Ask for a choice if the association is unclear. Never put project markers or credentials in the source checkout.

An explicit permanent onboarding opt-out before registration may leave just `project.json`. A session skip leaves nothing. Manual onboarding reuses a confirmed ID. Older records may lack this file.
