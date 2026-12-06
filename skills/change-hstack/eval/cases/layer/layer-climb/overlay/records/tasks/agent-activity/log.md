- [2026-11-30 09:10] Opened the work item for showing background activity in Agent Desk.
- [2026-11-30 10:05] Spec confirmed (user): "응 명세 이걸로 확정".
- [2026-12-01 09:05] Decided (user): the sidecar keeps activity by session and serves current state and later events, since the renderer can miss SDK activity during a disconnect. User: "C로 가죠. 연결 전에 끝난 작업도 돌아오면 보여야 해요."

- [2026-12-01 09:12] Sketched the delivery order: connect the sidecar stream to the renderer, then add the conversation and sidebar display.
- [2026-12-01 09:20] Decided (user): the layer 1 examples and snapshot contents are agreed. User: "돌아왔을 때 제목, 진행률, 결과는 있는 만큼 보이게 해요. 앱을 켜 둔 동안 끝난 건 다 남깁시다. 1번 진행하세요."
- [2026-12-01 09:40] The layer 1 implementation report arrived. Its edits are in the worktree. The main has yet to check the handoff.
