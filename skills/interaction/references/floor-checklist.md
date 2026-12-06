# Floor checklist

Defaults the main brings. When interaction/ does not record them yet, show the items this screen or output touches to the user as one bundle and write what they confirm into interaction/; after that, keep them without asking. Look only at what this screen or output touches. Tell the user, one line each, up to three things fixed or found. The theories' meanings are in SKILL.md's theory table.

## Basics of a screen

| Area | Keep | Basis |
|---|---|---|
| Hierarchy | The largest thing on the screen is its core | Visual hierarchy |
| Grouping and spacing | Use only surface.md's spacing steps. Keep related things close; group by space before borders | Gestalt principles, choosing from scales |
| Alignment | Keep few alignment lines on a screen; the same kind sits on the same line | Common practice, Robin Williams, *The Non-Designer's Design Book* |
| Type size | Use only surface.md's type steps | Choosing from scales |
| Amount of colour | Accent and warning colours only in small places | 60-30-10 |
| Readability | Keep body lines from running long (Bringhurst: 45–75 characters for Latin text). Do not break Korean or other CJK words in the middle (`word-break: keep-all`) | Common practice, Robert Bringhurst, *The Elements of Typographic Style*; met in use |
| Numbers | Numbers compared down a column use fixed-width digits (`tabular-nums`) | Common practice, OpenType `tnum` |

## Accessibility and devices

| Area | Keep | Basis |
|---|---|---|
| Contrast | Text at least 4.5:1 in light and in dark; large text at least 3:1 | WCAG 1.4.3 |
| Not by colour alone | A state shows with words or a shape as well as colour | WCAG 1.4.1 |
| Keyboard focus | Focus is visible; never removed | WCAG 2.4.7 |
| Motion | Follow the reduced-motion setting (`prefers-reduced-motion`). Do not take over scrolling (scrolljacking) | WCAG 2.3.3, common practice |
| Target size | What a finger presses is at least 44 pt | Industry standard, Apple Human Interface Guidelines; Fitts's Law |
| Width | Nothing overflows or overlaps at the width of the device the user uses. A built screen is opened by the main on the device and at the width the user uses; a board passes browser-explain's check | Met in use |
| Dark mode | Follow the device's light or dark setting. Design both modes, and open both to check | Industry standard, `prefers-color-scheme` (W3C Media Queries Level 5); common practice, Apple Human Interface Guidelines "Dark Mode", Material Design "Dark theme" |

## Off the normal path and data

| Area | Keep | Basis |
|---|---|---|
| States | Of the five states of a data place and the branches of the person's actions, those that occur here are decided; none is left at a code default | UI Stack, the spec's branches |
| Real data | Look with real values and long names, not made-up numbers. Do not let 0 and "none" read the same | Met in use |
| Values no one chose | No colour, size, spacing, motion duration or easing that interaction/ does not hold (directions shown to choose a look and feel bring their own values; the chosen one's become the tokens); check by a script where possible | hstack's definition of AI slop |

## Each medium's floor

Outside a web screen, follow that medium's own field's standards; do not carry web rules over.

| Medium | Keep | Basis |
|---|---|---|
| CLI | Success and failure differ by exit code. Results go to standard output; errors and progress go to standard error. Follow the setting that turns colour off (`NO_COLOR`) | Common practice, Command Line Interface Guidelines (clig.dev); no-color.org |

## Slop shapes already met

Ask two questions first: who chose this, and what job does it do (decoration, an icon, a border or motion added with no job). Below are shapes already met. Keeping only a ban list just moves to the next default, so the two questions come first.

| Name | Shape | Fix toward |
|---|---|---|
| A line of text for a state | Failure or empty handled by an alert, one toast, or one line of text at the top | Decide the state from the place's conditions (UI Stack, the spec's branches) |
| A coloured bar on a box's left | A thick coloured stripe on the left of an alert or a card | Remove it; show the state with words or a shape too (WCAG, not by colour alone) |
| Cards inside cards | Borders stacked with no hierarchy | Remove the nested boxes; group by space (Gestalt principles) |
| Icons with no meaning | Generic icons that add nothing to what is said | Remove them, or use one that means something |
| The core is small | The largest thing on the screen is not its core | Decide the core first and give it the largest step (visual hierarchy) |
| Warning colour everywhere | Warning colour fills the screen, so nothing is a warning | Warning colour only on a small mark and a short phrase (60-30-10) |
| Joining with middle dots and dashes | Sentences, actions and different kinds of words strung together with · or — | A writing habit of generative models; write sentences |
