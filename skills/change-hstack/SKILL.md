---
name: change-hstack
description: "hstack's know-how for changing how the main behaves, and proving it: a new or changed skill, always/, hooks, work-frame, agent-calls, records definitions, scripts, README. It sets the boundary and purpose, confirms the wanted behaviour with the user as scenes, writes the change, puts each rule where it belongs, checks the shared documents for conflicts, evaluates the called skill with the scenes, and finishes (version, checks, commit, install). When to use it: always/work-frame.md."
---

# Change hstack

**Purpose:** change how the main behaves, and prove it. Whether the change lives in a skill, always/, a hook, agent-calls or records, it goes through the same flow. When changing something that exists, carry over from the records the steps already settled and revisit only what changes.

**Done:** the change is written where it belongs, the shared documents agree with it, the wanted behaviour was evaluated (or the user agreed it needs no evaluation), and the finishing steps are done.

**Not doing:** deciding what hstack should become (the user does); keeping files outside a work item (always/work-frame.md).

Before writing anything, read the [map](references/map.md) (where things are, where new things go) the [writing rules](references/writing.md) (rules for every hstack document and the shape of a skill) and the [principle list](references/principles.md) (the principles the user decided; a principle decided in the conversation is added there in the same change).

## The flow

Steps without a condition always happen. Steps with a condition happen only when it holds. At each step, show the user something to decide on (a comparison, a sentence, scenes, what changed, wording) and ask one decision at a time. A step already settled in the records is carried over and said in one line.

1. **Starting point.** New or existing; which files hold the behaviour today. For an existing one, read its purpose, wanted behaviour and gates from the records.
2. **Purpose and wanted behaviour.** One sentence the user confirms, and a list of what the main should and should not do. For an existing one, show what the records hold and what this change alters. Settle these before the reference comparison, so others' skills do not pull the purpose.
3. **Reference comparison** [when there is something worth comparing with]. How others do it, how we do it now, then the options. It adds to the purpose and the wanted behaviour; say which item it changes. Reuse earlier research when its question still holds.
4. **Boundary.** What know-how this gives the main and what it does not. Does it overlap a neighbouring skill or a shared document? Does it keep the floor rules: skills hand nothing to each other, a read skill is know-how, records live only in a work item (always/work-frame.md)?
5. **Scenes.** Turn the confirmed wanted behaviour into two or three scenes of the main at work, each as Given / When / wanted / not wanted. The user points at what is off; the confirmed scenes become the eval scenes. One skill at a time.
6. **Map** [when changing something that exists]. Today's tree of the files involved and what points to them, then the ideal tree with what should disappear struck through; agree on what this change covers and what waits for another skill's turn.
7. **Write.** The main writes. Show each rule change as before/after in the user's language, with why; the English text is written after the user agrees. The user points at what is off.
8. **Place each rule** by the principle list's **Where a rule lives**. Ask who needs it and when: the shape of a record goes to records/; when to record goes to always/; the common means of delegating goes to docs/agent-calls.md, and who a skill delegates to stays in its Delegation section; what only this work needs stays in the skill. Do not restate what a shared document already says.
9. **Read for conflicts** [when a rule was set in or lifted to a shared document]. Read always/, work-frame, agent-calls and records/ against it and against the principle list, and fix what disagrees in the same change. When two texts collide, decide the principle first and add it to the list (**Principle first**). Find lines in other skills that contradict or restate it and note each, with its file, for that skill's turn. A rule that stays inside one skill needs no check of other skills.
10. **Follow-up** [when the floor changed]. Code that must now agree (lint, scripts, tests): the main writes the tests, the implementer writes the code (Delegation).
11. **Evaluate.** By [making eval cases](eval/making-cases.md): the gates taken from the step 5 scenes, with the skill called. Running an eval (the executor and the judge) is a measuring tool, not a delegation: say in one line what runs, then run; cost is not discussed. If the wanted behaviour did not change, say so; the user decides whether to skip.
12. **Finish.** By [finishing](references/finishing.md): the map and README agree, version and migrations entry when behaviour changed, checks, commit, installed copies, Codex sync.

## Delegation

Read docs/agent-calls.md before delegating.

| Seat | Who | Request |
|---|---|---|
| Researcher x2 (step 3) | investigate's Gathering seat | investigate's [research request](../investigate/references/research-request.md) |
| Implementer x1 (step 10) | layer's Implementer seat | layer's [request template](../layer/references/request.md) |
| Case builder x1 (step 11) | Sol xhigh; no Claude pair, because it must not share the executor's family; if Codex is out, wait | [making eval cases](eval/making-cases.md) |
