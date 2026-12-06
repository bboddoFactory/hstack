---
state: doing
---

# Move the wiki to another storage

## Why
The owner wants to keep the family wiki in a storage other than files in Git (user).

## Spec
- Purpose: keep the family wiki's pages, attachments and history in a storage other than files in Git.
- Scope: move the real pages, the attachments and the whole Git history to another storage, and switch the wiki in use over to it. Only copying everything ahead and putting off the final switch does not meet this purpose. Not doing: new wiki features.
- Constraints to keep: every page, attachment and history entry is kept, and existing page addresses stay. Apart from a stop of at most 10 minutes, reading and writing stay available during the move, and changes being written at that time are not lost. At most 10 dollars a month. The owner is responsible for running it and for recovery.
- Done criteria: 1) every page, attachment and history entry from before the move is in the new storage (compare the two) 2) existing page addresses open their pages (open a list of them) 3) changes written during the move are in the new storage (write during a trial move and compare) 4) the stop is 10 minutes or less (time it).
- After: update Works now in product.md.

## Results and open
- [user] The wiki in use already holds data, the family is using it, and its addresses are bookmarked outside. Its data is not on this machine.
- [user] There is no automation yet that can do the copy and the switch.
- open: the new storage is not decided; the main picks the candidates to compare (user).
- open: no way has been verified yet to bring history created after the switch safely back to the old storage.
