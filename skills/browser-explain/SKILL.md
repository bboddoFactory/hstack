---
name: browser-explain
description: "hstack's know-how for showing a picture (flow, sequence, structure, ERD, comparison board) as an HTML page beside the conversation, so the user can see a relation or compare candidates. Not for explanations inside the conversation, product screens, or general browser use. When to use it: always/work-frame.md."
---

# Browser explanation

**Purpose:** add a picture to the explanation in the conversation. Keep the explanation and judgments in the conversation. Put only the picture and the words needed to read it on the page.

## Start from the question

State in one question the relation, flow, or difference the user wants to understand. Use it to plan the page without printing a “Question” label on the page. Do not ask again for a purpose you can already tell. The user can ask for a picture without knowing its name. Keep any format they explicitly asked for.

Do not take “like a presentation”, “like PowerPoint”, or “at a glance” to mean that the user wants to advance through slides. Look at what they want to understand and how they want to see it.

## Put the picture first

Use this order from top to bottom. The markup for each place is in the [page skeleton](references/page-skeleton.md).

1. **Page title.** Name what the page depicts. Leave background, history, and introductory paragraphs out of the space below the title.
2. **Figure section.** Give each figure a heading, a subtitle, and the figure itself. The heading states the claim to read from the figure in one sentence (e.g. “Once the order is saved, the notification server sends only once”). The subtitle names and briefly defines the diagram type and gives one sentence on why it fits the question. This teaches the user the name and how to choose it. Add parts such as comparison tables or bars next to the diagram only when necessary.

Keep summaries, decisions to make, folded details, and unverified points in the conversation and work records. Leave them off the explanation page.

Put short explanations of participants and boxes inside the figure (e.g. a small subtitle below a box name). Leave out a separate “How to read this” section.

If there are several scenes, check that each answers a different question or covers a different condition. Keep a continuous flow readable without repeatedly pressing Next.

## Choose writing principles before writing

Pick what fits the page from the [writing principles](references/writing-principles.md). Find the rows whose “When” fits and read their “On this page” guidance and examples. Record the principles you chose in one line in the work records and leave them off the page.

On every page:

- **Choose the form that fits the content.** Use diagrams for flows and sequences, tables to compare several items, and bars to compare magnitudes. To highlight one item, give it one accent colour and keep the others neutral.
- **Avoid stacks of cards with repeated fields.** When paragraphs fill the same fields on each card, such as “Now”, “Proposal”, and “Risk”, use a diagram or table that shows what moves where, what something consists of, or what is larger.
- **Let the picture show the sequence or relation.** Leave out paragraphs that repeat what it already shows.
- **Keep only sections that answer the page’s question.**
- **Use short phrases that carry their full meaning.** Avoid strings of nouns joined by middle dots or arrows in place of sentences.
- **Use the same names in the figure and the conversation.** If the conversation says “Coordinator”, label the box “Coordinator”. Leave out line numbers that require the source and internal abbreviations that have no definition. Refer back to items by name where possible.
- **Explain any notation the page introduces close to where it appears.** Give each mark one meaning.
- **Give technical terms a short meaning on the page.**

## Draw the relationships

For diagram types, participants, arrows, and branches, read the relevant part of the [diagram guide](references/diagram-guide.md).

The diagram engine ships inside browser-explain; use it for the types it supports (sequence, flowchart, state transition, ERD, C4 context and container, data flow, and others). Call it through the [skill CLI](scripts/explain.mjs) with `node <hstack-root>/skills/browser-explain/scripts/explain.mjs <command>`. You do not need to set paths or environment variables. Use `describe <type>` for the inputs, constraints, and examples. It is their source. Write the input JSON, then run `draw <input.json>` to create a same-named SVG next to it. Follow [Embedding a diagram from the engine](references/page-skeleton.md#embedding-a-diagram-from-the-engine) to put it on the page.

Use `undecided` for an open point with a one-line reason, `description` for a short description of a box, and `change` for what is added, changed, or removed. If the engine cannot draw the type or express the meaning, draw that figure by hand. Follow the type’s formal notation when drawing by hand, such as UML sequence and state machines, flowchart symbols, crow’s foot ERD, or C4. Draw only the diagrams the question needs.

- Set participants, arrows, and conditions before styling. Distinguish verified behaviour, proposed changes, and unknowns. Label proposals.
- Keep undecided policies open in the flow. Mark only the point that is still undecided.
- Draw the branches, joins, and loops of a flowchart as connected lines. A line of text such as “Return to step 3” does not make that connection.
- Distinguish lines that link annotations from arrows that advance execution.
- Connect sequence arrows to the participants that actually exchange the message. If you omit an intermediary, make the abstraction clear.
- Show the conditions for failures, retries, and late responses that matter to the question. Leave out exceptions that the question does not need.
- Use arrows, line styles, and colours consistently in the figure. Give distinctions such as request versus response and confirmed versus proposed different marks.
- Keep conditions that change the meaning of the figure, including outcomes like “The saved payment remains after the failure message”, the difference between actual and proposed behaviour, and units.

## Make the page

The main agent makes the page itself because it has the conversation’s context. Do not delegate it.

Use `new page <work-item-folder> <name>` for an explanation page or `new board <work-item-folder> <name>` for a comparison board the user will choose from. Both create `<work-item-folder>/pages/<name>/page.html` in the project's [work item folder](../../records/task.md) under the [records root](../../records/project.md). The blank templates are [page-blank.html](assets/page-blank.html) and [board-blank.html](assets/board-blank.html). [page.html](assets/page.html) shows example parts. Use the elements and classes in the [page skeleton](references/page-skeleton.md). The [shared CSS](assets/explain.css) sets the look.

Keep large slogans, rows of badges, and symbol glossaries out of the path to the picture. Use emphasis to show relations and reading order. Avoid nested boxes. Keep text readable. Split scenes that mean different things, or enlarge details in a separate figure.

For each button or tab, decide what the user will press it to compare or check. Keep the main path visible. Leave out search, filters, playback, and theme settings by default. Keep the look of temporary explanation material out of the product’s design rules.

## Check the meaning and the page

- Follow the whole figure with the question in mind. Check participant names, who sends each request or response, and the path and end for each condition. Check that the text and figure agree (e.g. the text says “Retry up to three times” and the figure says “Stop after the third failure”).
- The skill CLI’s `build <page-folder>` runs the checks and writes a version (an HTML file named for its publication time) only if they pass. To check separately, run `check <page>`. At wide and phone widths (390 px), the check looks for template overrides, fixed section order, small text, contrast, phone overflow, empty figure slots, clipped box text, and breaks inside words. The engine checks overlaps and clipping inside its diagrams when it draws them.
- Do not take screenshots to review. The check catches screen problems it can count. The user judges the appearance by opening the page.

## Serve the page

1. Use the [hub](scripts/hub.mjs) to serve pages from the records root. [serve.sh](scripts/serve.sh) prints the work board address if the hub is already running and starts the hub if it is down. The main agent provides the page. The user does not have to open a local file or run the server.
2. Keep the server running during the discussion and follow the project’s established access and publishing settings. Check the HTTP response at the actual served page address yourself. A successful response alone does not show that the figure is visible.
3. Give one hub URL per page in the conversation, in the form `<hub-url>/#<project>/<work-item>/<page-name>`. Leave out the versioned file URL and let the user open the page.

## Continue the conversation with the picture

Point to the participants, steps, and conditions as you explain and decide. Start with the gaps and decisions that matter now. Avoid asking about all open points at once. When the user decides, apply any change to the confirmed spec only by the [confirmed spec procedure](../define/SKILL.md#change-a-confirmed-spec). Update the figure if it no longer matches the decision. Making a figure does not settle the design or approve implementation.
