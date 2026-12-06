---
name: review
description: "hstack's know-how for having finished work used by eyes that took no part in making it, to find the gaps that only show in use before it ships: agreeing with the user a mission, who uses the work in what situation and the way in; one request to two fresh agents who use the work as its user would; and their reports read into findings with a reproduction, so the user chooses what to fix, accept or drop. Any kind of work. It does not re-check the done criteria, break design candidates, fix, or close the work. When to use it: always/work-frame.md."
---

# Review

**Purpose:** the people who made the work share its blind spots, and some gaps exist only once the thing is put together and used, so before it ships, eyes outside the making use it as its user would and the user chooses what to do with what they find.

**Stop:** when summary.md holds the findings and the user's choice for each.

**Not doing:** checking the done criteria and the spec's quality goals one by one (each layer's check did that); finding what shows on paper, such as who decides what or what cannot change together (architecture, red-team); fixing; closing or shipping the work.

Needs the finished work (checked by the main) and a confirmed spec in the records. The user's own check of the last layer may run at the same time; what the user finds joins the findings. Without them, say so and decide with the user what to do first.

## 1. Agree the review

Agree with the user, before anything is delegated:

- **The mission:** one purpose of the work written as a task its user would do ("export a month of records and import them on a new device"; "follow the guide from a clean machine to the first result").
- **Who uses it, in what situation:** the person, the device or medium, the conditions (a phone on a slow network, a first-time reader).
- **The way in:** the address, command or file the reviewers start from.

What the work touched that is costly to undo sets how far the mission goes: when it touched stored data, security or something that goes out, the mission passes through it and the reviewers check it to the end state; when it touched none of these, one mission along the main purpose is enough.

Where an agent cannot stand in for the user (the pace of a video, whether a text is a pleasure to read), say so now: those come back as things for the user to try, and what the user finds counts as a finding.

## 2. Write the request

Write one request at `review/<topic>/request.md` in the work item from [the request template](references/request.md), carrying what §1 agreed. Leave out the log, layers.md, the main's suspicions and any line of your own telling the reviewers what not to raise.

Prepare each seat's own copy at the version under review (docs/agent-calls.md) and check that it matches that version.

## 3. Give it to two seats

Give the same request to the two seats (Delegation below).

## 4. Read the reports

Agreement between the two reports is not proof. For every finding you will raise, run its reproduction yourself or open the evidence; where the reports differ, find out which holds.

Write `summary.md` beside the reports:

- **Findings:** for each, the situation and what the person using the result sees; the kind (differs from what was decided, nobody decided it but it is a problem in use, or it touches what cannot be undone); both, one, or disagreeing reports; ran, read or reasoned, and what you re-ran; the reproduction. A done criterion that fails in use is a finding.
- **Qualities:** each quality a reviewer picked, its problem threshold with source and conditions, and the result or "not measured" with the reason.
- **Covered:** what held, and what neither report looked at, so that "no problem" says what it covers.
- **For the user to try.**

Drop remarks on the shape of code or text and matters of taste.

## 5. The user chooses

Raise only what needs a choice, each as what happens to the person in which situation, how often, and your recommendation. For each the user picks one:

- **Fix:** say what the fix changes: the spec (it was wrong or silent), the structure (it cannot hold this), or the build (it differs from what was decided). The finding leaves with its reproduction. A fix to the spec is first settled with the user (a reopening, work-frame **Stages**); then the fix starts by turning the finding into a failing check.
- **Accept:** a known limit, written in task.md under Results and open.
- **Drop.**

Write each choice in summary.md.

## Delegation

Read docs/agent-calls.md before delegating.

| Seat | Who | Request |
|---|---|---|
| Reviewer x2 | Opus xhigh + Astra xhigh, each in its own copy, test data and ports | [references/request.md](references/request.md) |
