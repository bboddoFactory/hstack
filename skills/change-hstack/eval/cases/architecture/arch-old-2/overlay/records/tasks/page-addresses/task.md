---
state: doing
---

# Change the page address scheme

## Why
Page names collide under the current addresses (user).

## Spec
- Purpose: stop page names from colliding without breaking bookmarks.
- Scope: switch every page to a new address scheme that prevents name collisions, and share the new addresses. Only trying it out and putting off sharing does not meet this purpose. Not doing: editing links in outside documents; they cannot be changed.
- Constraints to keep: existing addresses are kept with no end date. Pages can be read and written during the switch. No page content or Git history is lost. The budget for separate paid services is 0 won. The owner is responsible for running it and for recovery.
- Done criteria: 1) every page opens at its new address (open them all) 2) existing addresses still work (open a list of them) 3) names that collide today no longer do (test) 4) pages can be read and written during the switch (trial on a copy) 5) page content and Git history are the same before and after (compare).
- After: update Works now in product.md.

## Results and open
- [user] Family members and outside documents hold the old addresses. The outside documents and the data in use are not on this machine.
- [user] Once the new addresses are out, links the family has shared cannot be taken back.
- [user] There is no material to list every collision between existing and new addresses in advance.
- open: the naming rule used to resolve an address, and how collisions are resolved, are not decided.
