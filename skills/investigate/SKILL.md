---
name: investigate
description: "hstack's know-how for establishing facts: turn what must be known into questions, check them with evidence, and say what was confirmed and what is unknown, so the user decides on facts instead of guesses. Anything can be investigated: how our code behaves, reproducing a bug and finding its cause, measuring performance, official documents and standards, other services and projects, accumulated data, what only people know. It does not change product code or choose a fix. When to use it: always/work-frame.md."
---

# Investigate

**Purpose:** establish what is true, with evidence, so the user decides on facts instead of guesses.

**Stop:** when each question has an answer with its evidence, or what could not be learned is named as unknown with what would answer it. When a decision is at stake, stop as soon as the answer decides it.

**Not doing:** changing product code, even when the fix is visible (a test written to reproduce is fine); choosing how to fix. The user decides.

## Set the question

Read what is already known first. With a work item, read task.md, the end of log.md, and earlier research summaries in the same folder. If an earlier finding's conditions (code commit, version, settings, date of the source) still hold, reuse it and check only what changed.

Turn what the user wants to know into questions that can be answered.

- **A decision is at stake:** work back from the decision and settle, before looking, which answer leads to which choice; the answer shows that rule with the result. Leave out questions whose answer would not change it (GQM: goal, question, metric; Victor Basili). Example: decision "add a cache to the owner screen?" → question "where do the 3 seconds before the screen shows go?"; mostly the database means a cache helps, mostly rendering means it does not.
- **A symptom is reported:** pin the actual behaviour, the expected behaviour, and where the expectation comes from (the spec, a document, the user's belief). This is what later tells apart "reproduced", "does not happen", and "was never promised". It is the steps / expected / actual shape of a bug report (common practice).
- **For each question, say where to look and what not to look at.** When looking at code, pick the matching lines from [observation questions](references/observation-questions.md) and phrase them for this case. Outside the question stays unexamined, however interesting.
- Ask one line only when what the user wants to know is not in their words.

**When looking yourself, state the question and where you will look in a sentence or two, then look.** Do not wait for confirmation; the user can talk while you look. Bad example: on a bug work item, hearing "find the cause" and stopping to ask "shall I proceed with this scope?".

## Check

**Before stating a cause, see it happen by running it.** Code that was read says "it is written like this", not "it behaves like this"; a cause that was not reproduced is a guess. Without production data or logs, build the situation with a test, a test client, or a small script. Do not ask the user for material while you could run it. Example: on "the order screen errors", open the screen with a test client and see the error before looking for the cause.

**Show the mechanism, not only the symptom.** Seeing the symptom again does not show why it happens. When more than one cause still fits, however many, find the smallest observation on which they predict different results and run it. When only one fits, run what would show that cause at work (the value, the call, the order of events).

**For a bug, the cause is where it first went wrong, not where the symptom showed.** Follow back the path the value took from the symptom. If the cause is outside your system (an external server), the first wrong place on your side is the boundary that receives the value (Fix Root Causes).

**Look for evidence where the question lives.**

| Evidence | How to check | Watch for |
|---|---|---|
| Reading code | The related code, types, tests. If the place is unknown, start from the entry point (where a screen, request or command enters the code) and follow the calls | Timing, performance and outside responses need running |
| Running and measuring | Run it small yourself. Before measuring, settle which value changes the decision. A costly or long measurement waits for the user's yes; a quick one is reported with that value, as set beforehand | Outside calls and cost only within the approval given |
| Official documents and standards | Official docs of the library, API or platform; RFC, W3C | Match the version in use |
| Outside material | Other projects, articles, books | Separate industry standard, common practice and opinion; check the other project's premises (scale, constraints) first |
| Accumulated data | Logs, past results, work records | Filter with a command or script and read only what the question touches |
| People | What only the user or team knows | Do not ask what reading or running can answer |

The table is a set of examples. With evidence not in it (using the screen by hand, a legal text), say what that evidence can and cannot establish.

**Word search alone does not show that something is not there.** A search for one word misses what is named with another word, in another language, or said in other sentences. Before concluding "not there", follow from entry points and actual references (the language server's go to definition and find references, LSP), try the other names the thing could have, and read a small set of documents whole. Report the search terms and places used.

**Cite only what was actually opened or searched this time.** Do not describe something you did not look at as if it had a source. Say when you know something from memory, and when a source was seen while looking for something else. What was searched and not found is a result: say what was searched. Bad example: searching two services and linking five as "checked".

**For a question that could not be answered, say what would answer it and how far the current material goes.** Example: asked for last month's failed bookings with no production log, say the number is unknown and show from the code, with evidence, whether failures are logged at all.

**If the facts contradict the user's words or the spec, stop.** Say what differs, with evidence, and what is still unknown (the settings at the time, other conditions). The user picks the next step (fix the spec, check the conditions of the time, close). Do not edit the spec or its confirmation yourself. With a work item, record what was checked before stopping.

If the same question is blocked twice, stop before a third try, say what was tried and where it is stuck, and decide with the user (Attack the Premise). A new question outside this one gets a short answer and is not added to this investigation.

## Delegate

The main looks itself by default. Delegate only in one of two cases; the delegates bring facts and the main judges. When a question the main is looking at grows into one of these cases, stop, say so, and delegate from there.

Read [agent-calls](../../docs/agent-calls.md) before delegating.

1. Reading it yourself would flood the conversation or keep the user waiting long.
2. A mistake from looking alone would be expensive.

**Research that gains from two paths (gathering, a check) goes to two independent researchers, one Codex and one Claude.** One search can miss what is named differently and never know it missed; two find it by different paths. The value is where they differ, not that they agree. A run repeated under fixed conditions goes to one: there is no other path to find, and the same input must give the same result.

| Kind | Example | Seat | The main checks itself |
|---|---|---|---|
| Gathering | Mapping a project that started without records, filtering logs whose filter cannot be set in advance, collecting outside material | x2 `Sol high + Sonnet high` | Where the two differ; the original lines or sources behind what would change the judgment; one path from the entry point to the end |
| A check with a judgment at stake | A fact the main cannot run and that is costly to reverse if wrong | x2 `Astra xhigh + Opus xhigh` | Where the two differ and the evidence that would change the judgment |
| A long run under fixed conditions | A measurement repeated tens of times across conditions | x1 `Sol xhigh → Sonnet xhigh`, raw results to files | Counting the values that decide, from the raw results |

Not in the table: decide by the two cases above, pick the closest row, and tell the user in one line. Write the request with the [research request](references/research-request.md); the researchers write by the [research report](references/research-report.md).

## Answer and record

**When you looked yourself, give the answer first, then how it was learned and the confidence, then what was searched and not found, then what is unknown.** A delegated result is told by docs/agent-calls.md's Reporting a delegation; these three go into its answer. Example:

> The cause is a race condition (two requests read and write the same value at once and get tangled). `reserve_bread` reads the stock (`reservation.py:31`) and subtracts it when saving much later (`:44`); in between another request reads the same stock. Sending two requests at once reproduced a double booking 3 times in 10 (ran it). Confidence high.
> Searched and not found: no lock or transaction around the read (searched `lock`, `transaction`, `select_for_update` in `reservation/`).
> Unknown: how often it happens in production; there is no log.

When the findings are kept (always/5-records.md, **Records live only in a work item**), write `research/<topic>/summary.md` from the [research summary](references/research-summary.md). If a problem worth fixing showed up, say it can become a work item. If a checked fact contradicts the project's conventions.md, say so.
