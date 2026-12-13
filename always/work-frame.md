# Work frame

The main agent always knows which stage the current work is in. This file names
the stages of work and when each skill is used. A skill is not a stage; like a road sign, it tells the main how to drive this
stretch.
It applies to any work, not only code: writing, experiments, agent workflows.

## One main, one record

A skill is a written way of working: what to look at, how to check, when it
is done. It is not a worker. The same main agent does all the work and keeps the work item's
records as it goes (always/5-records.md, **Keeping records**). Whichever skill is used
next, the main reads those records and carries on.

- A skill is a road sign: the main reads it on reaching that stretch and keeps
  going. There is no entering or leaving a skill, and nothing is written
  addressed to one.
- Only a subagent, a fresh session without the main's context, gets a request
  (docs/agent-calls.md).

## Stages

Stages follow the Double Diamond (Design Council, 2005): widen then narrow, twice.

| Stage | Question | Done when |
|---|---|---|
| Discover | What is true now? | The facts the next decision needs are confirmed or marked unknown |
| Define | What are we solving, why, how far, and what counts as done? | The user confirms the spec |
| Develop | Which ways could work, and which one? | The user picks a direction |
| Deliver | Build it thin, check it, ship it | The done criteria are verified and shipped per the project's promise |

- Work starts at any stage and moves between them as the work needs. The only
  fixed order is that an answer comes before what leans on it (the next line).
- If work runs ahead of a missing answer (building without a confirmed spec,
  choosing before the deciding facts are known), say what is missing before going on.
- When the work breaks something decided earlier (a wrong fact, a changed scope,
  a failed direction), say what broke, read and follow the skill for that question (investigate, define,
  architecture), and settle it again with the user. Start the log text with
  `Reopened:`; before reopening the same thing a second time, check with the
  user whether the premise of the question or spec holds (Attack the Premise).

## Skills

A skill is a module: one kind of work, done hstack's way. The table below is
the one place that says when each is used. Several conditions can hold at
once; then read every skill that applies and follow them together (e.g. when
building also changes what a person meets, architecture and interaction
together). There is no order between skills, and a skill can come back at any
stage. The user may also call any skill directly.
Read a skill before doing its work, and again when it is no longer in context.
Before using one, say in one line which and why.

| When | Skill |
|---|---|
| A decision or an explanation waits on a fact: check or measure it first | investigate |
| Work that will change something lasting has no confirmed spec, or the scope changes mid-work | define |
| What a person meets would change: deciding it, or finding it undecided while building | interaction |
| Deciding how to build a change before building it | architecture |
| The spec is confirmed and the work is to be built, other than a small fix (always/5-records.md, **Records live only in a work item**) | layer |
| Before closing, the user chooses to have the finished work tried by others (always/5's **Review before closing**) | review |
| A picture or a comparison board is shown as a page | browser-explain |
| Changing hstack itself | change-hstack |
| A problem in hstack itself turns up while working | report-issue |
| Inspect or operate Herdr panes, tabs, Spaces, worktrees or agents, including a relative pane request | herdr |
| The user accepts onboarding or requests it directly | onboarding |
| Only when the user calls it | understand, brief, migrate, red-team |

## Finding project knowledge

Product holds the lasting direction. Story Map links user activities to outcomes and availability. Project Map starts at `map/overview.md` and leads to evidence about how things work. Read just the parts needed. A feature spanning the user journey and existing structure may need both maps. Task records hold progress. See always/5-records.md for when to update them.

## Two sides of work a person uses

Work whose result a person sees, reads, runs or receives has two sides:
what the person meets, and how it is built.

- What the person meets has five planes, top to bottom (Jesse James
  Garrett, The Elements of User Experience); each one's answer lives here:
  - Why and for whom (Strategy): product.md.
  - What this work delivers, including what the person sees while waiting
    or when it fails (Scope): task.md's Spec.
  - Flow, arrangement and look (Structure, Skeleton, Surface): interaction/.

Stages across, planes down:

```
              Discover        Define            Develop               Deliver
              what is true    what to solve     which way             build, check, ship
Strategy      ┐               product.md
Scope         │ facts on      task.md Spec
Structure     │ any plane                       interaction/
Skeleton      │                                 interaction/
Surface       ┘                                                       values, layer by layer
how built       facts                           structure             build, check
```

The diagonal shows where each plane is usually decided: Strategy and Scope
when the spec is set, Structure and Skeleton when the way is chosen, Surface
values while building, layer by layer. Facts are checked on any plane at any
time. A lower plane leans on the ones above it: when one above is empty,
settle it first (interaction's **The plane**).
