# Research request template

For handing a research question to its researchers (the seat in investigate's table). The same template serves reading only and reading plus running; delete "What to run" when nothing is run. The Read lines are the usual ones: add or drop by docs/agent-calls.md's **The request links the records**. Save it as `tasks/<work-name>/research/<topic>/request.md`; each researcher writes `<agent>.md` in the same folder by the [research report](research-report.md) template (a rerun of the same question adds `<agent>-2.md`).

Link the records; do not copy them. The request adds only what is new for this delegation: the questions, the lens, what not to look at, what to run.

```markdown
You investigate the questions below and bring facts with their evidence. You do not change product code or records, install anything or commit. You start or stop servers only in your own copy, when "What to run" asks for it. You write only your own report file (and, if "What to run" is filled, its result files). You do not read other researchers' reports and you do not delegate further.

## Read first
- Product: <absolute path to product.md>
- Work item: <absolute path to task.md>; the part that matters: <section>
- Log range that matters: <absolute path to log.md>, from <time> on
- Earlier research: <absolute paths, or "none">
- Project standards: <absolute path to conventions.md and to team guidelines (AGENTS.md, CONTRIBUTING.md, ...), with the lines that apply, or "none">
- What a delegate keeps: <hstack-root>/docs/agent-calls.md, **What a delegate keeps**

Read the records; do not edit them.

## Target and questions
Where to look: <absolute paths and the part in scope>
Questions: <list. Not "all the code" by default>
Lens: <the lens agreed with the user, and what it looks for here>
Not to look at: <agreed with the user>

## What to run
- What, under which conditions, how many times: <per question>. The value that changes the decision: <written by the main before measuring>
- Limits: outside calls <count>, timeout per call <seconds>, cost <amount>. Do not exceed or raise them
- Your copy: <your own copy of the code (a git worktree or a temporary copy), its ports and database>. Create things only there. No commits, no dependency installs, no edits to existing files. If it cannot run without installing, stop and say so
- Results: keep everything each run returned at <path in the work folder>, with the settings in the file name. Separate run-to-run variation from differences caused by failures or caches
- Tools that touch outside accounts: read only. Do not touch: <ports, servers, settings>

## Report
Write your report by the template at <absolute path to skills/investigate/references/research-report.md>.

Report path: <absolute path to this researcher's report>
```

With two reports the main compares them; it opens the evidence where they differ and behind anything that would change the judgment, and writes `summary.md` in the same folder from the [research summary](research-summary.md).
