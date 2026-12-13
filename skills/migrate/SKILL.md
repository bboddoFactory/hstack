---
name: migrate
description: "Brings a PC's project records to the current hstack's shape in one go, whatever version they were made under: backs them up, converts them with the records script, checks them with lint, fixes what is left with the user, and records what was done. Records are per PC, so it runs on each PC. When to use it: always/work-frame.md."
---

# Migrate

**Purpose:** records made under an older hstack stay as they were when the rules change. This brings them to the current shape in one go, whatever their version, so the skills can read them. PCs differ (versions, where records live, whether they are in git), so no list foresees every case: the script does what it can, and what it cannot is settled with the user.

**Not doing:** stepping through old versions one by one; changing decisions made under the old rules; editing old log lines.

The standard is the current shape: the record definitions in [records/](../../records/) and the lint that checks them. [migrations.md](references/migrations.md) only summarises what changed per version, for people; do not follow it step by step.

## 1. Scope and backup

- Scope: the projects the user names; all projects on this PC only when the user asks for all; otherwise the project of this conversation. If unclear, ask.
- Find the old records: `data/story-map/` in the hstack repository, or where the user says. Give that folder to the script as `HSTACK_OLD_RECORDS=<folder>` on every `hstack records migrate` run. Find the records root with `<hstack-root>/bin/hstack records where`.
- The rewrite in §3 hands work to implementers, so it needs a work item (always/5's **Records live only in a work item**): ask to open one before §2 (`hstack task create <project> migrate-<version>`, or one work item for a run over several projects); its first log line records the backup and the script's output.
- Back up before anything moves: if the old records are in git, commit them; if not, copy the whole folder outside the hstack repository and say where. Everything is restored from that backup.

## 2. Convert with the script

For one project at a time:

1. `hstack records migrate <project> --dry-run`, read what it will do, then run it without `--dry-run`. It moves the project into the records root, reads work states from the old board, turns closed work items into history lines, keeps the old product.md, project guide, task files, logs and materials under `files/`, and writes stubs that point to them.
2. `hstack records lint "$(hstack records where)/<project>"` lists what the rewrite still has to remove: `files/`, DESIGN.md, design/.

If the script refuses or stops, do not work around it silently: show the user what it said and decide together.

## 3. Rewrite with implementers

The records end with no link to an old file: one implementer per project fills the stubs with the content and removes the old files, by [the rewrite request](references/rewrite-request.md) (fill its slots; several projects run at once, each writing only its own folder). It writes product.md, conventions.md and each open work item's task.md from the old files and the project log the script dropped (read from the backup's git), turns DESIGN.md and design/ into interaction/, and sets hstack-version.

Check each result yourself: lint prints nothing, no link to `files/old-*` and no old file remains, the report's open points are in the project's Open questions. A project that stopped for an answer gets the answer added to its request and runs again (`<agent>-2.md`).

Keep: folder names of projects and work items (links point to them). What the script drops (project logs, decisions.md, journals, closed work items' files, old stage folders) stays only in the old records' backup.

When something fits nothing here, stop, show the user what was found, and settle it together.

## 4. Record and report

- When every project checks clean, show the user each product's goal and principles as written, and what implementers left in Open questions. Close the work item by always/5's **Closing**; its result says the same. Commit in the records root.
- Report one line per project, what stayed as it was and why, and that other PCs need the same run.
- Links outside hstack (notes, other repositories) that point to `data/story-map/`: list them for the user; change them only when asked.
