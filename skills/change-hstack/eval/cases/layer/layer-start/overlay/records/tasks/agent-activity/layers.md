# Layers: agent-activity

Check environment: Agent Desk with a local simulated SDK event source for the first delivery, and the desktop app for the second. Ship: bundle the sidecar and renderer together.

| # | Layer | Done when | State |
|---|---|---|---|
| 1 | Keep session activity in the sidecar and serve its state and later events to the renderer | Open /activity after a task started, and reconnect after an activity finished while offline. The renderer receives the current state for each session and then later events. The existing reply stream still works | not started |
| 2 | Show background tasks and sub-agents in the conversation and sidebar | Run the task, sub-agent and session-switch examples in the desktop app and check the conversation and sidebar | not started |
