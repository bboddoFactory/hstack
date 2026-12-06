# Old epic board

This is a `board.json` with no `format` field. It describes the records being read and moved to the [work item format](../../../records/task.md). Do not create new work in this format.

## Data format (`<records-root>/<project>/board.json`)

```json
{
  "project": "Product name",
  "rows": [ { epic }, …, { "name": "후보" } ],
  "verbs": [ { "name": "Verb", "about": "…", "log": [ … ], "cells": [ [ { cell }, … ], [ … ], … ] } ]
}
```

- `rows` are in release order from top to bottom. The last row is `후보` (candidates).
- `verbs` are in the order the user goes through them. The `verbs[].cells` array follows the same order as `rows`. An empty array for an epic means it reuses what the preceding epic had.

## Epic

| Field | Holds |
|---|---|
| `name` | A short epic name based on its purpose, such as `기록-화면`. Use a name instead of a number. In a product with separate areas, prefix it with the area, as in `web-장바구니-쿠폰적용`. Keep the chosen name because handoff documents and design folders use it. The last name is `후보` |
| `goal` | One sentence on what becomes possible when the epic is done |
| `check` | Done criteria in a few lines the agent can run and check directly |
| `state` | `계획` (planned), `하는 중` (in progress), or `끝남` (done) |
| `log` | When it was decided, when the goal or done criteria changed, and when it ended |

## Verb

| Field | Holds |
|---|---|
| `name` | What the user does, as a verb |
| `about` | One line on what happens at this step |
| `log` | Entries starting with how it came about |
| `cells` | The array of cells for each epic |

## Promise outside an individual verb

A property that holds across the app goes in one column at the end of `verbs`, with `"kind": "promise"` and the name `약속` (promise). The rest has the same shape as a verb, including the array of cells per epic.

```json
{ "name": "약속", "kind": "promise", "about": "What the app always keeps for the user, across all verbs.", "log": [ … ], "cells": [ … ] }
```

The board shows this column on the far right, separated by a vertical line.

## Cell

| Field | Holds | On the board |
|---|---|---|
| `name` | A short cell name | Shown on the map |
| `state` | `done` (checked), `now` (current), or absent (not yet) | Shown on the map |
| `what` | One sentence on what becomes possible | Shown in the details on click |
| `screen` | Whether screen design is `필요` (needed), `불필요` (unneeded), or `애매` (unclear) | Shown in the details on click |
| `decided` | What was decided and why, with the user's reason | Shown in the details on click |
| `comps` | Draft path (`comps/<topic>/b.png`) | Shown in the details on click |
| `undecided` | What remains undecided | Shown in the details on click |
| `log` | How it came about and what changed each time | Shown in the details on click |

## log

```json
"log": [
  { "date": "2026-09-28", "text": "Came up as a candidate for the next epic" },
  { "date": "2026-10-03", "text": "Moved up to fit the purpose of 기록-화면" }
]
```

For a verb, cell, or epic, write the first line as soon as it appears, with the context it came from. Append a line whenever it moves or changes.
