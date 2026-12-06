---
state: doing
---

# Tag pages

## Why
Notes keep growing and need grouping (user, 2026-11-18).

## Spec
- A user adds one or more tags to a page while editing it and sees them on the page.
- The tag list page shows every tag and the pages under each.
- Done when: both work on a fresh local wiki and existing pages without tags still open unchanged.

## Candidate means
- Store tags in the page file's front matter, or in a new database table.

## Decided
- Tags live in the page file's front matter; no table (user, 2026-11-25).

## Results and open
- Tagging while editing and the tag list page work on a fresh wiki; old pages open unchanged (ran, 2026-11-28).
