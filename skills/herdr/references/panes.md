# Find the target by position

Use `herdr pane current --current` and `herdr pane list` to identify the caller and list the panes. Use the pane IDs returned by those commands.

- For “top left” or “bottom right”, use the actual coordinates from `herdr pane layout --pane <ID>`. The `x` coordinate increases to the right and `y` increases downward. Do not rely on a fixed pane count, clockwise numbering, or list order.
- For “to your left” or “below you”, use the pane of the agent in this conversation as the reference. Find its neighbour with a command such as `herdr pane neighbor --pane <ID> --direction left`. Use one of `left/right/up/down`.
- The user's `focused` pane may differ from the agent's own pane. If the caller lookup fails, compare the title, working path, and any recent output needed with this conversation. Ask if you cannot identify your pane and need it as the reference.
- For “the other pane”, “next to you”, or “that session”, use the target established in the earlier conversation. If several fit, give their positions and titles briefly and ask which one. Treat “session” as a pane when the user is pointing to the same split screen.
- For a separate HERDR session, find its running name with `herdr session list`. Use `herdr --session <name> ...` for both inspection and actions afterward. If the workspace or tab is different, check the layout there. Pane IDs can repeat across sessions.

Look up the layout again if the target session or tab changes or if the panes move.

For Desktop, match the pane to the intended tab and terminal on the same Core. Use the layout returned by the installed Desktop CLI. Only use pane subcommands from the pane CLI on a verified pane session. Inspect the smallest relevant output and leave focus alone.
