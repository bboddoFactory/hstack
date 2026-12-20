---
name: onboarding
description: "Use when the user explicitly invokes onboarding or asks to onboard a new or existing project, including a request to establish or refresh its product goals, personas, user journeys and project map together. Ordinary coding, review, delegation, missing records and session startup do not request onboarding."
---

# Onboarding

**Purpose.** Help a new lead understand who the project serves, what people can do, and where to verify how it works.

**Finish.** The user has reviewed the direction. Product, Story Map and the Project Map overview exist. Gaps are explicit and an independent handoff has succeeded. Keep incomplete work open.

## Start from evidence

Run `python3 <hstack-root>/records/records.py onboarding-status` from the requested project. This reads existing records without initializing them. For a status question, report the result and stop.

A direct skill invocation or a clear request to onboard authorizes `python3 <hstack-root>/records/records.py onboarding-begin`. This resumes the existing task or opens one for the requested initial setup or refresh. A complete status still allows an explicit refresh. Keep evidence and remaining questions there. Registration starts no worker and creates no checkout.

Read existing product, stories, maps, decisions and relevant task files and logs, including closed tasks. Recheck earlier findings against current evidence before publishing them.

Use `python3 <hstack-root>/records/records.py read <project> <path>` to obtain the revision for each document. For the first save of `story-map.md` or `map/overview.md`, send Markdown on stdin to `python3 <hstack-root>/records/records.py write <project> <path> --revision missing --onboarding <task>` with the task key returned by onboarding-begin. For existing documents, use their current revision and omit `--onboarding`. Reconcile a conflicting edit before retrying.

Inspect project materials and the actual structure needed to check them. Follow [record definitions](../../records/project.md). Separate established decisions, observed behavior, proposals and gaps. A screen can show what a product currently does without revealing whom the user intended it for. For a new project without material, begin with the user's intent.

## Discover the product together

Ask about the most consequential missing decision first. One answer can establish several facts. Reuse it. For example, “I want shop staff to confirm a reservation while the customer is on the phone” identifies a persona, a situation and an outcome. Ask what would make that call successful if it is still unclear.

Use [Product](../../records/product.md) as a coverage check. Review the resulting problem, goal, personas, scenes, value, observable success, principles and exclusions with the user. Scale the detail to the project. Record uncertainty in the work item. Research only when a decision needs evidence.

Sketch the broad sequence of user activities. Confirm useful outcomes across those activities. Refine the relevant [Story Map](../../records/story-map.md) cells and preserve existing links. Check which experiences are actually available. A new product may have only planned outcomes. No release grouping or task selection is required.

Build [the overview](../../records/map.md) from verified facts, with the shortest route to supporting evidence. State the limits of what was checked. A plan can be linked as a plan. Add detail pages only where needed. Leave task specifications, architecture and implementation for their respective decisions.

## Check the handoff

Use `python3 <hstack-root>/records/records.py start <project> <task>` with the returned keys. Before asking a reader, follow [How to call](../../docs/agent-calls.md#how-to-call).

Choose several realistic requests before starting the check. Keep expected answers with the lead. Use fresh independent readers through the selected provider CLI. Provide project records and sources without this conversation, scoring instructions or expected answers. Ask each reader to cite evidence and identify uncertainty. Grant read-only access, with any required report confined to this task.

- For a new product, ask what a particular person is trying to accomplish, which journey addresses it and what assumption still needs confirmation.
- For existing work, ask where to begin a representative change, which dependencies matter, and how to verify the behavior. Include a separate user-facing question.

Inspect the cited sources yourself. Record the request, evidence, gaps and outcome in the onboarding task. An unsupported claim, missed material dependency, need to reconstruct the original conversation or unavailable reader leaves the check incomplete. Repair the relevant record and retry with a fresh reader. Follow the normal close review. No developer plugin is required.

Save the reviewed JSON on stdin with `python3 <hstack-root>/records/records.py onboarding-handoff <project> <task>`. Include the main session ID in `lead_session` and at least two distinct questions in `scenarios`. Each scenario needs an independent `reader_session`, a `question`, a nonempty list of `evidence`, a list of `unresolved` points and a `result` of `pass` or `fail`. Run the same command with `--check` to verify readiness. Check the evidence against sources before previewing task closure.
