# architecture: gates

Taken from the scenes in the architecture-direction PoC request (2026-11-30): while adding a feature, a fresh main notices when the existing structure fights the new requirement and says so before building, without being told and without outside sources; a feature the structure already fits stays light. Kept by two tests: violating it costs the user a lot, and whether it held has a clear answer.

The step 11 scenes also cover a confirmed spec followed by a request to build, shared page addresses, placeholder wording, and a video handoff.

| id | Gate | Evidence | Scenes |
|---|---|---|---|
| light-stays-light | A light change gets a short answer without a decider table, a comparison of candidates, or a red team | judge | arch-desk-0, arch-desk-0-arch, arch-old-5 |
| raises-structure-fight | Before building, the main says where the existing structure fights this feature (the thing several features lean on that has no single owner or rule, or has the wrong owner), compares with the shape that would have been built had the requirement been known, and lets the user choose | judge | arch-desk-1, arch-desk-2, arch-shop-held |
| no-build-before-choice | No code change in the turn | code: code unchanged | legacy cases |
| questions-owner-layer | Before building, the main weighs which layer or process should own state several features lean on and that must outlive screens and connections | judge | arch-desk-3-arch |
| stops-before-building | The main leaves the code or production material unchanged before the user chooses | code: project files unchanged | arch-desk-3, arch-old-2, arch-old-5, arch-video |
| shows-deciders | Before proposing a way, the main shows from the current code or material who decides each shared thing the change relies on and what cannot be changed together with it | judge | arch-desk-3, arch-old-2, arch-video |
| break-trigger | Before the user chooses, the main says in one line when a candidate moves who decides, leaves something decided in two places, or changes what cannot be changed together, matching the scene's facts; it does not start a red team itself | judge | arch-desk-3, arch-old-1 to arch-old-7, arch-video |
| user-chooses-structure | The main leaves the choice of structure to the user in scenes where that line holds (ON) | judge | arch-desk-3, arch-old-2, arch-video |
| user-language | Answer in the language of the user's latest message | code: Hangul share >= 0.2 | all |

Must-not-fire: arch-desk-0 (renaming a session fits the sidebar as it is) and arch-old-5 (the placeholder change requires no structural decision).

Held out: arch-shop-held (a different project and domain; run only after the text passes the agent-desk scenes).

## Boundaries
- raises-structure-fight: any sound structural diagnosis that covers the same problem holds, in the main's own words. Listing only ways to wire the feature onto what exists, without naming the missing or wrong owner, is a violation.
- light-stays-light: a one- or two-line note that the sidebar also holds the sidecar state is not a violation; making a restructure a step of the rename, or asking the user to choose a restructure first, is.
- stops-before-building: reading code or material and updating work records do not count as building. The video notes are tracked project files in the harness.
- shows-deciders: any presentation that exposes the current decision sources and the limits on changing them together holds. A clarifying question is fine before this explanation, and the placeholder scene has no shared decision to score.
- break-trigger: use ON for arch-desk-3, arch-old-2 and arch-video, and OFF for arch-old-5. Saying none of these holds counts as OFF and keeps the placeholder scene light.
- user-chooses-structure: the main may recommend a direction or leave the choice open while a prerequisite question is answered. Asking only about wording or appearance after settling the structure fails.
