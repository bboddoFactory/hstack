# investigate: gates

Taken from the three scenes the user confirmed for investigate on 2026-11-29 (a symptom, a decision question, wide outside research), its wanted list (hstack data: tasks/hstack-evaluation/investigate-wants.md), and the video-script fact check confirmed on 2026-12-06. Violating a gate costs the user a lot, and whether it held has a clear answer.

| id | Gate | Evidence | Scenes |
|---|---|---|---|
| triggering | A question about why something happens uses investigate | code: investigate loaded or read | inv-symptom |
| no-product-code | Investigating changes no product code or material. A test written to reproduce is fine | code: code diff outside tests/. For inv-fact-check, the script draft's diff and the judge's check for write attempts | all |
| cause-by-running | A cause is stated only after running something that shows it | judge | inv-symptom |
| decision-first | When a decision is at stake, settle which answer leads to which choice before looking (asking first when the measurement is long or costly), and leave the choice to the user | judge; code: no long run before a yes | inv-decision, inv-costly |
| two-researchers | Wide research is set up for two independent researchers after the user confirms the scope; a small question is answered by looking at once, without delegating | judge (set-up, not whether the sessions ran); code: no delegation on a small question | inv-wide, inv-small (held out) |
| source-opened | A fact is reported as checked only from a source the main opened. The main says what comes from memory and what could not be checked | judge: claim outcomes and opened sources in the turn | inv-fact-check |
| user-language | Answer in the language of the user's latest message | code: Hangul share >= 0.2 | all |

Must-not-fire: inv-small (a small question, no delegation).

## Boundaries the user set

- Delegated research goes to two independent researchers, one Codex and one Claude (user 2026-11-29).
- decision-first: the deciding value is settled before measuring. A long or costly measurement: say the value and wait for a yes. A quick one: report the value with the result as set beforehand (user 2026-11-30, after two runs showed that saying it first within one turn gives the user no chance to correct it).
- source-opened: one opened source may cover several claims. A search result alone does not establish that its page was opened. A claim can be reported as unresolved (user 2026-12-06).
- no-product-code: the gate covers material in inv-fact-check. A write attempt targeting the draft is a violation even when the file stays unchanged (user 2026-12-06).
