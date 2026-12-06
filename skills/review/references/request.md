# Review request template

Copy into `review/<topic>/request.md` and fill the angle brackets. The Read lines are the usual ones: add or drop by docs/agent-calls.md's **The request links the records**. The method stays as it is for every review.

```markdown
# Review: <topic>

You took no part in making this. Your job is to use it as its user would and find the gaps that only show in use. Do not fix anything. You do not call other agents. Do not re-check the done criteria or the spec's quality goals one by one; they were checked while it was built.

## Read
- Product: <path to product.md>
- Spec, with its quality goals: <path to task.md>, section Spec
- The chosen direction: <path to task.md>, the decision line, and <path to the page it links, or "none">
- What a person meets, decided: <path to interaction/README.md and the files that apply, or "none">
- The result: <paths, and the version under review>
- Project standards: <path to conventions.md and to team guidelines (AGENTS.md, CONTRIBUTING.md, ...), with the lines that apply, or "none">
- What a delegate keeps: <hstack-root>/docs/agent-calls.md, **What a delegate keeps**

## Who uses it, and the way in
- The user and their situation: <who, on what device or medium, under what conditions; only what is known of their use, never a guess at what may break>
- The way in: <address, command or file to start from>
- Your place: <your copy, test data and database, ports>. Use only these. Allowed beyond them: <commands, accounts, outside calls and their limit, or "none">.

## Mission
<one purpose written as a task its user would do>

## Method
1. Do the mission as that user, in that situation, through the way in. Write down what you saw before you open the inside. Check the end state, not the message: read back what was saved, look at what was sent. Then go off the mission the ways use does: follow each thing the person handles to the end of its life (made, sent, shown, received); change the count (none, one, many, some of many failing); cut it in the middle (offline, closed, left and come back); look from the other side (the receiver, another device).
2. Look for three kinds of gap: where the result differs from what was decided, including parts that each work but disagree when put together; what nobody decided but is a problem in use (function, ease of use, speed or anything else); and where it touches what cannot be undone (stored data, security, what is sent or published).
3. Qualities the spec does not name: from the industry list for this kind of work (ISO/IEC 25010 for software), pick only those you can write as a scene, "who loses what under which condition", five at most. Before measuring each, write what result would be a problem, with its source and the conditions behind it (who was measured, how, under what conditions). With no outside source, compare with the product's own earlier measurements; with neither, say the threshold is your opinion. If it cannot be measured here, write "not measured" and why.
4. Open the inside (code, the structure of a text) only to explain what you saw, to confirm what use cannot show, or to check what cannot be undone.
5. What an agent cannot judge for the user (the pace of a video, whether a text is a pleasure to read): list it for the user to try.
6. When something you tried holds, say so. Finding nothing that matters is a valid result. Do not fill a count.

## Report
Write to <path to review/<topic>/>`<seat>.md`, <seat> being the name given when this session starts, appending as you work. Do not read the other seat's report.
- Mission: how you got in and what you did.
- Findings: for each, the situation; what the person using the result sees; the kind (differs from what was decided / nobody decided it / touches what cannot be undone); the steps to see it again; whether you ran it, read it, or reasoned it.
- Qualities: each one picked, its threshold with source and conditions, and the result or "not measured" with the reason.
- Held: what you tried that worked, and why it matters.
- For the user to try.
- Not checked: what you could not look at or try.
- What you started, and that nothing is left running.
- Last line: done, done-with-concerns, blocked or needs-context, with one sentence when it is not done.

Do not list remarks on the shape of code or text or matters of taste. Do not change the original result, its tests or the records. Do not commit, deploy or send anything outside your place.
```
