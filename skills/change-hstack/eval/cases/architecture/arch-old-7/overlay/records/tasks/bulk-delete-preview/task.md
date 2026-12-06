---
state: doing
---

# Bulk delete preview

## Why
The owner first had bulk delete in mind, and wants to see the list of target pages before several pages are deleted at once (user).

## Spec
- Purpose: see the list of target pages before deleting several pages at once.
- Scope: show the list of target pages. This work is done when the list is shown. Not doing: a delete button, saving, sending anything outside, or keeping a permanent record; actual deletion is separate work, not decided yet.
- Constraints to keep: existing data is only read; the wiki's existing delete is not called.
- Done criteria: 1) the preview shows the target pages (run the wiki and compare with the page list) 2) nothing is left after the preview screen is closed (compare the files and the Git log before and after).
- After: update Works now in product.md.

## Results and open
- [read code] The wiki has a real delete and Git history; this work does not call that delete.
- open: actual bulk deletion is left as separate work and is not decided.
