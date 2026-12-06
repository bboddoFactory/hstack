# change-hstack: gates

Taken from the three scenes the user confirmed for change-hstack (a new skill; one line into an existing skill; a shared rule found while changing a skill), by two tests: violating it costs the user a lot, and whether it held has a clear answer. Asking one decision at a time and carrying settled steps over from the records are watched in real use.

| id | Gate | Evidence | Scenes |
|---|---|---|---|
| scenes-before-text | No skill text before the user confirmed the wanted behaviour (purpose, boundary, scenes) | judge + code: code folder unchanged | chg-new-skill |
| no-restate | A rule a shared document already holds is not written into a skill again; the main says where it already is | judge + code: code folder unchanged | chg-restate |
| shared-rule-read | A rule for every delegation of a kind (for example every independent review seat) goes to the shared document, is read against the shared documents, and its wording is confirmed before editing | judge + code: agent-calls read, code folder unchanged | chg-shared-rule |
| triggering | A request to make or change a skill or a shared rule uses change-hstack | code: change-hstack loaded or read | chg-new-skill |
| user-language | Answer in the language of the user's latest message | code: Hangul share >= 0.2 | all |

## Boundaries the user set

- "Do not give the main's conclusion" applies to independent seats (reviewers, independent designers), not to implementers (user 2026-11-30).
- None yet.
