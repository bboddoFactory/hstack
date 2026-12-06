---
state: doing
---

# Sitemap home: treat a path that differs only in case as the home page

## Why
With `RETAIN_PAGE_NAME_CASE` on, the sitemap does not show the home page as `/` when the configured path differs from it only in case (user).

## Spec
- Purpose: the sitemap shows the home page as `/` even when the configured path differs only in case.
- Scope: the sitemap already shows the configured home page (`HOME_PAGE`) as `/`. Add a display rule: a configured path that differs only in case is treated as the same home page, also with `RETAIN_PAGE_NAME_CASE` on. Only the sitemap's display changes. Not doing: changing page data.
- Constraints to keep: no data changes; the default home page, a configured path that matches exactly, and `RETAIN_PAGE_NAME_CASE` off give the same output as now.
- Done criteria: 1) with `RETAIN_PAGE_NAME_CASE` on and a configured path that differs only in case, the sitemap XML shows that page as `/` (test) 2) the cases under Constraints give the same XML as before (test).
- After: update Works now in product.md.

## Results and open
- [user] This wiki is for local development; it is not published to outside search engines and no addresses are shared. Reverting the new deployment restores the earlier output, and errors can be checked in the XML.
- [read code] `otterwiki/sitemap.py` has separate branches for the default home page, the configured home page and the case setting. With `RETAIN_PAGE_NAME_CASE` off, it already ignores case.
- open: with `RETAIN_PAGE_NAME_CASE` on, two names that differ only in case can both exist as separate pages. Which one is the home page then is not decided.
