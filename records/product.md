# product.md

Keeps every work item aligned with the product's goal and principles. When it is read and written: always/5-records.md, **Keeping records**.

Path: `<records-root>/<project>/product.md`. One per project, in the hstack record folder, not in the code repository. Created with the project.

## Template

```markdown
---
summary: "One sentence: the goal"
---

# <Product name>

## Purpose
### Problem
<What goes wrong today, for whom and why it matters>
### Goal
<The lasting change this product should bring>

## Users
### Personas
<People, motivations and constraints>
### Scenes
<When, where and how they encounter the problem. Distinguish observed from expected.>

## Value
### Core Value
<The benefit that makes this worth choosing>
### Success Criteria
<Observable outcomes that would show the product delivers that benefit>

## Principles
### Product Principles
<Trade-offs that guide repeated decisions>
### Non-goals
<Boundaries that should survive a release>
```

## Rules

- Keep the four sections and eight subsections in this order. Retain a one-sentence summary for the hub. Limit the record to 6,000 characters.
- Ask about gaps in goals and intent. Repository evidence alone cannot settle them.
- Keep release scope, current support and milestones out of Product. The Story Map describes journeys and delivered outcomes. A task holds its own spec and progress.
- Resolve open questions in conversation or propose a task for a decision that needs follow-up. Record confirmed decisions in History and durable working standards in Conventions.
