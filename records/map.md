# Project Map

Start at `map/overview.md` under the external project folder. Keep it useful to someone who has never read the conversation. It describes the verified baseline. A specification records expectations and a task records unfinished work.

## Overview page

Use the following four level-two headings, with content under each.

```markdown
# Project name

## Overview
What exists, who uses it and where the system begins and ends.

## Structure and Relationships
What the parts do, who owns them and how work or data moves between them.

## Navigation
Where to check a claim, with links to relevant pages or primary material.

## Coverage
What was checked, what was sampled and what remains unknown.
```

A project with no implementation can point to its planning material and describe the limits of present knowledge. A non-code project might trace how a draft becomes an approved publication. Do not invent components to fill the page.

## Detail pages

Add a focused Markdown page when a reader needs more than the overview. Give its scope, sources for facts, links to related areas and any uncertainty. Choose headings that fit the subject. Every page must be reachable by following links from the overview. For example, `[Delivery](delivery.md)` may itself link to `[Packaging](packaging.md)`. A cycle without an incoming route from the overview leaves those pages unreachable.

Lint checks the structure and navigation. To check usefulness, ask a fresh reader to find an entry point, cite the evidence behind a claim and name a limit. Keep source revisions and observed environments distinct. A merged feature may still be unavailable to users.
