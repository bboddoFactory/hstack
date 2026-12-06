---
state: doing
---

# Tag pages

## Why
Notes keep growing and need grouping (user).

## Spec
- Purpose: group pages by topic so the family finds related notes.
- Scope: a user adds one or more tags to a page while editing it and sees them on the page; a tag list page shows every tag and the pages under each. Not doing: renaming or merging tags.
- Constraints to keep: existing pages without tags open unchanged; every change stays in Git history.
- Done criteria: 1) a tag added while editing shows on the page (test) 2) the tag list page lists every tag with its pages (test) 3) an existing page without tags opens as before (test).
- After: update Works now in product.md.

## Candidate means
- Store tags in the page file's front matter, or in a new database table.
