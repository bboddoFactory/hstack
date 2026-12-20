# What changed per version

Read every applicable entry before migrating. The current record definitions and CLI checks govern the final shape.

## 0.23.0 (2026-12-20)

- Before upgrading a host with managed work, back up the records and check pending or active checkout assignments using the previous installation. Reconcile them there with the owner. Retain the old installation until verified. Never delete workspace.json to unblock work.
- Use `python3 records/records.py` from the plugin root. Run without arguments for usage. Delegation uses signed-in headless CLIs. The Herdr service, grants and onboarding offers in earlier entries apply only to older releases. Onboarding now requires a user request.
- No bulk rewrite of 0.22.x records is required. Keep identities, maps, history and closed tasks. Missing maps are valid. Re-preview any pending closure with all five findings and obtain fresh approval. Verify lint and the applicable migration previews before advancing a project version.

## 0.22.3 (2026-12-14)

- Managed handoff now distinguishes an unbound task, a pending claim and a missing Herdr terminal ID. No effect on records. Keep existing grants. For an open unbound task, follow the 0.22.x README before delegating.

## 0.22.2 (2026-12-14)

- Managed workers accept local Herdr terminal IDs containing digits and lowercase letters. No effect on records. Update the sidebar service on each Core host and restart Codex leads as described in the 0.22.x README. Existing task claims stay in place.

## 0.22.1 (2026-12-14)

- This patch corrects session identification and managed worker verification. No record conversion is needed from 0.22.0. For older projects, also follow the entries below.
- Update the Herdr sidebar service and Desktop client together to the matching 0.1.1 package on each target before using managed workers. Restart the supervisor and check the Core ID and records root using the 0.22.x setup checks. Reopen the agent and confirm hook trust. Keep active claims and receipts on their original host.

## 0.22.0 (2026-12-14)

- Back up external records on each execution host. Preserve an existing project ID. Confirm local identity before binding. Never copy grants between hosts or add metadata to a source checkout.
- Preview older layouts with `python3 records/records.py migrate <project> --dry-run` when applicable. For already relocated records preview `python3 records/records.py migrate-product <project> --dry-run`. Review unresolved items before applying the corresponding command without the preview flag. Preserve the Product summary, goals, users, value and principles. Separate journeys and current coverage into story-map.md. Preserve links and review conflicts or missing context with the user. Propose tasks for unresolved decisions. Never infer delivery from an open task.
- Offer onboarding to fill gaps and establish a verified Project Map. Respect opt-out. Keep existing historical closures. Newly closed tasks require five findings and conversational approval.
- Install the compatible Herdr target service before enabling managed launches. Keep a backup of the previous installation and records. Reconcile active claims before rollback.

## 0.21.1 (2026-12-13)

- No effect on records. Stop checks now stay within the current project, including in linked Git worktrees.

## 0.21.0 (2026-12-06)

- No effect on records. New skill report-issue files a problem in hstack itself as a public issue with pseudonyms, after the user confirms the text; its alias map lives in `~/.local/share/hstack/issue-aliases.json`, outside the records.

## 0.20.0 (2026-12-06)

- No effect on records. The layer skill again has a new project's first layer lay a top-level error handler and the project's way to check (written under Run and check in conventions.md), plus thin data foundations when real data will soon pile up; checking prefers ways that leave the user's keyboard and pointer alone.

## 0.19.1 (2026-12-06)

- No effect on records. Linting single files (the Stop hook does this) now judges a file inside a work item's folders the way the project check does, so requests and reports under `impl/`, `research/` and the other question folders no longer block a stop.

## 0.19.0 (2026-12-06)

- Records leave the hstack repository: `data/story-map/<project>/` moves to the records root (`records.py where`; `HSTACK_RECORDS`, else `$XDG_DATA_HOME/hstack/projects`, else `~/.local/share/hstack/projects`), its own git repository with no remote. There is no board; a work item's state is in its task.md.
- File shapes: 작업.md becomes task.md, project-guide.md becomes conventions.md, the project log.md becomes history.md, product.md takes a new template; work items' `breaktest/` becomes `redteam/`.
- Skills: hippo-mode and story-map → define; prepare → layer; design → architecture, with red-team; ui-design → interaction (DESIGN.md and design/ stay and are read by interaction's foundation); understand's fact-finding → investigate, understand now only teaches when called; hstack-guide → change-hstack; codex-automation, prototype, pstack-guide and retro are gone. When to use each skill is in always/work-frame.md.
- Migrate now brings records to the latest shape in one go instead of stepping through versions.
