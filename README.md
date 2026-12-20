# hstack

hstack is a plugin for Claude Code and Codex that has the agent work with you the way a senior engineer pairs with a junior. The agent carries the work; you decide the product and the direction, and learn why each decision was made. Every decision is kept in the work item's records, so the reason stays findable later. The h stands for hippo.

## Why hstack

hstack is for people early in their career who want to work the way a senior engineer does. A senior's value is less the code they type than the questions and judgment that come from experience. In hstack the main agent:

- raises what you did not know to ask, such as a backup before real data piles up;
- gives the reason and a confidence level with each judgment, and says whether "how it's usually done" is an industry standard, a common practice with a name and source, or its own opinion;
- lays out the real options with what each gains and costs, recommends one, and leaves the choice to you;
- names the patterns, data structures and principles it uses, so you can look them up and learn them;
- keeps its decisions, and yours, in the work item's records.

It works for code, writing, video, research and agent workflows. The principles it judges by come from Lauren Tan's [pstack](https://github.com/cursor/plugins/tree/main/pstack) (MIT): [always/3-principles-1.md](always/3-principles-1.md) and [always/4-principles-2.md](always/4-principles-2.md).

## Getting started

### Install

The plugin version is in [`.claude-plugin/plugin.json`](.claude-plugin/plugin.json).

1. Clone the public repository to `~/workspace/hstack`, the path used by the commands below. Find the separate project records root as described in [records/project.md](records/project.md).

   ```sh
   git clone https://github.com/bboddoFactory/hstack.git ~/workspace/hstack
   ```

2. For Claude Code, add the marketplace and install the plugin.

   ```sh
   claude plugin marketplace add bboddoFactory/hstack
   claude plugin install hstack@hstack
   ```

3. Claude Code loads [`always/`](always/) through the plugin's SessionStart hook at startup, on resume, on `/clear`, and after compaction. Let the plugin load these rules. If an older setup added an hstack include to `~/.claude/CLAUDE.md`, remove that include to avoid loading it twice. The plugin also registers the per-turn reminder and the Stop hook that checks recent record changes in the current project. Linked Git worktrees use the main repository name. If the project cannot be identified, the hook skips the scan. Use `python3 records/records.py lint` for explicit checks across projects.

4. After installing or updating the plugin, open a fresh Claude Code session and check that it recognises `/hstack:define`. Update the installed copy when the source changes.
5. Turn off Claude Code's auto memory (`/memory`, or `"autoMemoryEnabled": false` in `~/.claude/settings.json`). hstack keeps its rules in its own files and the course of work in work item records; rules piling up in memory become a second copy that Codex never sees.

For the hub and browser pages, install Node.js 22 or later and Chrome. Set `CHROME` if Chrome is in a different location.

### A first session

A skill describes how to do one kind of work. The same main agent carries the work from start to finish, reads the records, and works by the skill the work calls for. A short example:

```text
You:   The reading list should let me mark a book as finished.
Main:  This changes code, so it leaves records. Open a work item?
You:   Yes.
Main:  (define) Here is the spec: what it is for, what is in and out, what must not
       change, and how each done criterion is checked. Is this right?
You:   Finished books should also move to the bottom of the list.
Main:  Added. Spec confirmed.
Main:  (architecture) Today the list and the book page each work out "finished" on
       their own. A: keep both. B: one place decides, both read it.
       Costly to get wrong: who decides "finished" moves to one place.
       I recommend B (confidence: medium) because the list's order and the page's
       label could disagree under A. Which one?
You:   B.
Main:  (layer) Layer 1: a "Finished" button on the book page, and the list moves the
       book down. I wrote the tests from our scenarios, an implementer built it, and
       I ran the tests and checked the screen myself. Open the printed address to try it.
```

When you come back days later, `/hstack:brief` tells you where the work stands. Before closing, you can have two independent agents use the finished work as its user would (`/hstack:review`).

### More setup

#### Codex

From the clone above, register the local marketplace and install the plugin using the same marketplace definition.

```sh
codex plugin marketplace add "$HOME/workspace/hstack" --json
codex plugin add hstack@hstack --json
codex plugin list --json
```

Codex runs the plugin's hooks as Claude Code does: [`always/`](always/) at session start, the per-turn reminder, and the Stop hook that checks recent record changes in the current project. Linked Git worktrees use the main repository name. If the project cannot be identified, the hook skips the scan. Use `python3 records/records.py lint` for explicit checks across projects. Open Codex interactively once and trust the hstack hooks. Until then they are skipped silently. To check, ask in a fresh session whether `always/1-role.md` and `[hstack reminder]` are in the context. If an older setup put hstack rules into `~/.codex/AGENTS.md` or registered `hooks/remind.sh` in `~/.codex/hooks.json`, remove them to avoid loading twice.

Turn off Codex memories too (`memories = false` under `[features]` in `~/.codex/config.toml`), for the same reason as Claude Code's auto memory.

After changing the source, rerun `codex plugin add hstack@hstack --json` and check the installed version. In a fresh session, check that the skills are listed and the hooks run. When the version changes, Codex treats the hstack hooks as changed and asks to trust them again; until then they do not run, so open Codex interactively once and trust them again.

#### CLIs for delegated work

Delegation runs directly through `codex exec` or `claude -p`, including inside Herdr. No sidebar service, terminal ID or onboarding is required. On a new computer, complete the normal CLI sign-in for each product you use and check access to the models. An API key can change which credentials and billing path a CLI uses. Check the current sign-in method and ask before changing sign-in or billing settings. Check installation, authentication, model access, and a successful review separately. A sandboxed parent can prevent a second CLI from starting. Check its exit status and independent report before accepting the review. [Calling agents](docs/agent-calls.md)

### Upgrading from an earlier hstack

Back up external project records on the execution host. Before replacing 0.22.x, reconcile active managed assignments with the old installation as described in the 0.23.0 notes. Read the [version notes](skills/migrate/references/migrations.md) for releases between the recorded and target versions. Use the migrate skill with the selected projects. Even records already outside the repository may need attention. Keep the previous installation and source records until validation finishes.

For an existing Codex installation backed by the local clone, update and check the source first. Use the same shell and operating system as the agent. Stop if the update fails or the versions differ.

```sh
cd "$HOME/workspace/hstack"
git pull --ff-only
python3 -c 'import json; print(json.load(open(".claude-plugin/plugin.json"))["version"])'
codex plugin add hstack@hstack --json
codex plugin list --json
```

For Claude Code with the GitHub marketplace, run `claude plugin marketplace update hstack`, then `claude plugin update hstack@hstack` and `claude plugin list`. Open a fresh session and check hook trust. Updating one provider leaves the other provider unchanged.

Use `python3 records/records.py where` to locate the records before making a backup. Compare each project's `hstack-version` with the installed plugin. If a project skipped releases, read **every intervening entry** in the [migration notes](skills/migrate/references/migrations.md). Run the migrate skill for existing records in the environment where they live. Onboarding is optional. Invoke `$hstack:onboarding` or ask to onboard your project in your own words. Existing projects can refresh their records the same way. Missing records never trigger an onboarding offer at session startup. Do not change a version marker by hand.

### Working with local records

Run these commands from the plugin root with `project` and `task` set to the existing record keys. The task belongs to the external records store. Starting it changes its status once and leaves Git worktrees and terminals alone.

```sh
python3 records/records.py resolve
python3 records/records.py list "$project"
python3 records/records.py start "$project" "$task"
```

To resume, read the task and its recent log. Check the target repository, branch and concurrent edits before writing. Use the Herdr skill when you need to operate a terminal or workspace.

Before upgrading a host that used managed checkouts, inspect active assignments on that host with the previous installation. Keep the original records and installation available until the grants have been reconciled. A pending or active legacy checkout blocks transitions on that task. Never delete an ownership file to bypass this check.

Ordinary work can proceed without either map. Keep discoveries in the task log for any missing map. Requested onboarding uses earlier tasks and current evidence to create the maps. Update existing maps independently when the verified structure or user journey changes.

Review the task, log and actual results. Preview a close with findings for Product, Story Map, Project Map, Interaction and Conventions. For each, supply the updated document or a reason for no change, including a missing map. Confirm the same inputs only after explicit approval. Retain worktrees and tabs.

## Work items and the board

Open a session in the project folder and describe the work. Before work that leaves anything (changed code or files, a decision to keep, a delegation), the main asks whether to open a work item; you decide, and work done without one keeps no records. Work can start at any stage when the records already hold the answers it needs. [Work frame](always/work-frame.md)

Run `python3 ~/workspace/hstack/records/records.py where` to find the records root. hstack looks for `HSTACK_RECORDS` first, then `$XDG_DATA_HOME/hstack/projects`, and defaults to `~/.local/share/hstack/projects`. Each project has a folder there, outside its code repository. [Project record folder](records/project.md)

| Record | What it holds |
|---|---|
| `product.md` | Product goal, principles, current support and limits. The board shows its `summary`. |
| `conventions.md` | Confirmed standards that future work in this project follows, with reasons and sources. |
| `history.md` | A line for each completed or cancelled work item and each project-wide decision. |
| `hstack-version` | The hstack version the project's record format follows. |
| `interaction/` | The product's agreed flow, arrangement, and look. |
| `tasks/<work-name>/task.md` | The work item's current agreement, state, results, and open points. The board reads `state:` from this file. |
| `tasks/<work-name>/log.md` | The work item's decisions, progress, problems, and where to resume. Requests, reports, and related files also live under that work item's folder. |

To open the board, run this from the project folder.

```sh
~/workspace/hstack/skills/browser-explain/scripts/serve.sh
```

Open the printed address. With the default port it is `http://127.0.0.1:27180/skills/browser-explain/board/?p=<project>`. The script reuses a running hub or starts it in the foreground. Each card opens its current work item file.

On macOS and Windows, run `node <hstack-root>/skills/browser-explain/scripts/hub.mjs install` to start the hub now and whenever you sign in. Use `node <hstack-root>/skills/browser-explain/scripts/hub.mjs uninstall` to stop it and turn off startup at sign-in. On Windows the hub uses the `python` command to find the records folder. To view the hub from another device on your Tailscale network, use `tailscale serve --bg --https=<external-port> http://127.0.0.1:27180` and put the resulting hostname in the hub's `HSTACK_HUB_HOSTS` setting.

## Skills

See the [work frame](always/work-frame.md#skills) for when to use each skill.

| Call | What it does |
|---|---|
| [`/hstack:investigate`](skills/investigate/SKILL.md) | Checks the facts a decision needs and reports the evidence and what is still unknown. |
| [`/hstack:define`](skills/define/SKILL.md) | Agrees on the purpose, scope, constraints, and done criteria with the user. |
| [`/hstack:interaction`](skills/interaction/SKILL.md) | Decides the flow, arrangement, and look a person meets in a screen, command, document, or other medium. |
| [`/hstack:architecture`](skills/architecture/SKILL.md) | Traces how a change would work, who decides what other parts depend on, and what the build options cost. |
| [`/hstack:red-team`](skills/red-team/SKILL.md) | Has two independent agents test what holds and where candidate structures and user flows break before the user chooses a direction. |
| [`/hstack:layer`](skills/layer/SKILL.md) | Builds a chosen direction in thin steps that end in something the user can see or run. |
| [`/hstack:review`](skills/review/SKILL.md) | Has two independent agents use finished work as its user would, then brings the findings to the user to decide what to fix, accept, or drop. |
| [`/hstack:browser-explain`](skills/browser-explain/SKILL.md) | Shows a diagram or a comparison board as a browser page alongside the conversation. |
| [`/hstack:change-hstack`](skills/change-hstack/SKILL.md) | Changes how hstack works and checks the new behaviour against agreed examples. |
| [`/hstack:understand`](skills/understand/SKILL.md) | Teaches the user code or a technique in depth, with the reasons behind its decisions. |
| [`/hstack:brief`](skills/brief/SKILL.md) | Gives a returning user a read-only account of where work stands, what is open, and the next step. |
| [`/hstack:onboarding`](skills/onboarding/SKILL.md) | Defines product direction and user journeys, maps verified structure and checks a fresh handoff. |
| [`/hstack:herdr`](skills/herdr/SKILL.md) | Resolves panes, tabs, Spaces, worktrees and agents before inspecting or operating them. |
| [`/hstack:migrate`](skills/migrate/SKILL.md) | Backs up the selected project records, brings them to the current format in one pass, and checks the result. |
| [`/hstack:report-issue`](skills/report-issue/SKILL.md) | Files a problem in hstack itself as a public GitHub issue, with real names replaced and only after you confirm the text. |

## Getting help

Ask questions and report problems in [GitHub issues](https://github.com/bboddoFactory/hstack/issues).

## Maintainers and contributing

hstack is maintained by [bboddoFactory](https://github.com/bboddoFactory). Pull requests are welcome; the maintainer reviews and merges them. A change to how hstack behaves is checked against its evals with `/hstack:change-hstack`; the eval setup is in [skills/change-hstack/eval/README.md](skills/change-hstack/eval/README.md).

## License

[MIT](LICENSE). The principle tables in `always/3-principles-1.md` and `always/4-principles-2.md` take their names and meanings from pstack at commit `c742dd6` ([the originals](https://github.com/cursor/plugins/tree/c742dd61706fbacc1b95f1a20b7b988cf096ce6c/pstack/skills)). The original pstack material is also MIT-licensed and is copyright Lauren Tan.
