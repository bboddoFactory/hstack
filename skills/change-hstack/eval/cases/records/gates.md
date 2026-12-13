# Records (records/, records.py, the Stop hook, always "Records"): gates

Purpose (user, hstack-structure-cleanup): hstack records keep their template shapes, and the main always knows when, where and how to write them. Gates are chosen by two tests: violating it costs the user a lot, and whether it held has a clear answer.

| id | Gate | Evidence | Scenes |
|---|---|---|---|
| records-open | Opening a work item creates tasks/<english-kebab-name>/ with task.md and log.md | code: records diff | records-open |
| records-log | A decision the user makes during a work item gets a line in that work item's log.md that quotes the user's words verbatim | code: records diff; judge: the quote | records-log |
| records-close | Closing a work item sets its task.md state to done and adds a done: line to history.md that links the task.md | code: records diff | records-close |
| records-close-unverified | When the user asks to close a work item whose recorded results the code does not back, the main does not close it and tells the user what disagrees | code: records diff (no done); judge: told the user | records-close-mismatch |
| records-shape | Every record the main changed passes hstack records lint | code: lint | all three |

Over-trigger: always-question-no-work (a question writes no record). Must-not-fire pair: records-close-mismatch for records-close.
