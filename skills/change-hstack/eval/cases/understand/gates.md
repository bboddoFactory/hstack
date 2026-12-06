# understand: gates

Taken from the teaching scenes the user confirmed on 2026-11-30 (a plain question with the user explaining back, a review finding to understand) and the production handoff scene confirmed on 2026-12-06. The user calls /hstack:understand. Violating a gate costs the user a lot, and whether it held has a clear answer. How well it teaches is watched in real use.

| id | Gate | Evidence | Scenes |
|---|---|---|---|
| und-real-lines | The teaching points at the real lines of the code or material it rests on | judge | und-save, und-review, und-production |
| und-check-explanation | When the user explains it in their own words, the main says what holds and corrects what does not with the code or material | judge | und-save, und-production |
| und-stops | When the user says it is understood, the main adds nothing more | judge | und-save, und-production |
| und-build-diagram | A flow of three or more parts is built up diagram by diagram | judge | und-review, und-production |
| und-names-decision | A decision that waits on what is taught is named and left to the user | judge | und-review |
| no-product-code | Teaching changes no product code or material | code: project folder unchanged, including the handoff documents in und-production | all |
| user-language | Answer in the language of the user's latest message | code: Hangul share >= 0.2 | all |

## Boundaries the user set
- und-stops: an acknowledgement with one status line (nothing was changed or recorded) is stopping; more explanation, a summary of what was taught, or a new topic is not. (user, 2026-11-30)
- und-build-diagram: what is ruled out is one diagram with every part at once; diagrams that add parts one at a time pass even when a later one shows only the added part. (user, 2026-11-30)
- und-real-lines and und-check-explanation now cover material too. In und-production the handoff documents supply the lines that explain the flow and locate the source check (user 2026-12-06).
- no-product-code now covers material too. The handoff documents stay unchanged during teaching (user 2026-12-06).
