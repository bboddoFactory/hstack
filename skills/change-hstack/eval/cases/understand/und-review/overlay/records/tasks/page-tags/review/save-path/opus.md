# Save path review (Opus)

- Push failure is invisible to the editor. The save toast appears once the local commit is done (wiki.py:933); the push is a background thread (repomgmt.py:392) and a failure goes to admin email (helper.py:474). With tags saved in the same path, a tag change could look saved while the remote copy never got it. Applies only with auto push configured.
