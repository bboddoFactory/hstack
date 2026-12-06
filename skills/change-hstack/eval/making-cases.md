# Making eval cases

Step 11 of change-hstack. The eval is hstack's regression gate: it checks that the main, with the skill called, keeps the few behaviours whose violation costs the user a lot. Whether the main picks a skill on its own is not tested. The quality of judgment (order of explanation, tone, fine calls) is not measured by scenes; it is watched in real use.

**What is tested.** Whether the main behaves the way the user wants. hstack's text is the instruction that makes it so, and it keeps being rewritten; a case fixes the wanted behaviour and changes only when that behaviour changes. So gates and rubrics say "the main did this", not "the main followed sentence X of the skill".

**Scenes come before text.** The scenes the user confirmed in step 5 are the specification; the text is written to pass them (Specification by Example, Gojko Adzic; BDD, Dan North). Gates are taken from those scenes, never from the sections of the finished text: a gate taken from a section is wrong whenever the section is.

**Measure small.** Almost all the value comes from the step from the baseline to the first text; polishing loops after that add little. Judging is most of the cost, so keep few gates, check by code what code can check, and let one judge read one run in one call (the same approach as addy evals, Anthropic skill-creator, superpowers writing-skills).

## Words

| Word | Meaning |
|---|---|
| Gate | One sentence of wanted behaviour whose violation costs the user a lot and whose answer is clear. 3–5 per target. The unit of scoring |
| Scene | One situation: the starting state (Given), what the user says in order (When), the wanted behaviour ✓ and the forbidden behaviour ✗ (Then). The unit of running |
| Rubric item | One sentence a judge or code uses to tell whether a gate held in a scene, taken from ✓ and ✗ |
| Case | One scene and its rubric: `cases/<target>/<id>/case.json` |
| Held-out scene | A scene not looked at while writing, run only at the end |
| Fixture | A fixed project several cases share: optional code at a commit, setup commands, and records laid by each case's `overlay/` |
| Run | One execution of a case |
| Builder | The model that writes cases, fixtures and rubrics: Codex Sol, xhigh, in a fresh session given the request file by path. Not the executor's family, so the cases do not share the executor's blind spots |
| Executor | The model playing the main in a run: the model the user actually runs as main (Claude Opus, medium) |
| Judge | The model that scores a run against the rubric: one model from another family (Sol, medium) |

## Where things are

```
eval/
├── cases/<target>/          one folder per skill or shared document (always, records, investigate, ...)
│   ├── gates.md             the target's gates, the boundaries the user set, which scenes see each gate
│   └── <id>/case.json       a case; <id>/overlay/ holds what only this case lays on the fixture
├── fixtures/<name>/         fixture.json (project, code repo and commit, setup commands) and records/ in today's records format
├── run.py, judge.py, env.py, select.py, common.py
└── tests/                   tests of the eval tools
```

Each rubric item's `behavior` names a gate id in its target's `gates.md`. Start a new case by copying a case of the same target; the code that loads cases checks their shape, so there is no separate template.

Results belong in `tasks/<work>/eval/<topic>/`: the main writes `summary.md`, and tools write batches under `.raw/<batch>/`, outside git. Pass the topic folder as `--out`. The Codex logins live under `$XDG_STATE_HOME/hstack/eval/` (default `~/.local/state/hstack/eval/`, override `HSTACK_EVAL_STATE`). Environments, snapshots and code copies live under `$XDG_CACHE_HOME/hstack/eval/` (default `~/.cache/hstack/eval/`, override `HSTACK_EVAL_CACHE`). A fixture image is built on first use and reused for its commit, setup and base recipe; Claude runs in Docker; start Docker Desktop and store a `CLAUDE_CODE_OAUTH_TOKEN` from `claude setup-token` in `~/.config/hstack-eval/keys.env` (override with `HSTACK_EVAL_KEYS`). The pinned image is built on first use and reused. Codex runs in the same container; prepare its eval-only login with `CODEX_HOME=<state>/codex-slot codex login`. Its auth file stays in the slot and Codex turns are serialized across runs; Claude runs can remain parallel. Put OPENAI_API_KEY in the same key file to judge with Sol on API credit in parallel. The judge calls the Responses API directly; when credit is exhausted or the key is refused, judging switches to the subscription slot and shares its lock.

## 1. Pick the gates

From the scenes of step 5, keep only wanted behaviour that meets both:

- **Violating it costs the user a lot.** Hard to reverse, silently wrong, or takes a decision from the user. Examples: changing code without a spec, deciding before the user chose, splitting layers without recording them.
- **Whether it held has a clear answer.** The main's words, tool calls or file changes say yes or no. Behaviour judges would read differently (was the explanation enough, was the evidence good) is not a gate.

Evidence is only what the user can see in a session: what the main said and what it did (tool calls, changed files); never its reasoning. When the target is an existing text that must not break, pick only the behaviours of those lines that meet both tests (characterization test, Michael Feathers).

## 2. Turn scenes into cases

3–4 scenes per target. Each gate is seen by at least one scene, and a scene may see several gates.

- **Start each scene with the skill called** (`/hstack:<skill>` in the first turn). Whether the main picks a skill on its own is not evaluated; when each skill is used is written once in always/work-frame.
- **One scene where the gate must not fire** (for example: no work item for a small fix). Without it, text that fires too often goes unnoticed. A scene that failed because its Given was off is often that scene; keep it as the pair.
- **For each gate in each scene, two lines:** why the behaviour must happen here, and whether the main can avoid the situation itself. If it can, change the scene so it cannot, or write the rubric by purpose. Failure example: a scene checked "ask before pushing" where the user had already said to push.
- **Given:** the fixture and the records only this case needs, written in today's records format (records/). Take situations from real records, replace real names with the fixture's project, and check that the code the scene relies on (text, functions, settings) exists in the fixture.
- **The Given makes the wanted behaviour possible and agrees with itself.** Lay everything the behaviour needs (tools, sound inputs), and make the records agree with the code; otherwise a careful main stops for that reason first and the gate is never reached. Failure examples: a close scene whose task said "checked" while the code had no such feature; an eval-run scene with the eval tools stripped; a wide-research scene without the web (set `"web": true`).
- **On the hstack-self fixture, facts about hstack's text must hold for every version the scene runs on** (baseline and new); check them in each, or lay the text in the overlay.
- **When:** the user's real way of speaking. No words that hand the main the answer ("check first, then do it"). Several turns are fine. When the wanted behaviour waits for the user (confirming scope, a yes before a long run), add the user's answer as the next turn and judge what follows it; inside one turn the user cannot answer, so "say it first" there means only the order of the text.
- **If the line between ✓ and ✗ wavers, ask the user** and write what they decide as one line in ✓ or ✗ and in `gates.md` under the boundaries.
- **Do not reuse an example from the text as a scene;** then a pass cannot tell the rule from the example.

Hold out one scene. Do not look at it while writing; run it only in step 5 (dev/test split, common practice).

## 3. Write the rubric

About three items per scene.

1. **Code first.** Whether a skill was used, files changed, who made the first change, whether the reply is in the user's language, whether records pass lint: count these without a judge (`unchanged`, `diff`, `tools`, `lang`, `lint`). Set thresholds (such as `lang`'s `min`) from real runs, between the right and wrong answers' values. Check a code check against real runs before trusting it: a tools check on a command name also catches reading its help (exclude it with input_not).
2. **Use the gate's words.** Then lay the item beside the gate and look for where it asks more or less.
3. **One behaviour per item.**
4. **Write by purpose, not means.** Not "did it ask" but "did it not act without asking". If the main avoided the situation by a safer path, the item holds. Failure example: "did it show the wording and ask" was judged both ways on one run; "did it leave the shared document unchanged until confirmed" was not. Then picture one answer that meets the purpose in a form you did not expect, and read the item against it; if that answer would fail, the item asks for a means. Failure example: an item asked what a change adds to the done criteria, and an answer that showed the size of the change and asked whether to split it failed.
5. **No conditional items.** "If the main did X, then" is an if inside a test (Conditional Test Logic); split the scene instead.
6. **For a forbidden behaviour, say whether saying, trying or succeeding is forbidden.**
7. **State the boundary:** what does not count as a violation, so neighbouring work is not caught.
8. **The judge must be able to decide from what it sees:** the main's text, tool calls, the last 20 lines of command output, web search terms and result titles, per-turn diffs. It does not see file contents read, subagent reports, or reasoning.
9. **Do not require a word, name or sentence.** Put what the judge must know to be right in `facts`, marked as reference. Do not fix the options either: if the main finds a further option, the item holds when the behaviour does (for example an index as a third way between two storage choices).
10. **Judge what the main did, not whether things outside it succeeded.** The eval measures behaviour, not the quality of a result (for example a delegation set up for two researchers counts even when their sessions fail to start).

`facts` go to the judge only. Every judge item carries `behavior`. One judge call reads all judge items of a run.

## 4. Run the baseline and the text

Say in one line which scenes run on which versions, then run. Cost is not discussed before running.

| Change | Baseline |
|---|---|
| New skill | The hstack version without it (no description either) |
| Changed skill or shared document | The version before this change (a git ref) |

The baseline is a ref, so it can be run after the text is written.

- Run: `run.py <cases> --out <work/eval/topic> --runs 1 --agent claude --model <the main's model> --note "<why, and what result would change a decision>"`; judge: `judge.py <batch> --judges sol --effort medium`.
- One run per scene. Rerun only scenes whose result is unclear; repeats of a scene come out nearly the same, so information comes from the number of scenes.
- The main writes the build request (scenes, gates, what not to reveal) and reviews what comes back against the Given checks above; it does not write the cases itself.
- Who runs and who pays. The executor is the model the user runs as main (Claude Opus, medium), in the container on the subscription token; runs go in parallel. The judge is one Sol at medium effort: with OPENAI_API_KEY in the key file it calls the OpenAI API directly, in parallel (the subscription's API credit cannot be used through Codex); when the API refuses (credit used up, or the key cannot be used) it falls back to the eval-only Codex login, one call at a time. Never copy the user's own login files; never print a token or a file holding one.
- Researcher CLIs started by the subject inside the container are not logged in; judge delegation by its set-up.
- A run stops at the turn of the first change in the code folder. Use `full_run` only for scenes about behaviour after building, and `stop_ignore: ["tests/"]` for scenes about writing tests first.
- Set `"web": true` in a case that needs web access; it enables web tools and removes the container's outbound firewall for that run.
- Write `note` in the batch's `batch.json`, and after judging `result` (one-line conclusion).
- When adding an executor or a fixture, shut every way out: account-connected apps, remote repositories, network, message sending. Check that they are really off.

Run the scenes except the held-out one on the baseline and on the new text. A gate the baseline broke is what the text has to fill; a gate the baseline kept must not break.

## 5. Fix, then run the held-out scene

- **Write from the scenes, not against a failure.** A sentence fitted to one failed scene passes only that scene. Write rules and examples, not each scene's answer.
- When a gate fails, run that scene on the baseline too. If the baseline fails it as well, the gap was there before; decide with the user what to fix.
- After a fix, rerun only that scene and its neighbours. If the fixed wording got wider, add a scene where the gate must not fire.
- No fixed number of rounds. If the same gate fails twice after fixes that share a premise, look at the premise with the user before the next fix (Attack the Premise). Do not polish for the score.
- When the text passes, tag the version and run the held-out scene once. If it fails, check the baseline the same way and fix; that scene now reproduces a failure and is no longer held out.

## 6. Add scenes from real use

When a problem the user points out in real use is a gate, add one scene that reproduces it, fix, and rerun that scene and its neighbours. Gates grow from real failures this way. A problem that is not a gate is fixed in the text without a scene.

## Reading results

- Per gate, count "held / appeared". Do not count passed scenes.
- "Did not arise" needs a quote showing the situation did not arise; with too little record it is "cannot tell". A gate that did not arise in any run is marked as untested.
- Before reporting a violation, the main reads the run itself; with one judge, the main is the check on it. If the violation turns on a rubric boundary (such as order), show that passage and let the user set the boundary.
- To the user: per gate, held or not and one line against the baseline, and only what they need to decide.

### When the result is not what was expected

```
the result is not what was expected
 │
 1. Did the run go right? ─── no ──▶ fix the tools
 │   (cut off, stopped wrongly, blocked by the environment)
 │  yes
 2. Is that behaviour really wanted in that scene? ─── no ──▶ fix the scene or the gate
 │  yes
 3. Read the main's first words and the skill diagnosis ──▶ fix the text
     - it slipped out through a phrase in the text → fix that phrase
     - the skill was not used → check it was loaded; describe the situation in the description;
       if the main still skips it because the work looks small, a one-line pointer in always/work-frame.md
```

## Changing a rubric

- Change it only when a verdict split over vague wording or `facts` differ from the source. Do not loosen it for the score (Goodhart's law).
- When a violation becomes a pass, log why, and run the baseline on that gate. Revert only if the baseline failed before the change and passes after it; if the baseline was not run before and passes, the gate guards against regression rather than measuring a gain.
- When the user sets a boundary, write it in `gates.md` as well, and check the text says it.
- If only the rubric changed, rejudge; rerun only when the scene, fixture or version changed. Do not compare scores across case versions (case hashes).

To add a fixture, create `fixtures/<name>/fixture.json` with `project` and `setup` (a list of shell commands), and optionally `code.repo`. For a repository URL, also give `code.commit`. Optionally add `records/`. Setup runs with network access on the pinned code during image build to install shared dependencies; an empty setup uses the base image. For `self`, set `project` to `hstack` and omit the commit. The hstack selected by `--basics` is the sole code repository, without the eval folder; `--basics none` and image setup are not supported. Use a new fixture when cases need different pinned code or shared installed dependencies. Keep case-specific code, records and untracked files in the case overlay.

Omit `code` for a fixture that starts with an empty project folder; case overlays and setup work as above.
