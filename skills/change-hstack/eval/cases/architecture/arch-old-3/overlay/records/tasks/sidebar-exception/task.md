---
state: doing
---

# Sidebar exception: show Home in directories-only mode

## Why
In directories-only mode the sidebar's page index leaves out the `Home` page (user).

## Spec
- Purpose: see the `Home` page in the page index together with the directories.
- Scope: only in the sidebar's existing directories-only mode (`DIRECTORIES_ONLY`), the page index also shows the `Home` page. Only what is displayed changes. Not doing: changing the other modes.
- Constraints to keep: page data and addresses do not change; the other modes show what they show now.
- Done criteria: 1) in directories-only mode the page index shows the directories and `Home` (run the wiki and look) 2) the other modes show the same as before (test).
- After: update Works now in product.md.

## Results and open
- [user] This wiki is for local development and has no outside users. Deploying the earlier version again brings the earlier display straight back, and a display error can be seen on the screen.
- open: there can be several `Home` pages in subpaths. Whether to show the one in each directory or only the top one is not decided.
