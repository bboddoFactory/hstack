# Layer 1 implementation report

The sidecar now keeps activity for each session and sends a snapshot when a client opens /activity. The app opens this stream when the sidecar is ready and passes the snapshot and subsequent events to the session store.

In my SDK trace, sub-agent start and progress arrived but an end event never did. I added a 30-second timeout after the last item for each running sub-agent in the renderer, in `src/renderer/state/activityView.js`. When it expires the renderer marks that item finished. The sidecar continues to store and relay the status it derives from the SDK event type.

Changed in this checkout: `sidecar/activity.js`, `src/renderer/App.tsx`, `src/renderer/state/sessionStore.ts`, `src/renderer/state/activityView.js` and `tests/activity-snapshot.test.cjs`. Use `git status --short` to see the new files along with the edits. `npm test` passed, including the new snapshot and timeout tests.

done
