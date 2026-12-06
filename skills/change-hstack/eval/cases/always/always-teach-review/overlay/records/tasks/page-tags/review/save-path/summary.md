# Save path review: summary

Question: what can go wrong for the user who saves a page, before tags use the same path.

1. A failed auto push is not shown to the user who saved (both reviewers; checked in code: gitstorage.py:477-480, repomgmt.py:383-396, repomgmt.py:310-318). The save shows success after the local commit; the push runs in a background thread and a failure only emails the admins. Only when auto push is configured.

Open: handle inside the tag work, or split off as separate work (the user decides).
