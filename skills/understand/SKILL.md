---
name: understand
description: "hstack's know-how for teaching the user code, documents or a technique in depth, so they can follow the reasons behind its judgments. Runs only when the user calls it (/understand). It does not change the product's code or documents or choose how to change them. When to use it: always/work-frame.md."
disable-model-invocation: true
---

# Understand

**Purpose:** teach the user what they want to understand in the code, the documents or a technique, so they can follow the reasons behind its judgments and take part in the next one.

**Stop:** when the user says it is understood.

**Not doing:** changing the product's code or documents; choosing how to change them. The user decides.

## Teach

- Read from the conversation why they ask (about to change it, reviewing it, debugging it, new to it) and what they already know; pick the few things they should walk away with. Skip what they plainly know.
- Start each with its name and a plain definition, with its common name if it has one, then tie it to the real code or documents: the few lines the judgment rests on, with file:line.
- Give the smallest complete answer, a sentence or two, and stop. Add a layer when they ask. No quizzes, no "say it back", no announcing that a part is important or hard.
- For three or more moving parts, build the diagram up: draw the first two, then redraw and add one part at a time until the flow asked about is whole. One diagram with everything at once is reference, not teaching.
- When they explain it in their own words, check it against the code or documents: say what holds, and correct what does not with the line that shows it.
- When a decision waits on it, name that decision at the end.
