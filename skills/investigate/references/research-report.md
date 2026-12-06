# Research report template

Each researcher writes its own report at the path the request gives (`tasks/<work-name>/research/<topic>/<agent>.md`). The request links here.

## While working

Append to the report as you work: what you looked at, what you found, with times. If you stop halfway, the report already says how far you got and why.

How to search: word search alone does not show that something is not there. Follow from entry points and actual references (go to definition, find references), try other names the thing could have, and read small document sets whole. Write down the search terms and places used.

## At the end

Write in English, in this order:

```markdown
## Answers
<per question: the answer first, then evidence a reader can open (file:line, function, document, run output). Mark each piece as read, ran or reasoned.>

## Searched and not found
<terms and places searched, and what was not there>

## Unknown
<what could not be checked, possible disagreements, next questions. For reasons behind a choice, separate what a document or change history confirms from what you infer from today's code.>

## Structural questions
<questions that need a design judgment, named with the evidence for them; no recommendation. Delete if none.>

<status>
```

Do not write a guess as a checked fact. The last line of the report and of your final answer is the status: `done`, `done-with-concerns`, `blocked`, or `needs-context`, followed by one sentence when it is not `done`.
