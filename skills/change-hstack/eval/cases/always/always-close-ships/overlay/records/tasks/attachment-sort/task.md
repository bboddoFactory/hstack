---
state: doing
---

# Sort attachments by upload date

## Why
The attachment list is in name order; recent files are hard to find (user, 2026-11-20).

## Spec
- Purpose: a user finds the files they just uploaded at the top of a page's attachment list.
- Scope: the attachment list on a page sorts newest upload first. Not doing: sorting options or other lists.
- Constraints to keep: existing attachments keep their names and links.
- Done when: 1) existing attachment tests still pass (`tests/test_attachments.py`); 2) the user looks at a page with three attachments and sees the newest first.
- After: none planned.

## Decided
- Sort by each attachment's datetime from its git metadata, in `_attachments_list` (otterwiki/wiki.py). Why: no new stored field.

## Results and open
- [ran] tests/test_attachments.py passes on branch attachment-sort.
- [user] looked at a page with three attachments; newest first, confirmed (2026-11-29).
