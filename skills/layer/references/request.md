# Implementer request template

Copy into `impl/layer-<n>/request.md` in the work item and fill the angle brackets. The Read lines are the usual ones: add or drop by docs/agent-calls.md's **The request links the records**.

```markdown
# Build layer <n>: <what the user sees when it is done, one line>

You build this layer. The main wrote this request and the tests; you write the code or material. You do not change the main's tests, the records, or anything outside the scope below; you do not commit, install what is not allowed, start clean-up outside this layer, or call other agents.

## Read first
- Product: <path to product.md>
- Work item: <path to task.md>: Spec, Decided (the decisions and their premises), open
- Design page with the decider table: <path>. It says which part decides what. Keep it that way.
- This layer's row: <path to layers.md>, row <n>
- Previous layer's report: <path, or "none">
- What a person meets: <path to interaction/README.md and the files that apply, or "none: this layer changes nothing a person meets">
- Project standards: <path to conventions.md and to team guidelines (AGENTS.md, CONTRIBUTING.md, ...), with the lines that apply, or "none">
- What a delegate keeps: <hstack-root>/docs/agent-calls.md, **What a delegate keeps**
- Principles: <path to the principle table>. The ones that look relevant: <names and what they mean here>. Add or drop as you see fit; say which you applied and what they changed.

## This layer
- Now the user sees: <...>
- After this layer the user sees: <..., including anything temporary>
- When it fails the user sees: <...>
- Decided at the start of this layer: <where task.md's Decided and the log hold this layer's decisions, by path and line; write here only what the records do not hold>

## How to build
- Build the simplest shape that does this. Add nothing this layer's Done when does not need: for each thing added, you can name the code or person that uses it now (not a column no screen reads, an option nobody passes, an interface with one implementation, an endpoint made "for later"). Something likely needed later is one line in the report. Tests, lint, type checks and a single boundary (an API client, a settings module) are not extra: they make this change cheaper.
- To split something (states, kinds, files, layers) or add an abstraction, write which reason holds: the user's task changes, splitting later is costly, or one shape would be silently wrong. Before threading a new value through several layers (screen, API, DB), see whether it can be read where it already is.
- Before adding, look for what already does it, what is no longer used, and what it can merge with. Before removing anything, find why it is there (references, git history, comments); if no reason is found, do not remove it: report it. When a try failed, clear its traces (temporary checks, debug output, workaround flags) before the next.
- When something breaks, fix it where it first went wrong, not where it showed. Add handling that blocks a symptom (an empty-value check, a retry, a swallowed error) only when that state can legitimately occur.

## Stop and report instead of deciding
- Something the decider table gives to another part would be decided by your code, something new would be shared by several parts, or the shape of something that cannot be changed together (stored data, a published format) would change.
- Behaviour the user sees that the scenarios below do not cover.
- Anything costly to reverse.
- A choice easier to build that leaves work to the user (uploading again, entering the same thing again, refreshing to see whether it finished).
- The layer turns out to hold two results that could be accepted apart.

Decide what the user cannot see in the simplest way and leave a line in the report.

## Tests (written by the main)
- Files: <paths>. Run: <command>.
- New behaviour: <tests, and their current result with a few lines of output>. Behaviour to keep: <tests, passing now>.
- Make them pass without changing them. You may add tests of your own for the inside. If a test looks wrong or impossible, do not change it: stop and report the promise, input, expected and actual output, and how to reproduce.

<For work without code, replace this section with: how done will be observed, written by the main.>

## Where to work
- Worktree: <path>, branch <name>. Files in scope: <paths>. Do not revert changes outside them.
- Your ports and test database: <values, or "none: nothing is started">.
- Do not touch: <ports, services, folders, secret files>. Stop what you start before you finish.
- When done, run: <type check, tests, build>.

## Report
Write to <path to impl/layer-<n>/<agent>.md>, appending as you work.
- The main's tests: passing, with the command and output; your own tests, if any, and where.
- Code map: the tree of the part this layer touches, one line per file on what it holds; new or changed marked.
- Per scenario: where it ran, the result, and the evidence the main can re-check (command, address, data location); what you could not check.
- Where the build differs from what was decided, and why.
- What you decided: the ones the user can see first, then the rest, one line each.
- Noticed but not touched: one line each.
- What you started, and that nothing is left running.
- Last line: done, done-with-concerns, blocked or needs-context, with one sentence when it is not done.
```
