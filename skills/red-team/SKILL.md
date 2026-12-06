---
name: red-team
description: "hstack's know-how for having what is decided attacked by other eyes before the user chooses a direction: a spec, a finding, the structure candidates, a flow a person goes through. It covers writing one request with only that and paths to the evidence, giving it to two fresh agents who took no part, and reading their reports into what holds, where it breaks, and the spec questions only the user can answer. Any kind of work, not only security. It does not decide when to run, design or fix what it attacks, or review built work. When to use it: always/work-frame.md."
---

# Red team

**Purpose:** what the main and the user decide together sits inside their shared frame, so before the user chooses a direction, eyes that took no part attack it: where what was decided (a spec, a finding, the structure candidates, a flow a person goes through) breaks, and how far it holds. The user chooses knowing those conditions.

**Stop:** when summary.md holds, for each thing attacked, what held and what broke and the spec questions, and the user has seen them.

**Not doing:** deciding whether to run it (the user calls it); designing, ranking or fixing what it attacks; reviewing built work (review).

Needs, in the work item, something decided to attack: a confirmed spec, a finding with its evidence, structure candidates, or a chosen flow. Without one, say so and decide with the user what to do first.

## 1. Write the request

Write one request at `redteam/<topic>/request.md` in the work item from [the request template](references/request.md). Leave out your diagnosis, your preference, your ranking and any hint about where the failure is: only the paths differ from one decision to the next.

## 2. Give it to two seats

Give the same request to the two seats (Delegation below).

## 3. Read the reports

Agreement between the two reports is not proof. Where they differ, or where a claim would change what the user chooses, open the code or material yourself. Write `summary.md` beside the reports: for each thing attacked, what held, what broke (situation, what the person using or receiving the result sees, fixable inside it or only by changing who decides, and then the conditions the new holder must meet), where the reports disagree and what you found, and the spec questions.

When candidates were attacked, a failure no candidate can fix leaves conditions: write the candidate that meets them with the caller's method, or say you cannot.

When telling the user, give for each thing attacked what held as well as what broke.

## Delegation

Read docs/agent-calls.md before delegating.

| Seat | Who | Request |
|---|---|---|
| Red-teamer x2 | Opus xhigh + Astra xhigh, each in its own copy | [references/request.md](references/request.md) |
