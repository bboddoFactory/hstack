---
name: interaction
description: "hstack's know-how for deciding what a person meets: the flow, the arrangement and the look (Structure, Skeleton, Surface), in any medium (a screen, a command's output, a document, a video), so each product's experience stays consistent and complete. It does not settle why, for whom or what is delivered (Strategy, Scope), and it is not for what only the builders read (logs, internal diagnostics). When to use it: always/work-frame.md."
---

# Interaction

**Purpose:** keep what a person meets consistent and complete in each product: the same situation gets the same answer, and nothing is left to a default no one chose. Left alone, what a person meets fills with the most common default each time; the same thing looks different from place to place, and waiting and failure stay as the code happened to leave them. Aligning it later means moving everything built so far. So every decision goes into the frame from the first one, and a decision made a second time becomes a rule there and then.

**Not doing:** settling the spec (it only brings out the scenes and states the spec lacks); choosing the code structure (it brings out the conditions a structure must keep); building; trying out the finished work (review); drawing explanation pictures (browser-explain).

## The frame

Whatever comes, hold it against the same three lenses; each has its moment.

- **Who chose it, and why (every decision).** AI slop is what no one chose: an empty place a model or a tool filled with the most common choice (hstack's definition).
- **The plane (start on the plane the decision is on; go up only when a plane it leans on is empty).** The planes, their order and where each one's answers live are in always/work-frame.md, "Two sides of work a person uses". This skill takes the lower three (Structure, Skeleton, Surface) and keeps their answers in interaction/. When a plane above (Strategy, Scope) is empty, say so and settle it there with the user first.
- **Off the normal path (whenever it can wait, fail, be empty or go wrong).** A place that shows data has the five states of the UI Stack: go through each one for that place, and each ends as what shows, not here (why), or open. The branches of what the person does (the unhappy path) are read from the spec's branch table in task.md; a branch the table does not settle, or a spec with no table, is a gap: say so and the main reads and follows define's procedure for changing a confirmed spec and settles it with the user before building on it. Choosing only the normal flow and leaving the rest to defaults is slop too.

## Core ideas

- **Good looks have three layers.** The basics of a screen (visual hierarchy, alignment, spacing, readability) are rules, not values; they are confirmed once with the floor checklist, then kept. What a rule asks (what matters most on this screen) is asked of the user, and the values inside the rules come from the look and feel. The look and feel (what makes it feel like this product) and expression (motion, micro-interactions, scroll effects) the user chooses. No slop is the floor; the aim is a screen with a look and feel the user chose.
- **What the main decides, and what the user chooses.** What product.md or interaction/ already answers: the main follows it and says so in one line. The basics of a screen and the [floor checklist](references/floor-checklist.md)'s items that nothing answers yet: confirmed once as one bundle, as the checklist says. What nothing answers yet but changes what a person does, the look and feel, expression and taste: the user chooses. Do not ask about trivial values.

## Theories

The source index of the theories this skill leans on. Use one when its moment comes and tell the user its name and short meaning; when none applies, name none. Each sits on the plane where its decision is mostly made. The planes themselves are in always/work-frame.md.

| Plane | Theory | Meaning | When | Kind and source |
|---|---|---|---|---|
| All | Consistency and standards | The same thing gets the same words, the same shape, the same behaviour | Before deciding anew, look at the answer already there; when the same thing shows up in another place | Common practice, Jakob Nielsen's usability heuristics |
| All | Jakob's Law | People expect things to work the way they learned elsewhere; a common shape, chosen, is a good choice | Choosing between a common shape and a new one | Common practice, Jakob Nielsen |
| Structure | UI Stack | The five states of a place that shows data: ideal, loading, empty, error, partial | Deciding a place that shows data | Common practice, Scott Hurff |
| Structure | Visibility of system status | Show what is happening at the right time; no action ends in silence | Deciding the response to an action, progress, the result | Common practice, Jakob Nielsen's usability heuristics, no. 1 |
| Structure | Three response-time limits | Under 0.1 s feels instant, up to 1 s keeps the flow, past 10 s attention leaves | Deciding when and how to show loading | Common practice, Jakob Nielsen, *Usability Engineering* (1993), after Robert Miller (1968) |
| Structure | Progressive disclosure | Show what is used often first; open what is rare when it is needed | Too much for one place; where advanced settings or details go | Common practice, Nielsen Norman Group |
| Skeleton | Visual hierarchy | Set the order the eye follows by size, weight, colour and position, to fit the screen's job. A screen for seeing or doing one thing makes that one thing largest. A screen for scanning and comparing many keeps the cells even and the reading order inside every cell the same. A screen for long reading keeps emphasis low and reading easy | Deciding what a screen shows first | Common practice, Adam Wathan and Steve Schoger, *Refactoring UI*; for comparing, Edward Tufte's small multiples (*Envisioning Information*) and Stephen Few, *Information Dashboard Design* |
| Skeleton | Gestalt principles (proximity, similarity) | Things close together read as a group; things alike read as one kind | Deciding what to group and what to separate; use space before borders | Common practice, Gestalt psychology (Max Wertheimer) |
| Skeleton | Fitts's Law | The time to reach a target grows with its distance and shrinks with its size | Deciding the size and place of what is pressed often | Research, Paul Fitts (1954) |
| Surface | Norman's three levels | First-sight pull (visceral), ease while using (behavioral), meaning after use (reflective) | Deciding which kind of good matters most on a screen; how much expression (motion, scroll effects) to use is decided here | Common practice, Don Norman, *Emotional Design* (2004) |
| Surface | Choosing from scales (type scale, spacing scale) | Pick type sizes and spacing only from a few set steps | Setting a size or a spacing value | Common practice, *Refactoring UI*; modular scale (Tim Brown) |
| Surface | 60-30-10 | Base 60, secondary 30, accent 10; an accent that fills the screen emphasises nothing | Deciding where and how much colour goes | Common practice, a rule of thumb from interior design |
| Surface | WCAG | Text contrast, not by colour alone, visible focus, reduced motion | Deciding colour, state display, motion (focus order and target size also touch Skeleton) | Industry standard, W3C WCAG 2.x |
| Surface | Aesthetic-usability effect | People find better-looking screens easier to use; good looks are part of the experience, not decoration | When the look is about to be put off as "decoration, later" | Research, Masaaki Kurosu and Kaori Kashimura (1995) |
| Surface | Boldness in one place | A big, eye-catching expression goes in one place per screen | Once it is decided to use expression boldly | Example, Anthropic's frontend-design skill |
| Choosing | Parallel prototyping | One draft alone is judged leniently; comparing several different ones works. Candidates are far apart on the plane being chosen; when choosing structure, candidates that differ only in look or arrangement are variants of one | Choosing what has to be seen to be chosen | Research, Steven Dow et al. (2010), "Parallel prototyping leads to better design results, more divergence, and increased self-efficacy"; Maryam Tohidi, Bill Buxton et al. (2006), "Getting the right design and the design right" |
| Choosing | Style tile | Gather the look-and-feel materials (type, colour, texture) on one sheet and pick a direction before drawing whole screens | Choosing a look and feel | Common practice, Samantha Warren |
| Choosing | Chesterton's Fence | Remove what you cannot explain only after finding why it is there | About to remove or change a value or a shape no one can explain | Common practice, G. K. Chesterton |
| Choosing | Interface inventory | Collect, once, every piece and value of what exists now | Firming up a product whose screens piled up without a frame | Common practice, Brad Frost |

## The loop

Each time what a person meets is touched, go round one short loop (Laziness Protocol: lean to the smallest change; one decision in one place).

1. **Place it.** Decide which plane the decision is on (when several, start from the top one) and read what that plane's home already holds: interaction/README.md's index, then only the lines that apply. Do not ask again what is decided. If the repository has a team design document, read it alongside (team guidance, always/5-records.md).
2. **Find the gaps.** Write the place's purpose and conditions (who, on what device or medium, to do what, what must not be lost). Look through the three lenses for what is empty and write each gap as an `open:` line in task.md. For each action the person takes there, its response is a decision, not a detail: what shows while it runs, right after it succeeds, and when it fails (Visibility of system status). One that nothing answers yet is a gap.
3. **Fill them with the user.** For each gap, decide whether the main decides or asks (Core ideas). For what is asked, bring named candidates that start from the conditions, as always/2's **Options** says. **Drafts.** What has to be seen to be chosen is shown as two or three drafts side by side on a comparison board, drawn by the main: the main reads and follows browser-explain's procedure for one, which keeps it out of the product's repository. Drafts are never made in the product's code or as a page or file of the main's own. What can only be judged after days of use is not a draft: it is built as a layer and used. Every candidate keeps the [floor checklist](references/floor-checklist.md).
4. **Store it.** Write the choice into interaction/ by its definition (records/interaction.md): a first use goes to Once used and moves to Rules at its second use, what fits one touchpoint only goes to touchpoints/, what cannot be decided now goes to Open problems, and every Rules and Once used line carries its why and its source.

The first time this skill is used on a product that already has what people meet but no interaction/, ask the user whether to firm it up once ([foundation](references/foundation.md); Foundational Thinking: lay first the base every later step benefits from) or to place decisions in the frame from the current one on.

## References and when to open them

Open a reference only at its moment.

| Reference | Holds | Open it when |
|---|---|---|
| [floor-checklist](references/floor-checklist.md) | The basics of a screen, accessibility, real data and each medium's floor, as values; slop shapes already met | Before showing a board or a result to the user, and when checking what was built; on any plane |
| [look-and-feel](references/look-and-feel.md) | Showing direction boards, turning reactions into feeling words, picking a base style; asking how much expression | Surface is to be decided and the product has no look and feel yet; Structure and Skeleton must be settled first. When the user says the look is off, first check the floor checklist for what is broken; if nothing is, open this |
| [foundation](references/foundation.md) | What to gather, setting up the first version, closing problems one at a time | The user chose to firm up a product whose screens piled up without a frame |

## Never

- Do not carry one medium's rules into another as they are. The familiarity people expect (Jakob's Law) differs by medium; follow each medium's own floor.
- Do not pass a board without browser-explain's check, or a built screen without the main opening it on the device and at the width the user actually opens it on.

## Delegation

The main draws drafts itself (step 3's **Drafts**). Gathering facts (scanning what exists now, collecting outside references) follows investigate's Delegate: the main looks itself, and uses the Gathering seat only in its two cases. Read docs/agent-calls.md before delegating.

| Seat | Models | Request |
|---|---|---|
| Gatherer x2 | investigate's Gathering seat | investigate's [research request](../investigate/references/research-request.md), with what to gather and the paths; for the foundation, its step 1 |
