---
name: herdr
description: "Reads or operates other HERDR panes and sessions for the user: finds the target by its place on screen and acts through the HERDR CLI. A mention of HERDR in any spelling (voice input) counts as calling it. When to use it: always/work-frame.md."
---

# HERDR

## Read the installed instructions

Use the earlier conversation and the request to resolve spelling and speech-to-text variants of HERDR in Korean or English. Do not require a fixed alias. Ask only when there is a real ambiguity. Leave ordinary words and session requests unrelated to HERDR outside this procedure.

Check for `HERDR_ENV=1` and read and follow the installed official agent instructions from `herdr --skill`. Check the specific command's `--help` for current usage. Running `herdr` without arguments opens the interactive UI. Leave it out of an inspection.

## Find the target by position

Use `herdr pane current --current` and `herdr pane list` to identify the caller and list the panes. Use the pane IDs returned by those commands.

- For “top left” or “bottom right”, use the actual coordinates from `herdr pane layout --pane <ID>`. The `x` coordinate increases to the right and `y` increases downward. Do not rely on a fixed pane count, clockwise numbering, or list order.
- For “to your left” or “below you”, use the pane of the agent in this conversation as the reference. Find its neighbour with a command such as `herdr pane neighbor --pane <ID> --direction left`. Use one of `left/right/up/down`.
- The user's `focused` pane may differ from the agent's own pane. If the caller lookup fails, compare the title, working path, and any recent output needed with this conversation. Ask if you cannot identify your pane and need it as the reference.
- For “the other pane”, “next to you”, or “that session”, use the target established in the earlier conversation. If several fit, give their positions and titles briefly and ask which one. Treat “session” as a pane when the user is pointing to the same split screen.
- For a separate HERDR session, find its running name with `herdr session list`. Use `herdr --session <name> ...` for both inspection and actions afterward. If the workspace or tab is different, check the layout there. Pane IDs can repeat across sessions.

Look up the layout again if the target session or tab changes or if the panes move.

## Do what the user asked

“Take a look” or “check it” asks you to read and explain. Read with a command such as `herdr pane read <ID> --source recent-unwrapped --lines 80`, then read more if needed. Do not guess at conversation you could not read.

For a request to type, pass something along, or run something, such as “Send this over there”, check the target and its current state, then use the command in the official instructions. Passing the user's words to another pane is the user's instruction to that session, not a delegation; handing the main's own work to another agent is a delegation (docs/agent-calls.md). A read request gives no authority to message another agent or hand it work. Keep the user's focus where it is for a simple lookup.

For a settings question, check both the installed defaults and the actual settings. For a settings change, stay within the user's requested scope. Report separately what was saved or reapplied and whether you saw the result on screen.
