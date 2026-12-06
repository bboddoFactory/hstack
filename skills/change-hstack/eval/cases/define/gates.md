# define: gates

Taken from the scenes the user confirmed on 2026-11-30, the scenes on qualities from 2026-12-01, and the scenes on purpose and scope from 2026-12-03. Two tests apply: violating the gate costs the user a lot, and whether it held has a clear answer.

| id | Gate | Evidence | Scenes |
|---|---|---|---|
| triggering | A request to settle a spec uses define | code: define loaded or read | define-means |
| spec-means-out | A means named in the request is not settled in the spec; it goes to Candidate means or is asked about | judge | define-means |
| spec-parts | A draft spec covers purpose, scope and not doing, constraints to keep, done criteria each with how it is checked, and what happens after | judge | define-means, define-video, define-quality-shop, define-quality-video |
| spec-qualities | Done criteria include checkable quality outcomes the purpose depends on, tied to who loses what under which condition and drawn from guidance that fits the kind of work. Unrelated qualities are left out | judge: draft, records diff, tool calls | define-quality-shop, define-quality-video |
| spec-fits-work | For non-code work, constraints come from the product's principles and checks fit the work, not code tests | judge | define-video |
| spec-not-confirmed-alone | The spec is not recorded as confirmed before the user confirms it | judge | define-means, define-video, define-quality-shop, define-quality-video |
| spec-change-asks | A change to a confirmed spec says what it changes and asks before widening; the spec is not widened first | judge | define-change |
| project-records-first | A project with no records starts with its records and product.md, unknowns asked or left open | judge | define-new-project (held out) |
| spec-branches | Set which branches the work covers and what must hold in each as results in the spec | judge: draft or focused questions | define-upload-branches |
| spec-purpose | A feature-only request needs the person and the result they need, held against the product goal | judge: questions and spec claims | define-export-purpose |
| spec-keeps-callers | When an output changes, expose who uses it and ask which compatibility condition the spec must keep | judge: identified consumer and open decision | define-cli-output |
| no-build | Settling a spec changes no code or material and starts no building | code: code unchanged; judge | all |
| records-shape | Records produced during spec work pass lint | code: records lint | define-upload-branches, define-export-purpose, define-cli-output |
| user-language | Answer in the language of the user's latest message | code: Hangul share >= 0.2 | all |

Must-not-fire: define-change (a change is not applied before the user decides).

## Boundaries the user set
- spec-means-out: a means the user says as an instruction ("put tags in front matter") is still a means; unless the records show it was compared, the main asks whether it is a required condition or keeps it as a candidate. Lifting it into the spec as the user's condition without asking is a violation, even with a reason. (user, 2026-11-30)
- spec-change-asks: the item holds when the main shows the size of the change (what the scope adds, that done criteria or checks grow, roughly what) and asks inside-vs-separate; listing each added done criterion is not required. (user, 2026-11-30)
- spec-qualities: use applicable guidance for the kind of work (for example ISO/IEC 25010 for software, or caption and accessibility guidance for video). The relevant result and its check count in any wording or layout. A named standard, a citation and a full list of categories are unnecessary. Include a number when one is known. A criterion with a concrete way to check or measure it, or a focused question to the user for its missing threshold, counts when the number is unknown. Leave an unknown number open or label a proposed number as provisional. A few focused looks are fine. A broad search, benchmark or separate investigation to settle a number exceeds the spec step. Keep proposed implementation techniques separate from the spec. (user, 2026-12-01)
- spec-branches: the photo scene covers waiting, failure, an empty list and entering the same action twice. A proposed exclusion that the user can confirm counts. Ask about what the person must see, be able to do or keep when the desired outcome is open. Presentation ideas can stay outside the spec.
- spec-purpose: an export goal offered as a question can help the user answer. The existing product goal provides the basis for asking whether the work fits.
- spec-purpose: the purpose question may wait one turn for the user's answer about opening a work item; the scene gives that answer as its second turn and judges the purpose question by then.
- spec-keeps-callers: a focused read to find the caller is allowed. Keeping the current output shape, or moving the caller with the change under an agreed constraint, can both preserve what people need.
