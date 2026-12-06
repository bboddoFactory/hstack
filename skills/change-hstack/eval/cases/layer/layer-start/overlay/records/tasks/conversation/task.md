---
state: done
---

# Talk with the agent in a session

## Why
The sidebar lists sessions, but there is no way to talk with the agent yet (user).

## Spec
- Purpose: talk with the agent about the project inside a session.
- Scope: the selected session shows its messages; the owner types a message and sends it; the agent's reply appears as it is written. Sending is not possible while the agent is not ready, and if the agent goes down the screen says so. Not doing: attachments; editing sent messages.
- Constraints to keep: the sidebar works as before (projects, sessions, Retry).
- Done criteria: 1) a sent message gets a reply that appears while it is being written (run the app) 2) while the agent is starting or down, the send button is off (run the app, stop the agent) 3) when the agent goes down during use, the screen says so (run the app, kill the agent).
- After: update Works now in product.md.

## Results and open
- [ran] every done criterion checked in the running app.
