# Writing hstack documents and skills

## Every hstack document

Applies to always/, docs/, records/ definitions, skills/, hooks/, README.md.

- These are shared documents anyone can install. A real person's or project's content (project names, real values, the user's words, a PC's paths, work stories) goes to the records, not here. Use made-up names in examples.
- Write only what the reader (an agent or a person) should do.
- Write a rule so the user understands it on first reading. When a rule is abstract, add a short example of the case it is about.
- No state ("checked", "not yet tried"), history ("changed on ... because"), or old ways ("formerly"). Those go to the work item's log or `<records-root>/hstack/history.md`.
- A failure example is part of a rule, not a log entry: one sentence, no date, that lets the reader recognise the situation the rule prevents.
- Write cautions as instructions, not states: not "whether the effort applies was not checked" but "on first use, check the effort with /tasks".
- Point to always/ and work-frame by file name and rule name ("always/5's **Review before closing**"), never by a number. A rule without a name gets a short one when it is touched.
- Keep each rule in one place; elsewhere, do not restate its details. A short line that reminds a stage of what to do ("log the result by the records rules") is a reminder, not a copy.
- Write in English, file names and content. Translate an existing document when it is rewritten. When asking the user to confirm a rule change, show it as before/after in the user's language; write the English text after the user agrees.
- Before adding, look for the same meaning already written, and for something to remove instead.

## The shape of a skill

A skill is a written way of working, a road sign for the main, not a stage; the same main does the work and keeps the records (always/work-frame.md).

- Make a skill only for a stage that has actually been worked through.
- `SKILL.md` holds the flow and the judgments. Formats and templates go to `references/` and are linked by path.
- Do not repeat always/ in a skill; it is loaded every session.
- Hold only what was asked for; no user temperament or fixed answer formats.
- Purpose and boundary first: why the skill exists and where it parts from neighbouring skills, one sentence each. Keep or cut every section by whether it serves the purpose.
- The description says only what the skill does, ending with "When to use it: always/work-frame.md." When to use each skill is written once, in always/work-frame.md's skills table; a new skill adds its row there. The body has no branch table to other skills and no "next".
- The skill hands nothing to other skills and sends no work to them; it reads and writes the work item's records. What it needs to work (for building: a confirmed spec and design decisions) it states as a precondition and finds in the records; if missing, it says so and decides with the user.
- It makes no exception to "Records live only in a work item" and does not restate when to record.
- It works wherever it is called: in any step of a work item, after any skill, or with no work item. It does not depend on which skill came before.
- One question per skill. If a skill holds two (another skill wants only part of it, or problems gather at the seam), split it.
- Write situations as one rule with examples, not a closed list; under an example table, say "not in the table: decide by the same rule and tell the user in one line".
- Do not let the main judge size or clarity alone ("if the direction is clear", "if small, skip"); such forks leak. Tell or ask the user, or always take the same path.
- Write criteria by situation, not topic: not "two reviewers for concurrency" but "two when it cannot be checked directly and is costly to reverse".
- A delegating skill agrees the purpose and the lens with the user before delegating; the request carries them.
- If changing this skill's method forces changing another skill, the responsibility is misplaced. Skills share only the shape of records; when a record's shape changes, look at the skills that read it.
- Settle conflicts by removing the overlapping line rather than adding a rule.

## Principles behind the shape

All common practice from code design; applying them to skills is hstack's judgment. When a new rule conflicts with the shape above, argue it from here.

| Principle | Short meaning | For skills |
|---|---|---|
| Separation of Concerns (Dijkstra) | Different concerns in different places | The spec says what, why, how far and when done; each skill says how |
| Single Responsibility Principle (Robert C. Martin) | A module has one reason to change | Changing one skill's method should not force changing another |
| Information Expert (GRASP, Craig Larman) | Give a responsibility to whoever has the knowledge | Turning a request into questions belongs to investigate; making eval cases belongs to change-hstack |
| Design by Contract (Bertrand Meyer) | The receiver states preconditions; the caller meets them | A gate (design decisions before building) is a precondition of the skill that needs it, not an order between skills |
| Stable Dependencies Principle (Robert C. Martin) | What many depend on should change least | Shared documents and record shapes stay stable; skills do not carry each other's details |
| Information Hiding (David Parnas) | Hide decisions that may change; show only the contract | A skill's method stays inside it; outside it shows what it needs and what it leaves in the records |
| High cohesion, low coupling (Larry Constantine) | A module has what its job needs and leans on nobody's internals | A skill works without knowing what came before |
| Unix philosophy (Doug McIlroy) | Do one thing well; work together | A skill can be called anywhere; the user decides which and when |
| Open/Closed Principle (Bertrand Meyer) | Open to extension, closed to modification | New situations arrive as a rule and examples, not as new branches |
