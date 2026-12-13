---
name: herdr
description: "Inspects or operates Herdr panes, tabs, spaces, worktrees and agents, including relative requests such as “check the pane on my left”: finds the target by its place on screen and acts through the HERDR CLI. A mention of HERDR in any spelling (voice input) counts as calling it. When to use it: always/work-frame.md."
---

# HERDR

## Read the installed instructions

Use the earlier conversation and the request to resolve spelling and speech-to-text variants of HERDR in Korean or English. Do not require a fixed alias. Ask only when there is a real ambiguity. Leave ordinary words and session requests unrelated to HERDR outside this procedure.

Identify the running client and target before acting. For a Desktop terminal, verify `HC_TERMINAL_ID` against the intended Core with `hc server status` and `hc get`. Read `hc --skill` for terminals and `herdr-app --skill` for Desktop operations. A terminal address is local to one Core. For the pane CLI, check `HERDR_ENV=1`, read `herdr --skill` and verify the current pane. Both variables can be inherited. If the live identities disagree, stop and resolve the target. A missing client never authorizes starting a replacement.

Check the installed command's `--help` for current usage. Running `herdr` without arguments opens the interactive UI. Read only the relevant guidance.

| Request | Guidance |
|---|---|
| Inspect a split or find a neighbour | [Panes](references/panes.md) |
| Locate or switch tabs | [Tabs](references/tabs.md) |
| Locate a Space or a session | [Spaces](references/spaces.md) |
| Locate a checkout or start managed work | [Worktrees](references/worktrees.md) |
| Inspect an agent, relay or delegate | [Agents](references/agents.md) |

## Do what the user asked

“Take a look” or “check it” asks you to read and explain. On the pane CLI read with a command such as `herdr pane read <ID> --source recent-unwrapped --lines 80`, then read more if needed. Do not guess at conversation you could not read.

For a request to type, pass something along, or run something, such as “Send this over there”, check the target and its current state, then use the command in the official instructions. Passing the user's words to another pane is the user's instruction to that session, not a delegation; handing the main's own work to another agent is a delegation (docs/agent-calls.md). A read request gives no authority to message another agent or hand it work. Keep the user's focus where it is for a simple lookup.

For a settings question, check both the installed defaults and the actual settings. For a settings change, stay within the user's requested scope. Report separately what was saved or reapplied and whether you saw the result on screen.
