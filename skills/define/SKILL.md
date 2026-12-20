---
name: define
description: "hstack's know-how for settling a spec with the user: what this work is for, how far it goes, what it must keep, and what shows it is done, written as results and conditions, never the means. Any kind of work: code, writing or video, an agent workflow, research. It does not choose the means, research beyond a few looks, or build. When to use it: always/work-frame.md."
---

# Define

**Purpose:** settle with the user what this work is for, how far it goes, what it must keep, and what shows it is done, so every later step is checked against a spec the user confirmed.

**Stop:** when the user has confirmed the spec, or a change to it, and task.md holds it.

**Not doing:** choosing the means (architecture); research beyond a few looks; building.

A spec is the agreement the user confirmed on what this work is for, how far it goes, what it must keep, and what shows it is done; it states results and conditions, never the means. The problem that started it (who ran into what) goes in task.md's Why, not in the spec.

## Theories

The source index of the theories this skill leans on. Use one when its moment comes and tell the user its name and short meaning; when none applies, name none.

| Plane | Theory | Meaning | When | Kind and source |
|---|---|---|---|---|
| Strategy | Jobs to Be Done | People "hire" something to make progress in a situation; the purpose is that progress, not a feature | Purpose: the request came as a feature or a means, and who wants to get what done is missing; product.md's "for whom" | Common practice, Clayton Christensen et al., *Competing Against Luck* (2016) |
| Strategy | Impact Mapping | Goal, then whose behaviour changes, how it changes, and what is delivered. A deliverable is in scope only if it leads to a behaviour change that serves the goal | Purpose: holding it against product.md's goal, and when how the work reaches the goal cannot be said in one line | Common practice, Gojko Adzic, *Impact Mapping* (2012) |
| Scope | User story mapping | Lay out what the person does in order, so a step the request skipped shows | Scope and not doing: setting how far it goes, and showing a smaller scope | Common practice, Jeff Patton, *User Story Mapping* (2014) |
| Scope | Won't have (this time) | Name what is worth doing but not done this time, so it reads as chosen, not forgotten | Scope and not doing | Common practice, MoSCoW (Dai Clegg, DSDM) |
| Scope | Main success scenario and extensions (unhappy path) | The branches off the normal flow: takes long, fails, empty (nothing there yet), runs twice, stops midway, no permission, undo; and for each, what must not be lost | Scope and done criteria: which branches this work covers | Common practice, Alistair Cockburn, *Writing Effective Use Cases* (2000) |
| Scope | Hyrum's Law | With enough users, every observable behaviour is depended on by someone | Constraints to keep: the work changes something already in use (an output format, an API, a flow people know); ask the user which behaviours to keep | Common practice, Hyrum Wright; Winters et al., *Software Engineering at Google* (2020) |
| Scope | Specification by Example | Write done criteria as concrete examples (in this condition, doing this gives that); the example is how it is checked | Done criteria | Common practice, Gojko Adzic, *Specification by Example* (2011) |
| Scope | ISO/IEC 25010 | The standard list of software quality characteristics | Done criteria: finding the qualities the purpose leans on | Industry standard, ISO/IEC 25010 |

## Shape the spec

Write the five parts in task.md's Spec. [The spec reference](references/spec.md) gives examples for each part across kinds of work; they show how to fill a part, not a list of kinds.

1. **Purpose:** why do it; what this result makes possible or decides. Hold it against product.md's goal. Ask the user what the work cannot tell you: its purpose and who uses the result.
2. **Scope and not doing:** how far it goes, and what was left out on purpose though worth doing.
   When people use or run the result, go through every branch in the unhappy path row, one by one. Each ends as in (what the person sees and can do next, what must not be lost), out (a few words why) or open (a question for the user). Write them as one short table in the spec, so no branch is left out without a word. For "fails" and "stops midway", list the failures that can really happen here, from the code and from asking how the person uses it, and settle with the user which ones matter.
3. **Constraints to keep:** what this work must not break or break away from. product.md's principles come in here.
4. **Done criteria:** numbered, each with how it is checked: a test, looking at the result, a number, a source, or the user's judgment with what it is judged on.
   Qualities the purpose leans on (how fast, how safe, how readable for whom) are done criteria too: from the industry list for this kind of work (ISO/IEC 25010 for software), take only those you can write as a scene, who loses what under which condition, and give each a number when one is known.
5. **What happens after:** what the result leads to (next work, a decision, updating product.md).

A kind of work may need a part the five do not have (a bug needs where the broken promise lives); add it. Do not fill a part that does not fit; write why in a few words. For work none of the examples covers, fill the parts by the same rule and tell the user in one line how.

**Results and conditions only.** How to do it (a format, a library, a tool, who does it) goes to task.md's Candidate means, not to the spec, even when the user named it or said it as an instruction. Unless the records show it was already compared with other ways, ask in one line whether it is a required condition, even when it looks clear; the user may not know it is a choice. Bad: "call the discount engine to apply the coupon". Good: "a valid coupon lowers the order total. Candidate means: the discount engine".

**With the draft, show a smaller scope** that checks the same result: one of the several things asked for first, or the first half of a flow. Trimming details while keeping everything asked for is not smaller. If it cannot be smaller, say so in one line. A smaller scope cuts the number of features, not the polish of the features shipped. If a choice convenient to implement pushes effort onto the user (making them fix and re-upload a received file, re-enter the same thing, refresh to see whether it finished), fix it toward the user or show the user that cost and ask. Starting thin is the order of building; only throwaway drafts and experiments are built cheaply (Experience First; 37signals "half a product, not a half-assed product").

A few looks at the code or material to settle a part are fine. If a part waits on more than that, leave it blank with what it needs.

**A spec is a draft until the user confirms it in so many words.** Writing the draft into task.md is fine; mark it as a draft. When the user confirms, rewrite Spec to what they confirmed, log the confirmation with their words, and stop.

## Change a confirmed spec

When "this too" or "drop that" comes up mid-work, hold it against the spec.

- Say what changes: what scope and which done criteria are added or removed.
- For an addition, ask whether it goes into this work or becomes separate work. Do not widen the spec before the user decides.
- A change the user already decided ("drop that this time") is applied without asking again.
- A branch the spec's branch table leaves unsettled is not an addition: settle it with the user and write it into the branch table.

## A project with no records

One project covers a product or repository. Establish its lasting purpose, users, value and principles with the user following records/product.md. Record agreed journeys in the task when there is no Story Map. Follow the shared knowledge rules in always/5-records.md for existing maps. Resolve open decisions in conversation or propose an explicit task when further work is warranted.
