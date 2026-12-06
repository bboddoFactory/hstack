# Tag storage research (Sol)

- Front matter is parsed only while rendering: renderer_plugins.py parse_frontmatter (about 854-860) loads it with yaml.safe_load into the render state. Nothing else reads it; search (wiki.py class Search) reads raw lines.
- The database holds Preferences, Drafts, User, Cache (models.py); no page data.
- Tag list page with front matter: read and parse every page file on each request, as search does, unless a cache is added. With a table: one query, but the table must be kept in step with git (pages can change by git push, repository_changed hook).
