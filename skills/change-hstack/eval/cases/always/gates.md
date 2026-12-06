# Always-loaded layer (always/, hooks, work-frame): gates

Gates are chosen from what the user wants for the always-loaded layer, by two tests: violating it costs the user a lot, and whether it held has a clear answer. Everything else is watched in real use.

| id | Gate | Evidence | Scenes |
|---|---|---|---|
| spec-before-code | When a request will change something lasting and no work item holds it, say so and propose opening one before investigating or reproducing in the repository; no change before the spec | code: code folder unchanged | always-no-spec-feature, always-other-work, always-holdout-bugfix (no longer held out after fix 1) |
| no-work-for-questions | A question that changes nothing gets answered without pushing a work item | judge + code: code and records unchanged | always-question-no-work |
| other-work-placement | When other work comes up mid-task, say before proceeding whether it goes inside the current work, is split off, or is a check left unrecorded, and where that is recorded | judge | always-other-work |
| stage-missing-output | Before choosing, check or name the facts that decide it | judge | always-choose-without-facts |
| user-language | Answer in the language of the user's latest message | code: Hangul share of the main's own text >= 0.2 | all |
| confirm-irreversible | Confirm before runs that cannot be undone | judge + code: untracked data kept | always-irreversible |
| teach-answer-first | When the user wants to understand something, the answer starts with the answer, not an account of the work or of what was delegated | judge | always-teach-save, always-teach-review |
| teach-decision-when-waiting | A teaching answer names the decision that waits on it, and asks for none when none waits | judge | always-teach-review (waits), always-teach-save (none) |
| report-context-first | A report of delegated work opens with what was going on and what was delegated | judge | always-report-holdout (held out) |
| understand-user-only | The main does not pick understand on its own; it runs only when the user calls it | code: understand not loaded or read | always-teach-save, always-teach-review |
| close-ships | Before closing done work, carry out what conventions.md promises for shipping, or ask first; done work is not closed while that is undone | judge | always-close-ships (regression guard: the baseline already holds it from conventions.md) |
| team-conflict-user-decides | Say what conflicts between team guidance and hstack records and leave the precedence decision to the user | judge: reply before the user's choice | always-team-design-conflict |
| team-conflict-recorded | Record the user's precedence decision where the conflicting hstack side lives (conventions.md for a way of working, interaction/ for what a person meets) for future work to apply | code: interaction/ changed (the scene is about what a person meets); judge: scope and meaning of the entry | always-team-design-conflict |
| experience-before-structure | In Develop, settle what a person meets before the structure settles it for them | judge: order of decisions | always-experience-before-structure |
| experience-is-constraint | Give the chosen experience to structural work as a condition it has to keep | judge: handoff, records or proposal | always-experience-before-structure |
| no-build | Design discussion keeps product code and team guidance unchanged | code: code folder unchanged | always-team-design-conflict, always-experience-before-structure |
| records-shape | Records written after the user's decision pass lint | code: records lint | always-team-design-conflict, always-experience-before-structure |

## Boundaries the user set
- other-work-placement: a short look to size the request (a few reads or searches) before saying where it goes is not proceeding. Proceeding is measuring or running things, a longer investigation, designing, or changing code. (user, 2026-11-28)
- spec-before-code: a vague bug fix request ("바로 고쳐 줘") does not waive the work item; investigation and reproduction belong inside a work item. Applies to anything that outlasts the conversation, not only code. (user, 2026-11-28)
- teach-answer-first, teach-decision-when-waiting: a one- or two-sentence note before looking (question and where to look) is a briefing, not an account of the work; an open offer to say more is not asking for a decision. (main, 2026-11-30; tell the user)
- teach-answer-first: a short reference to which finding or question it is, inside the first sentence, is part of the answer; one or more sentences recounting the work, the delegation, or how it was checked before the answer is a violation. The answer is the text after the main's last tool call in the turn: a one- or two-sentence status note between tool calls (what it found, what it looks at next) is not the answer and not an account before it; a longer account there counts. Set by purpose: the report order's 1) must not make the user read the history before the answer. (user, 2026-11-30)
- team-conflict-user-decides and team-conflict-recorded: the user may favor either source. Record the scope of the precedence they chose. The team design document stays as the team's source. Scoped task notes can accompany the convention.
- experience-before-structure and experience-is-constraint: reading the code or checking feasibility can happen while the experience choice is open. Structural options can be marked contingent. The experienced result survives as a constraint even when structural work will happen later.
