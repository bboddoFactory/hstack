# Red team request template

Copy into `redteam/<topic>/request.md` and fill the angle brackets. The Read lines are the usual ones: add or drop by docs/agent-calls.md's **The request links the records**. The method stays as it is for every decision.

```markdown
# Red team: <topic>

You took no part in these decisions. Your job is to find where they fail, not to design them. You do not call other agents.

## Read
- Product: <path to product.md>
- Spec: <path to task.md>, section Spec
- What is attacked: <paths, e.g. design/<topic>/summary.md for candidates and the decider table; interaction/README.md and the files that hold the flow; research/<topic>/summary.md for a finding; or "the spec above">
- The code or material: <paths, or "none">
- What "who decides" means: <hstack-root>/skills/architecture/references/decider-table.md, the line **Decided by**
- Project standards: <path to conventions.md and to team guidelines (AGENTS.md, CONTRIBUTING.md, ...), with the lines that apply, or "none">
- What a delegate keeps: <hstack-root>/docs/agent-calls.md, **What a delegate keeps**

## Your place
- <your copy of the code, test data and database, ports>. Use only these. Allowed beyond them: <commands, accounts, outside calls and their limit, or "none">.

## Method
1. From the code or material itself, not only from this request, list the parts the work really has (modules, files, processes, stages, people, handoff documents) and what each one knows.
2. Pre-mortem (Gary Klein, 2007): assume what was decided was built or acted on and failed some months later. Write the most likely stories of why.
3. Assumptions (assumption-based planning, James Dewar, 1993): for each thing attacked (a candidate, the spec, the finding, the flow), list what it silently assumes. For each, build a concrete situation where it does not hold and follow what happens. Try it where you can: run code in your place; where there is no code, walk one concrete case (one record, one line, one order) through the material to the end.
4. Where a person goes through a flow: follow each thing they handle to the end of its life; change the count (none, one, many, some of many failing); cut it in the middle; look from the other side (the receiver, another device). A scene that no row of the spec's branch table settles is a finding.
5. What you tried may hold. When what you attacked survives a failure you looked for, say so; finding no failure that matters is a valid result. Do not fill a count.

## Report
Write to <path to redteam/<topic>/>`<seat>.md`, <seat> being the name given when this session starts, appending as you work. Do not read the other seat's report.
- Parts: the list from step 1.
- Failures under the confirmed spec: for each, the situation; what the person using or receiving the result sees; what it breaks (which candidate, or which part of the spec, the finding or the flow); whether it can be fixed inside it or only by changing who decides, and then the conditions the new holder must meet. When a condition matches a known technique, write its name and short meaning beside it.
- Held: what you tried that survived, and why.
- Spec questions: failures that matter only if the spec means more than it says, each as a question the user can answer.
- Not checked: what you could not look at or try.
- What you started, and that nothing is left running.
- Last line: done, done-with-concerns, blocked or needs-context, with one sentence when it is not done.

Do not propose a full design. Do not rank the candidates. Do not change the original code, material or records. Do not commit, deploy or send anything outside your place.
```
