# Save path review (Sol)

1. Auto push runs in a thread. gitstorage.py store() commits, then calls repo_manager.auto_push_if_enabled() (gitstorage.py:477-480). That starts a Thread for push_to_remote_async (repomgmt.py:392-396) and returns. wiki.py shows "saved." right after store() returns (wiki.py:925-936). If the push fails, push_to_remote_async emails the admins (repomgmt.py:310-318); the user who saved never sees it. Only when GIT_REMOTE_PUSH_ENABLED and GIT_REMOTE_PUSH_URL are set.
