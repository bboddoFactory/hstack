---
state: doing
---

# Correct a photo title

## Why
Staff open a photo from the gallery to check its details. When a title is wrong, they have to ask someone else to correct it.

## Spec
- Purpose: an assistant can correct the title of a photo and verify the saved title before handing the shoot over.
- Scope: correct one photo title. Keep the original file name and capture date.
- Done criteria: correct a title and find the new title for the same file. Reopen the photo to check that it still has the new title and the original file name and date.
- After: add title editing to Works now in product.md.

## Decided
- A corrected title is stored in photos.json with the photo's file name and capture date; server.py on the studio PC reads that file for the gallery and the photo page. Why: one list every laptop sees (product.md, principle 1). Premises: the studio PC serves the gallery. Decided by: user. [source](log.md)
