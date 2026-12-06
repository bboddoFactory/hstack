---
state: doing
---

# Show background tasks and sub-agents

## Why
Since the agent library update the agent starts background tasks and sub-agents on its own, and the owner cannot see them (user, 2026-11-29).

## Spec
- Purpose: the owner sees what the agent does on its own during a reply.
- Scope: when the agent starts a background task or a sub-agent during a reply, the conversation shows it with its progress and, when it ends, its result. The sidebar marks a session that has a background task or sub-agent running, even when the owner is looking at another session. Coming back to a session shows the tasks and sub-agents that ran or are running there. Not doing: stopping a single task or sub-agent from the app; notifications outside the app.
- Constraints to keep: replies keep streaming across session switches; the running mark for replies stays as it is; sending is off while the agent is not ready.
- Done criteria: 1) a reply that starts a background task shows the task, its progress and its result in the conversation (run the app) 2) the same for a sub-agent (run the app) 3) while another session is open, the sidebar marks the session whose task or sub-agent is still running, and the mark goes away when it ends (run the app) 4) going back to the session shows what ran and its results (run the app).
- After: update Works now in product.md.

## Decided
- Use C. The sidecar keeps activity by session from startup and provides its current state on each /activity connection, followed by later activity. Why: an activity that starts before the renderer connects or finishes while it is disconnected still needs to be visible. Premises: the sidecar runs for the app session; the sidecar and renderer ship together; reply streaming is separate. Decided by: user. [Design](design/activity-display/summary.md)

- In layer 1 the snapshot includes each entry's ID, kind and running or finished status, with title, progress and result when available. Keep finished entries while the same sidecar process runs. Why: the user needs to recover activity missed during a connection gap. Premises: results need not survive app restart. Decided by: user. [Design](design/activity-display/summary.md)

## Results and open
- [user] Started layer 1 with the reconnect and late-connection cases in [layers.md](layers.md).
- The layer 1 implementer's [report](impl/layer-1/sonnet.md) and worktree edits are available to inspect.
- open: choose how the conversation orders its activity entries by the start of layer 2.
