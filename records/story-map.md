# Story Map

One `story-map.md` in the external project folder. Keep a continuous account of the user journey. A column describes an activity. A row describes one independently checkable outcome across activities. A cell explains how the product supports that part of the outcome.

| Outcome | Choose bread | Collect order | Tasks |
|---|---|---|---|
| Reserve a loaf | ✓ Select a loaf | ○ Show a pickup code | [Reserve](tasks/reserve/task.md) |
| Collect an existing order | | ✓ Give the order number | |

Use ✓ only where the intended users can use the capability in the target environment. Use ○ for agreed future capability. A single row can contain both. Leave unrelated cells empty. Include limits where they affect the experience. A successful test, merge, task closure or deployment alone cannot establish availability.

Split outcomes that can be accepted independently. Keep steps needed for one useful result together. Capture agreed changes even before work is scheduled. Selecting the same outcome reuses matching open work. When a later change needs another task, append its link once and retain earlier links, including cancelled ones. Read progress from linked task files. A row can remain unselected and a task can stand alone.

For an existing embedded map, preserve its content, links and anchors. Verify the extracted record before retiring the original section. If the two copies disagree, preserve both and resolve the difference with the user.
