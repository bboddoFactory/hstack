---
name: migrate
description: "Brings a PC's project records to the current hstack's shape in one go, whatever version they were made under: backs them up, converts them with the records script, checks them with lint, fixes what is left with the user, and records what was done. Records are per PC, so it runs on each PC. When to use it: always/work-frame.md."
---

# Migrate

**Purpose:** records made under an older hstack stay as they were when the rules change. This brings them to the current shape in one go, whatever their version, so the skills can read them. PCs differ (versions, where records live, whether they are in git), so no list foresees every case: the script does what it can, and what it cannot is settled with the user.

**Not doing:** stepping through old versions one by one; changing decisions made under the old rules; editing old log lines.

## 1. Scope and backup

Work on the named projects on this machine only. Default to the current project when identity is clear. Resolve the records root with `python3 <hstack-root>/records/records.py where`. Check the source location, recorded version and installed target version, including projects already in the current location. Read [release changes](references/migrations.md) for every applicable version, including skipped releases. Treat these as human instructions. Never execute Markdown. Stop on an unknown source or an attempted downgrade.

Confirm the work item and scope. Back up the complete source and any existing destination outside both directories. Record the backup location and verify it can be read. Keep unrelated projects untouched.

## 2. Preview and apply

Use `python3 <hstack-root>/records/records.py --help` to find the applicable migration. Preview it with `--dry-run` for one project at a time. Inspect collisions, links and unsupported content. Apply the same operation only after reviewing the preview. After interruption, compare current files with the backup and preview again. Never overwrite a divergent target. Preserve identity, names, historical decisions and old log entries.

## 3. Resolve meaning

Check the [current definitions](../../records/project.md). Run `python3 <hstack-root>/records/records.py lint` on the project directory. Review unresolved content against the source. If delegating, use a [bounded rewrite request](references/rewrite-request.md) for one project. Ask the user about ambiguous meaning and conflicting records. Keep originals recoverable until the comparison is complete.

## 4. Verify and report

Verify links, history, counts, required human actions and a repeat preview. Require clean lint and no duplicate effects before recording the target version in hstack-version. Do not advance an incomplete project. Report the changes, exceptions, backup and any remaining actions per machine. Check outside links only within scope. Close the work item through the ordinary review procedure.
