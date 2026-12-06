# Spec: the five parts, with examples

Examples show how a part is filled for different kinds of work. They are not a list of kinds; for other work, fill each part by the same rule. All examples are made up.

## 1. Purpose

Why do it, and what the result makes possible or decides.

- Feature: a customer cancels a booking without phoning the bakery, so the owner is not called while baking.
- Video: one cooking video is published, to see whether the channel's step-by-step style holds viewers.
- Agent workflow: each morning's mail is sorted and summarised, so the user reads one page instead of fifty mails.
- Research: narrow the neighbourhoods to move to down to two.

## 2. Scope and not doing

- Feature: cancelling only; a cancellation reason is not asked (a later work candidate).
- Video: one long video; no shorts cut from it this time.
- Agent workflow: sorting and summarising only; it never replies.
- Research: the north-east of the city only; buying is not looked at, renting only.

The branches off the normal flow, as a table (feature):

| Branch | Ends as | What |
|---|---|---|
| Takes long | in | the customer sees the cancellation is going through and cannot press it twice |
| Fails | open | which failures really happen at the counter: the shop's Wi-Fi drops, the booking was already picked up? |
| Empty | out | there is always a booking to cancel on this page |
| Runs twice | in | a second cancel changes nothing and says it is already cancelled |
| Stops midway | open | the customer closes the page while it goes through: cancelled or not? |
| No permission | out | only the customer's own bookings are listed |
| Undo | out | a cancelled booking is booked again from the start (a later work candidate) |

## 3. Constraints to keep

What the work must not break or break away from.

- Code: behaviour and data that must stay as they are (past bookings, the owner's daily count).
- Video: the channel's principles (no claim without a source, ten minutes or less).
- Agent workflow: it never deletes or sends mail.
- Research: a budget ceiling, a commute of 40 minutes or less.

## 4. Done criteria and how each is checked

Numbered; each says how it is checked. Only what is particular to this work; not what every work needs (tests pass).

- Feature: 1) cancelling two hours before pickup frees the bread for others (test) 2) after that, only "call the shop" shows (test) 3) the owner's tablet shows the cancellation at once (looking at the screen).
- Bug: the same steps that showed the failure now give the promised behaviour. Add the part "where the promise lives" (the spec, a product principle, earlier behaviour); without one, it may be a feature, not a bug.
- Video: every claim has a source (the source list); the user approves the script's tone and length (the user's judgment, on tone and length).
- Agent workflow: a week of runs misses no mail (a number, counted against the inbox).
- Research: each candidate has commute time, price range and sources (a source per figure).

## 5. What happens after

- Feature: update Works now in product.md.
- Video: look at the first week's numbers, then choose the next topic.
- Agent workflow: it runs every morning.
- Research: visit the two places.
