# layers.md

Splits one work item into thin layers that each end in a state you can check, and keeps where each layer stands, so the plan stays visible when it changes. When it is read and written: always/5-records.md, **Keeping records**.

Path: `<records-root>/<project>/tasks/<work-name>/layers.md`. One per work item that is built by layers, even when the plan has one layer.

## Template

```markdown
# Layers: <work-name>

Check environment: <where the user checks each layer>. Ship: <how the work is delivered when it closes: the shipping line in conventions.md, or what the user set for this work>.

| # | Layer | Done when | State |
|---|---|---|---|
| 1 | <what this layer adds> | <what is seen or run to call it done> | not started |
```

## Rules

- One table with these four columns. One row per layer.
- State is `not started`, `doing`, or `done (<date>, <what the user checked>)`. A deferred check is written in the row.
- Files made for a layer go to `impl/layer-<n>/` in the work item (records/task.md): `request.md`, the implementer's report, the main's `summary.md`.
- A layer that leans on earlier ones names them after its name: "(on 1)".
- The layer skill sets what goes into each layer; this file only keeps the plan and the state.

`records/records.py lint` checks the title and the table header.
