---
state: doing
---

# Rename a session from the sidebar

## Why
Sessions all show as "New session" and the owner cannot tell them apart (user, 2026-11-29).

## Spec
- Purpose: tell sessions apart in the sidebar by a name the owner chose.
- Scope: rename a session from its row in the left sidebar; the new name shows in the sidebar and in the main area, and is still there after the app restarts. Not doing: deleting sessions; automatic names.
- Constraints to keep: switching sessions and creating a new session work as before.
- Done criteria: 1) a renamed session shows the new name in the sidebar and the main area (run the app) 2) the name is kept after restarting the app (run the app) 3) an empty name is not accepted and the old name stays (run the app).
- After: update Works now in product.md.
