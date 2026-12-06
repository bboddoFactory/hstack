# Map of hstack

`<records-root>` is the folder printed by `python3 <hstack-root>/records/records.py where`.

## Where things are

| Path | What it holds |
|---|---|
| `always/` | Loaded every session by the plugin's SessionStart hook, one file per hook entry: the main's role, explaining and deciding, the principle table (two files), records, and `always/work-frame.md` (stages, one main and one record, records live only in a work item, two sides of work a person uses). Each file stays under 9,500 characters (hook output limit) |
| `hooks/` | `hooks/hooks.json` (plugin hooks), `hooks/remind.sh` and `hooks/reminder.md` (per-turn reminder and the "picking up" line), `hooks/records-check.py` (Stop hook that lints the records a session changed) |
| `docs/agent-calls.md` | Common means of delegation: seat notation, CLI calls, family to model, checking what ran, a product unavailable, confirm before delegating, request/report/status rules, where delegates write |
| `records/` | Definitions and templates of every record (`records/project.md` is the entry), `records/records.py` (where, new-project, new-task, log, close, decide, list, lint, migrate), `project-id.sh`, and their tests |
| `scripts/` | `sync-codex-basics.py` (puts always/ and the hooks into Codex's global settings and checks them), `codex-model.sh <family>` (the newest Codex model of a family) |
| `skills/<name>/` | One skill each: `SKILL.md`, and `references/`, `scripts/`, `assets/` as needed |
| `skills/change-hstack/eval/` | The eval system: tools (run, judge, env, select), their tests, fixtures, cases, per-target gates (`cases/<target>/gates.md`), how to make cases |
| `README.md` | Introduction, installing on a new PC, the skill list |
| `DESIGN.md` | Screen rules of hstack's own pages (board, hub, explanation pages) |
| `.claude-plugin/` | `plugin.json` and `marketplace.json` (version) |
| `<records-root>/<project>/` | One project's records; shapes in `records/project.md` |

## Where new things go

| What came up | Where |
|---|---|
| A rule for every piece of work | `always/`. A floor rule about how skills and records relate goes to `always/work-frame.md` |
| A principle's meaning, when to bring it up, hstack's adjustment | The principle table in `always/3-principles-1.md` and `always/4-principles-2.md`; others name the principle and link |
| A reminder for every user message | `hooks/reminder.md`, only for what long conversations keep losing and the user stresses |
| How one stage of work is done | That stage's skill |
| How every delegation is called, checked and reported | `docs/agent-calls.md` |
| Who a skill delegates to (seat, count, model pair) | That skill's delegation section |
| The shape of a record, or when to keep one | `records/<kind>.md` for the shape; `always/` for when |
| A principle the user decided for hstack | `skills/change-hstack/references/principles.md`: name, one line, where its text lives |
| A version's change that affects existing records | `skills/migrate/references/migrations.md` |
| Why a rule changed, what happened while working | The work item's `log.md`; a project-wide decision as a `decision:` line in `<records-root>/hstack/history.md` |
| A habit to keep in every session | `always/`; Claude memory is not used |
| Why code is the way it is | Comments and commit messages in that code |

Before making a new document, look for a row here. Make one only when no row fits, and add it to both tables.
