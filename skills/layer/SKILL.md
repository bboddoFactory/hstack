---
name: layer
description: "hstack's know-how for building a chosen direction in thin steps: cutting the recorded path into layers that each end in something the user can see or run, deciding at each layer's start the design that was left open, checking each such point against the decider table, writing the tests from the promises, handing the code to an implementer in the work item's worktree, and checking the real result before the user does. Any kind of work: code, writing or video, an agent workflow. It does not settle the spec, choose the structure, or review the finished work. When to use it: always/work-frame.md."
---

# Layer

**Purpose:** detail decided before anything is built does not hold, and a person cannot keep a whole work item in their head, so the work goes in thin steps: each layer decides its own detail while looking at the real code or material, gets built and checked, and is seen by the user before the next.

**Stop:** a layer stops when its result is checked by the main, the user has checked it, and layers.md says so. The skill stops when the last layer is done.

**Not doing:** settling or changing the spec (define); choosing the structure, which stays as chosen and is reopened only for the part that hits it (architecture); reviewing the finished work with other eyes (review).

Needs a confirmed spec and, when the work leans on anything several parts share, a recorded direction (task.md's decision line and the page with the decider table). Without a spec, say so and decide with the user what to do first. Without a direction, the first point in §2 that hits a rule is where the structure check starts.

## 1. Cut the path into layers

Take the order from the recorded path from today's code to the chosen shape, and cut it so that each layer ends in a result the user can see or run on its own.

- A row with nothing of its own to check is not a layer: setup, settings, migrations and docs go into the layer whose result needs them.
- Layers build on the ones before. Put first what could shake the direction (the riskiest unknown) and the foundation later layers lean on (Foundational Thinking). Work that starts from nothing begins with the thinnest flow that runs end to end (walking skeleton): it is that foundation, and it checks first that the parts fit at all. Reuse what already works. That first layer also lays a top-level error handler that catches otherwise unhandled errors and logs them (without one, failures vanish silently), and the project's way to check: what to start, how to operate it, where to see the result, and how to stay clear of the app and data in real use; settle it with the user and write it under Run and check in conventions.md. If real data will soon pile up, it also lays, as thin as can be, separate environments, settings, where data lives, and database schema migrations.
- A layer that leans on no earlier layer is not tied to the order. After each layer's name, write the layers it leans on, e.g. "(on 1)"; layers that lean on none, or share only a settled contract, are built at the same time (§2).
- Each layer ends in a working state; inside a layer the middle may break. Callers move and old paths are removed in the same layer. When callers cannot change at the same moment, old and new stay side by side and a later layer removes the old once they have moved (Migrate Callers Then Delete Legacy APIs).
- New behaviour and clean-up are separate layers: one is checked by what now works, the other by the same behaviour and the same tests passing.
- Do not shrink a layer by dropping what the current promise needs (correctness, keeping data, showing failure). When cutting, cut the number of features, not the polish of what ships: if a choice convenient to build pushes effort onto the user (uploading again, entering the same thing again, refreshing to see whether it finished), fix it toward the user or show the user that cost and ask (Experience First).

Write the plan in layers.md by [its shape](../../records/layers.md); a plan with one layer is still a table with one row. layers.md holds only the current plan: a change is one dated line with its reason in log.md, and a split keeps the parent's number (2-a, 2-b). Show the table and let the user confirm it.

## 2. Start a layer

Brief in three lines: what the user sees now, what this layer adds, what they will see after it.

Then bring out the design this layer must decide: what task.md lists as open for this layer, what reading the code or material for this layer brings up, and each branch this layer touches that the spec's branch table does not settle (all of them, when the spec has no table). An unsettled branch is a gap in the spec, not a detail: the main reads and follows define's procedure for changing a confirmed spec and settles it with the user before building that part. Check each point against the decider table in one line and sort it:

| The point | Who decides it |
|---|---|
| Hits a rule of the table: something new that several parts lean on, a change in who decides a row, or a change in the shape of something that cannot be changed together | the user, from candidates the main works out for that point only by reading and following architecture, on the same decider table; a row decided earlier that changes is a reopening (work-frame, **Stages**) |
| What a person meets | split as in interaction's Core ideas |
| Costly to reverse | the user, from options (always/2-explain-and-decide.md, **Options**) |
| Stays inside: where a file goes, a function's shape, names (always/2-explain-and-decide.md, **Ask or do**) | the main; say it in one line |

Example: "Showing more than the spec promises, or less: visible → the user picks." Not in the examples: sort by the same rule and say it in one line; when it is unclear which row a point is in, it goes to the user.

Then the scenarios: what the user will do and see at the end, including the failure that matters. If the scenarios show two results the user could accept one of and send back the other, propose splitting the layer.

Then the test plan (§3): the existing tests this layer widens, merges, rewrites or deletes, and the new tests by kind (scenario, contract, can't-change-together, failure). Tests that turn on a pick follow the pick. The user confirms the scenarios and makes the picks before anything is handed over.

## 3. Write the tests

The main writes the tests from the promises, before handing anything over:

- what the user does and sees (the scenarios);
- the shape one decider hands another, a row of the table (a contract test);
- what cannot be changed together: stored data the new code must still read, a client already installed;
- the failure paths the user sees the result of.

First read the existing tests this layer touches: widen one that already covers the behaviour, merge ones that check the same thing, rewrite one tied to internals into one that checks behaviour, delete one whose behaviour this layer removes. What is checked does not shrink.

Run the new tests and see them fail, or understand why one already passes. For the riskiest behaviour that must stay, break it once and watch its test go red.

For work without code, the main writes down before the maker starts how done will be observed (a first-time reader reaches the named result by the written steps; the cited passage supports the finding; the caption is found from both recorded ranges).

## 4. Hand it to the implementer

Code is written in the work item's worktree (docs/agent-calls.md has the place). Verify the agreed working directory and branch before the first edit and isolate concurrent layers as described below. Write the request at `impl/layer-<n>/request.md` from [the request template](references/request.md) and give it to the seat below; the report comes back beside it.

While waiting, talk the next layer's open points and scenarios through with the user. Layers that §1 marks to be built at the same time are handed over together, each in its own worktree beside the work item's (`<work-name>-layer-<n>`), and merged into the work item's branch after the check. If the merge conflicts, the main resolves it and runs both layers' tests again.

When both parallel layers have much to settle with the user and HERDR is there, propose opening a pane for each parallel layer (the herdr skill). The session in that pane takes that one layer only: it writes its layer's folder (`impl/layer-<n>/`) and log lines through `python3 <hstack-root>/records/records.py log` starting with the layer number, never task.md or layers.md; if the spec or a contract must change, it stops and tells the user. Without HERDR, or if the user does not want panes, talk the layers through one at a time in one session and only build them at the same time.

## 5. When the implementer reports

Read the status line first.

- **Stopped on a point:** sort it as in §2.
- **A test looks wrong:** the main transcribed the scenario wrongly → the main fixes the test and says so; the scenario itself is wrong or impossible → the promise changes, so the user decides; the implementer misread → answer and resume.
- **Too big:** propose the split to the user.

## 6. Check the result

- Check by the way written under Run and check in conventions.md; if none is written, settle it with the user before the first check and write it there. Prefer a way that leaves the user's keyboard and pointer alone. If the live screen must be used, get the user's agreement once for the project, write it down, and say so before each use.
- Run the tests yourself and see that the main's tests were not changed or weakened.
- Check the layer's row in layers.md (Done when) and the spec's done criteria this layer covers, each against what is seen or run.
- Look at the real output: the screen, the response, the data read back, the rendered document.
- Read the diff against the decisions and the table: who decides what, as agreed.
- A fix that blocks a symptom (an empty-value check, a retry, a swallowed error) stays only when that state can legitimately occur; otherwise it goes back to be fixed where the state was first produced. If the user is being harmed now and the symptom must be blocked first, say it is a temporary measure and record the root-cause fix separately (Fix Root Causes).
- **When the same mistake is fixed a second time (in this layer or an earlier one), propose a device that keeps it from happening again while fixing it.** If a machine can recognize the mistake, block it with the smallest one of a lint rule, a type, a test, or a runtime check. E.g. `fetch` written directly outside the client again → a lint rule blocking `fetch` outside the client. A device goes into the project repository and others will follow it, so ask before adding it. If a device cannot be added (the team decides) or the mistake needs judgment a machine cannot recognize, write it with a failure example in that project's `conventions.md` (Encode Lessons in Structure).
- If the result turns out to be two results the user could take apart, propose the split before asking the user to check.

Write `impl/layer-<n>/summary.md`: what was checked and the evidence, what is unchecked, and the decisions the main made for the user (what, why, what it costs if wrong). Commit on the work item's branch. Then tell the user what changed as they will see it, what to check and where, and the decisions made for them. When the user has checked, mark the row done in layers.md.

Follow the Ship line in layers.md for integration. Task closure retains all worktrees. Remove one only on a separate confirmed request after fresh checks. Always preserve the Git primary checkout.

## Delegation

Read docs/agent-calls.md before delegating.

| Seat | Who | Request |
|---|---|---|
| Implementer x1 | Sol high → Sonnet high | [references/request.md](references/request.md) |
