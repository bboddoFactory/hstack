---
state: doing
---

# Add a photo to the studio gallery

## Why
Studio assistants currently need someone with server access to add photos from the studio laptop.

## Spec
- Purpose: an assistant can add one JPEG from the studio laptop to the spring gallery.
- Scope: add one photo to the existing gallery. Bulk transfers and removing photos are outside this work.
- Constraints to keep: existing photos stay in the gallery.
- Done criteria: choose a JPEG and upload it. Its file name appears in the gallery and still appears after reloading.
- After: update Works now in product.md.

## Decided
- An upload goes to the studio PC: the JPEG into photos/, and a row with its file name and the capture date read from the photo (empty when the photo has none) added to photos.json, which the gallery already reads. Why: one list every laptop sees (product.md, principle 1). Premises: the studio PC serves the gallery. Decided by: user. [source](log.md)
