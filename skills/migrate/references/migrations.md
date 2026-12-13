# What changed per version

A summary for people: what each version changed in project records. Migrate does not follow it; it brings records to the current shape in one go by records/ and lint (skills/migrate/SKILL.md). The newest version goes on top. A version with no effect on records says so in one line. Earlier entries described the old layout and are in git history.

---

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
