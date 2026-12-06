---
name: architecture
description: "hstack's know-how for deciding how to build a change before building it: following the change's path through the code or the procedure, checking who decides each thing several parts lean on, weighing the shape built had the requirement been known with the bolt-on way, and saying when a candidate moves who decides or changes what cannot be changed together. Any kind of work: code, writing or video, an agent workflow. It does not settle the spec, choose what a person meets, or build. When to use it: always/work-frame.md."
---

# Architecture

**Purpose:** a design mistake costs more the longer it stays, so before anything is built, check the structure the change will sit on and let the user choose a direction knowing why.

**Stop:** when the user has chosen a direction and task.md holds it with its premises. For work that touches nothing: the one line saying so.

**Not doing:** settling the spec (define); choosing what the person sees and does on the screen, which it takes as a condition to keep, saying when a structure cannot keep it; building.

Needs a confirmed spec. Without one, say so and decide with the user whether to settle it first.

## 1. Check before building

Before writing code or changing a procedure, follow the change's path from where it starts to what is seen at the end, in the code or the material itself. On the way, find what this change leans on that other parts lean on too: a state, a judgment, a stored shape, a promise made outside, and the foundations the change touches (environments, settings, where data lives, migrations, backup, errors and logs, secrets). For each, find who decides it and what cannot be changed together with it. Write them in the [decider table](references/decider-table.md) in `design/<topic>/summary.md` in the work item, and show it.

If the change touches none of these (wording, spacing), skip the table, say so in one line, and go on.

## 2. Write the candidates

Write the ways to build it. Before writing them, look for a known pattern, data structure or algorithm that fits the shape of the problem (a state machine for flags that must agree, an outbox for a write that must also reach another system) and build candidates from it where it fits; say which simpler way you set aside. When the table shows something decided in two or more places, or something that cannot be changed together, draw the shape that would have been built had this requirement been known from the start, and weigh it with the bolt-on way among the candidates (Redesign From First Principles). For that shape, first decide again what each part holds and what it need not know, then add the path from today's code to it. Which candidates are offered follows always/2's **Options**. Write the candidates in the same summary.md and fill the table's "decided by, per candidate".

Each candidate starts from the simplest shape that meets the spec:

- **Do not build what this work's done criteria do not require (YAGNI, Laziness Protocol).** For everything added, you must be able to name which code or person uses it now. If you cannot, do not add it, and do not ask whether to add it. Common cases: a DB column no screen reads, a function argument or option nobody passes, an interface with a single implementation, an endpoint made "because it might be used later". If some work is likely to use it, note it in one line in that work's record.
- **Do not apply YAGNI to work that makes change easy.** It makes the current change cheaper rather than serving a future feature. E.g. tests, lint, type checks, a single boundary (API client, settings module). Devices that pay off when many people change things together, like CI, are replaced by a check run locally with one command while you work alone.
- **Keep what is used in the single simplest shape too (KISS).** Splitting states, kinds, stages, files, or layers, or adding an abstraction, needs one of these three. Weigh the three for each split; if none holds, keep it as one and split when it actually becomes a problem.
  1. The user's task differs.
  2. Splitting later is expensive (accumulated data, a promise published outside).
  3. Keeping it as one goes silently wrong.
  When a design threads one new value through many layers (screen, API, DB), first see whether it can be read directly where it already exists (Laziness Protocol).
- **Before adding anything, look first for what to remove (Subtract Before You Add).** When about to add code, rules and docs, settings options, dependencies, tests, screen elements, or steps of a work procedure, first look for something that already does it, something no longer used, or something this can merge with. If found, remove or merge, then add. Before removing, find out why it is there. Do not guess "unused"; confirm with tools (search, find references), and find the reason in git history, comments, and work logs. If no reason is found and you cannot tell what removing it would break, do not remove it; tell the user (Chesterton's fence). If a fix failed once, clear out the traces of the earlier attempt (temporary checks, debug output, workaround flags) before the next fix.

If a candidate turns on product behaviour not yet decided, ask it as a concrete case before going on.

## 3. The user chooses

Show the table and the candidates. When a candidate moves who decides something, leaves something decided in two or more places, or changes the shape of something that cannot be changed together, write one line under the table: "Costly to get wrong: <the condition in words>, <what moves, from where to where>" (e.g. "Costly to get wrong: who decides the price moves from the server to the app"). When none holds, write nothing. The user chooses the structure, not only how it looks: do not settle the structure yourself and ask only about the screen.

- **Several decisions to ask the user about during design is a sign the shape is too much.** E.g. having to ask separately how many kinds of failure there are, how to show each, and whether to store them apart. Before asking, see whether merging what was split reduces the questions.

## 4. Keep the decision

Write the chosen direction in task.md's decisions with its premises and who decided each part, and link design/<topic>/summary.md, where the table stays, so a later change can see what leaned on what and whether a premise has broken. Settle now what, if it changed later, would have to change in several deciders or in something that cannot be changed together; leave what stays inside one decider to when it is built, and write each such point as an open line with when it must be decided. Decide by the cost of being late: data shape, the representation of time and money, and secrets are usually settled now. Before logic, get right the data shape and core types it will handle, because data shape is the most expensive thing to change once data piles up (Foundational Thinking; it pulls against "keep it small" from Laziness Protocol, and this is the resolution between them).
