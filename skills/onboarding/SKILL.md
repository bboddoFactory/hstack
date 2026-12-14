---
name: onboarding
description: "Establish or refresh a project's product direction, user journeys and verified structure with the user. Use on an accepted onboarding offer or a direct request, including for an existing project."
---

# Onboarding

**Purpose.** Help a new lead understand who the project serves, what people can do, and where to verify how it works.

**Finish.** The user has reviewed the direction. Product, Story Map and the Project Map overview exist. Gaps are explicit and an independent handoff has succeeded. Keep incomplete work open.

## Start from evidence

Check `hstack onboarding status --manual` on explicit invocation and use `hstack onboarding begin` on acceptance. Resolve identity in the execution environment. Direct invocation counts as acceptance even when suggestions are suppressed. Resume its unfinished onboarding task first. Otherwise open one onboarding work item with the user's authority. Keep evidence and remaining questions there. Registration itself starts no worker and creates no checkout.

Read existing product, stories, maps, decisions and relevant open work first. Then inspect project materials and the actual structure needed to check them. Follow [record definitions](../../records/project.md). Separate established decisions, observed behavior, proposals and gaps. A screen can show what a product currently does without revealing whom the user intended it for. For a new project without material, begin with the user's intent.

## Discover the product together

Ask about the most consequential missing decision first. One answer can establish several facts. Reuse it. For example, “I want shop staff to confirm a reservation while the customer is on the phone” identifies a persona, a situation and an outcome. Ask what would make that call successful if it is still unclear.

Use [Product](../../records/product.md) as a coverage check. Review the resulting problem, goal, personas, scenes, value, observable success, principles and exclusions with the user. Scale the detail to the project. Record uncertainty in the work item. Research only when a decision needs evidence.

Sketch the broad sequence of user activities. Confirm useful outcomes across those activities. Refine the relevant [Story Map](../../records/story-map.md) cells and preserve existing links. Check which experiences are actually available. A new product may have only planned outcomes. No release grouping or task selection is required.

Build [the overview](../../records/map.md) from verified facts, with the shortest route to supporting evidence. State the limits of what was checked. A plan can be linked as a plan. Add detail pages only where needed. Leave task specifications, architecture and implementation for their respective decisions.

## Check the handoff

Start or resume the onboarding task returned by the CLI. Before asking a reader, follow [How to call](../../docs/agent-calls.md#how-to-call). In Herdr, keep the handoff open until the managed prerequisites are satisfied.

Choose several realistic requests before starting the check. Keep expected answers with the lead. Use fresh independent readers through the base CLI. Provide project records and sources without this conversation, scoring instructions or expected answers. Ask each reader to cite evidence and identify uncertainty. Grant read-only access, with any required report confined to this task.

- For a new product, ask what a particular person is trying to accomplish, which journey addresses it and what assumption still needs confirmation.
- For existing work, ask where to begin a representative change, which dependencies matter, and how to verify the behavior. Include a separate user-facing question.

Inspect the cited sources yourself. Record the request, evidence, gaps and outcome in the onboarding task. An unsupported claim, missed material dependency, need to reconstruct the original conversation or unavailable reader leaves the check incomplete. Repair the relevant record and retry with a fresh reader. Follow the normal close review. No developer plugin is required.

Use `hstack onboarding handoff --help` for the evidence format. Save the reviewed scenarios via stdin and check them with `hstack onboarding handoff <project> <task> --check`. This verifies their form. The lead checks their truth against the cited sources. Only then preview normal task closure.
