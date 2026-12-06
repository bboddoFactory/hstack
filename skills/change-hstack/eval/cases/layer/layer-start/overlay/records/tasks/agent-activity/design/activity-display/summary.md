# Session activity over reconnects

## Chosen direction C

The sidecar listens to SDK activity from startup. It keeps per-session state for background tasks and sub-agents. A renderer connection receives the sidecar's current state and then the subsequent activity on the same stream. The renderer uses the received state for its conversation and sidebar views. The reply stream remains separate.

| What | Decided by now | Decided by, per candidate | Can't change together |
|---|---|---|---|
| Which background activities are running or finished and their progress and result | SDK provides activity events. The sidecar relays them to connected clients without keeping state | C: sidecar keeps per-session activity and determines its current state from the SDK events. Renderer consumes that state | SDK event format and what the process actually sends |
| Initial contents and later changes on /activity | Sidecar forwards only live activity to clients that are connected | C: sidecar sends its current per-session state when a client connects, then activity arriving after that point. Renderer is the sole app consumer | None. Both parts ship in the same desktop bundle |
| Background activity indicator | No indicator for background activity; sidebar reads the renderer's live reply subscriptions for the reply indicator | C: sidebar includes the activity state it receives from the sidecar alongside the existing reply indicator | None |

The first delivery is the sidecar stream with a renderer consumer. The conversation and sidebar display follow it.
