---
name: brief
description: "Tells the user returning to work where things stand: reads product.md, the current work item and its log, and says where the work is, what is open and the one next thing. It changes nothing. When to use it: always/work-frame.md."
---

# Brief

**Purpose:** help the user get back up to speed with a short account of where the work stands.

**Not doing:** changing the work or starting it.

## What to read

Read the lines of the project's `conventions.md` that apply to the question. The brief itself only reads; a correction the user makes or a problem found during it is logged by always/5-records.md **When to write**.

Find the project name with the `python3 <hstack-root>/records/records.py resolve`. Its folder is `<records-root>/<project>/`. task.md and the project files named in [records/project.md](../../records/project.md) are current; reports in a work item's folders are evidence of what was true when they were written.

### Scope of the brief

- **For the whole project, summarise the whole project.** Use the work states and project history for the overview. Read the work item files and logs needed to explain what is open.
- **For a named work item, cover that item.** The user's choice takes priority even if the conversation was about another item.
- Without a named item, **focus on the work item this conversation has been carrying forward.** Look for a task file path or explicit link established in the conversation. Recent edit times or board order alone do not identify it.
- If you cannot identify the current item, **show the work in progress in a short list.** Leave the current item open. Use the records to distinguish the items when they suffice.

Keep the whole-project overview distinct from the detailed brief for the current work item.

| Order | What to read | What to look for |
|---|---|---|
| 1 | `product.md` and the project's `history.md` | The product goal, what it supports now, recent results, and links to work items |
| 2 | `python3 <hstack-root>/records/records.py list <project>` | Each work item's `state:` from `task.md` (`todo`, `doing`, `done`, `cancelled`) and its identifier, which locates the task file |
| 3 | `tasks/<work-name>/task.md` for the selected item and its `log.md` | The current agreement, results, and supporting material. Read about the last 40 lines of the log for open discussion and where to resume. Read further back if the discussion started earlier |
| 4 | Only as needed | Current evidence named in the task file, progress and deferred checks in `layers.md`, and reasons for judgments that the log points to |

Say when a product document, history, work item log, work state list, or task file is missing. Answer only as far as the available records support. If an older item has no work item log, pick it up from the project history and existing detailed material. Check the work item for its next action even when the project history says nothing about it. If the records are not in the current shape (an old board, 작업.md), say so and suggest migrate. Use the current product document to tell what is supported today. Completion history alone cannot establish it.

Check for a running server or uncommitted changes only if the user asks.

## Give the brief

Use three parts, within one screen.

- **Where things stand.** In three or four lines, say what finished and what was in progress.
- **What is open.** Give each item one line that names what it is about and how far the discussion went. Put the item waiting for the user's answer first, if any.
- **One next thing.** Pick one action that continues the selected work item and give a short reason. If the current item is unclear, the next action is to pick which item to resume from the work in progress. In a whole-project brief, make clear when an item is a recommendation.

Keep these rules:

- Give completed work one line each.
- Briefly recover the reasons and unverified premises that matter to the current decision. Tell apart a confirmed decision, agreement on direction, an example used to explain, a change that was built, and a result that was checked.
- Leave gaps in the log open. Say when the work log and a task's `state:` show different accounts.
- Keep the current item tied to evidence from this conversation. An item from another conversation or the most recently updated item needs that same evidence.
- When the user asks “more” or “why”, expand only the line they asked about.
