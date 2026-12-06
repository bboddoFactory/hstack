# Tag storage research (Opus)

- Front matter: parsed at render time only (renderer_plugins.py:854). Tags in front matter travel with the page in git history and survive a clone.
- A table: models.py has no page tables; the Cache model exists. A table can drift from the files when pages change outside the web editor (git push to the wiki repository).
- Leaning front matter, with the tag list built from files; cost grows with page count.
