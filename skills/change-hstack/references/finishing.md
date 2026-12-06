# Finishing a change

Step 12 of the flow. Do every item that applies; say which were skipped and why.

1. **Edit the source.** The repository, never the installed copies (`~/.claude/plugins/cache/`, `~/.codex/plugins/cache/`).
2. **The map and README agree.** Check the [map](map.md) and README's skill list against the change; fix them in the same commit.
3. **Version, when behaviour changed.** A change to always/, docs/agent-calls.md, hooks, records definitions, or a skill's flow, judgments, scripts or templates changes behaviour; typos and wording that keeps the meaning do not. Set the same `version` in `.claude-plugin/plugin.json` and `marketplace.json`. Pick the number by what someone already using hstack meets next time:
   - patch: the same procedure, done more precisely;
   - minor: a new skill, step or rule, or a change in who does what;
   - major: records made before can no longer be read under the new rules. Before 1.0, use minor for these too.
   One work item's changes take one bump; do not bump again before it is pushed.
   If the shape of records changes, put the change into the record definitions (records/) and into lint or records.py, so migrate can bring any older records to it in one go; text alone is missed by a PC that skips versions. Add one summary line for the version to `skills/migrate/references/migrations.md` ("no effect on records" when none).
4. **Check.** `sh skills/change-hstack/scripts/check.sh`: things missing from the map or README, versions that differ, a missing migrations entry, always/ files over the hook limit, untracked new files. It checks only these; the meaning of the map and README is checked by reading.
5. **Codex sync, when always/, hooks or the version changed.** From the repository root, `python3 scripts/sync-codex-basics.py`, then `python3 scripts/sync-codex-basics.py --check`. On a PC without Codex, report it as not applied.
6. **Commit.** Stage only this change's files and read `git diff --cached`. Do not mix in other work or sessions. Do not commit a partly staged file with `git commit -- <path>`; the path form commits the working tree's version of every listed path.
7. **Installed copies, when skills/ or the version changed.** Claude Code: `claude plugin marketplace update hstack`, then `claude plugin update hstack@hstack`. Codex (on a PC set up with the local marketplace per README): `codex plugin add hstack@hstack --json`, then `codex plugin list --json`. Check the installed version matches the source. Do not report a tool's copy as current unless it was updated.

Registration, installation, the global text matching, instructions reaching a session, and behaviour actually following them are separate checks. Check in a new session; do not assume an open session or cache picked up the change.
