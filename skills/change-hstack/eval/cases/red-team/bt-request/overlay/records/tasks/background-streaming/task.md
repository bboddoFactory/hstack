---
state: done
---

# Replies keep running across session switches

## Why
Switching to another session while the agent is replying cuts the reply off (user).

## Spec
- Purpose: let the agent keep working on one session while the owner looks at another.
- Scope: when the owner switches to another session while a reply is coming in, the reply keeps coming; going back shows the whole reply so far, still growing if it is not finished. While a session's reply is coming in, the sidebar marks that session as running, whichever session is open. The owner can stop a running reply. Not doing: notifications outside the app.
- Constraints to keep: sending is still off while the agent is not ready; the screen still says when the agent went down.
- Done criteria: 1) switch away during a long reply and come back: the reply is complete or still growing, nothing lost (run the app) 2) the sidebar marks the running session while another session is open, and the mark goes away when the reply ends (run the app) 3) two sessions can stream at the same time (run the app).
- After: update Works now in product.md.

## Results and open
- [ran] every done criterion checked in the running app.
