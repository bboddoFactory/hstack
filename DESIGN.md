# Hstack work board design

This applies to the board in `skills/browser-explain/board/`. It shares the colours, typography, spacing, and borders below with the explanation pages and hub. Use the `:root` variables in `explain.css` directly on the board.

The board shows what work a project has and where each work item stands.

- **Layout.** Use a Kanban board (David J. Anderson, *Kanban*, common practice) with four columns from left to right: To do, In progress, Done, and Cancelled. Each heading shows the state and a count in `tabular-nums`. Group cards by `state:` in each `task.md` and keep the order from `python3 <hstack-root>/records/records.py list`.
- **Cards.** One card per work item, with its name only. Use a `--paper` surface, a 1px `--rule` border, an 8px corner radius, and a height of at least 44px. Open the current task file in a dialog when the card is pressed.
- **Narrow screens.** Below 720px, show one column at a time using the WAI-ARIA Tabs pattern (`tablist`, `tab`, `tabpanel`, left and right arrow keys). Each tab shows the state and count. Select In progress first. Keep the page within the viewport width.
- **Header.** Show the project name in small muted text, an h1 titled “Work board”, and the `summary` from the product document, which opens that document when pressed. Add one line of small muted text explaining that Done means the agreed result was checked at the time. Current product support is described in the product document. Give cancelled work its own column. Inside the hub iframe, the hub bar already shows `<project> / Work board`. Hide the project name and h1 there and start with the summary and completion note.
- **Dialog.** Use the same raised surface, shadow, and scrim as the drawer. Give it a Close button and use words to show when the document is loading or fails to load. Clear the previous document when opening a different one. Use the five type sizes for headings in the document. Show a matching document title and card name only once.
- **Theme and keyboard.** Follow the device's dark mode setting and use the five type sizes below. Cards, tabs, documents, links, and the Close button must work with the keyboard.
- **Read only.** Leave out editing, drag-to-save, and automatic syncing.

See the [project record definitions](records/project.md) and the [work item file format](records/task.md).

# Explanation pages and hub design

This applies to the explanation pages and comparison boards made by `skills/browser-explain/` and to the hub that displays them. The `:root` variables in `skills/browser-explain/assets/explain.css` hold the values below. Screen code uses those semantic tokens, which name the role of a value. If a new colour or text size is needed, add it here with its reason before using it. The [browser-explain skill](skills/browser-explain/SKILL.md) describes making pages and comparison boards and using free-form blocks.

These values draw on the reasons for the token choices in four public design systems: GitHub Primer, IBM Carbon, Atlassian Design System, and Radix Themes and Colors.

## Borders

Keep dividers thin and light. Use stronger lines where the line itself carries meaning. The four reference systems use 1px dividers at roughly 1.3 to 1.7 contrast against the background and reserve 3:1 or higher for control boundaries and emphasis. Too many strong lines make dividers compete with the lines that show structure.

| Role | Light | Dark | Where it is used |
|---|---|---|---|
| Divider `--rule` | `#d9dcde` (1.38 against white) | `#353a3d` (1.70) | Table rows, panel borders, above and below collapsible sections, inside notifications |
| Strong line `--strong` | `#868e92` (3.33) | `#646c70` | Recommendation bar (3px), below table headings, control boundaries |
| Diagram line `--line` | `#505a5f` | `#b1b4b6` | Supporting boxes and bars in HTML diagrams. Keep it matched to the SVG engine. |
| Diagram border `--edge` | `#6f777b` | `#8f979b` | Boxes in HTML diagrams. Keep it matched to the SVG engine. |

- Use 1px lines, with 3px for the recommendation bar.
- Use shadows only on raised surfaces such as the drawer. Use a 1px ring with the specified soft shadow. Light uses `0 0 0 1px var(--rule), 0 8px 24px rgb(11 12 12 / .14)` and dark uses `0 0 0 1px var(--rule), 0 8px 24px rgb(0 0 0 / .5)`.
- The scrim behind the drawer uses `rgb(11 12 12 / .4)` in light mode and `rgb(0 0 0 / .6)` in dark mode.

## Colour

Use greys and one accent colour. Match the diagram engine's SVG colours.

| Role | Light | Dark | Where it is used |
|---|---|---|---|
| Background `--bg`, `--paper` | `#fff` | `#0b0c0c` | Page |
| Grey surface `--alt` | `#f3f2f1` | `#1f2325` | Supporting boxes and raised surfaces in dark mode |
| Raised surface `--raised` | `#fff` | `#1f2325` | Drawer, one step lighter than the page in dark mode |
| Text `--ink` | `#0b0c0c` | `#fff` | Body text |
| Muted text `--muted` | `#505a5f` | `#b1b4b6` | Descriptions, times, group names |
| Accent `--accent` | `#1d70b8` | `#a8c1ff` | Links, badge backgrounds, Open in notifications |
| Subtle accent surface `--soft` | `#eaf0ff` | `#283852` | Notification background |
| Undecided surface `--note` | `#fff5df` | `#342b19` | Decision swatch and undecided marker |
| Undecided text `--note-ink` | `#67430b` | `#f4d49a` | Text on the undecided surface |
| Undecided border `--note-line` | `#a07b36` | `#d5b477` | Border of the undecided surface |
| Hover surface `--hover` | `rgb(11 12 12 / .05)` | `rgb(255 255 255 / .06)` | List rows and collapsible headings |
| Selected surface `--sel` | `rgb(11 12 12 / .07)` | `rgb(255 255 255 / .09)` | Currently open row |

- Follow the device's dark mode setting.
- Use at least 4.5:1 text contrast (WCAG 2.2 AA). The text and background pairs above meet it.

## Typography

- Use Pretendard Variable and `word-break: keep-all` for Korean body text.
- Start at 17px for body text. Increase the next sizes by about 1.2 times, as in Atlassian and Radix.
- Use weights 400 and 600. Headings, table headers, and emphasis use 600.
- Set line height to 1.6 for body text and 1.3 for headings. Use `-0.01em` letter spacing on h1 and h2.
- Use `tabular-nums` for times, counts, badges, and numbers in tables.
- Use the five sizes below, with the phone h1 at 29px. Use the small size for code blocks.

| Size | Value | Where it is used |
|---|---|---|
| Small `--fs-s` | 14px | Secondary text, tables, list rows, times. The page check rejects sizes below 14px. |
| Body `--fs-t` | 17px | Body text |
| h3 | 20px | Subheadings and summaries |
| h2 | 24px | Section headings |
| h1 | 35px (29px on phones) | Page title |

## Spacing and shape

- Use a 4px grid with spacing of 4, 8, 12, 16, 24, 32, and 48px. Put 48px between sections.
- Use a 4px corner radius for small elements such as swatches and state markers. Use 8px for boxes, notifications, and list rows. Badges are pill-shaped.
- Make interactive targets at least 44px.

## Hub

### Main layout

The hub lets users view work material in one tab. The content uses the full width. The user opens the list when they need it and can see that new material is available even with the list closed.

From top to bottom, show the bar with a menu button, the “Hstack Hub” title and the current item's path, then a notification when there is new material, then the open content.

### Drawer

Use the Material Design 3 modal navigation drawer pattern.

- The menu button opens the drawer over the content with a scrim behind it. It works the same way on wide screens and phones.
- Use `min(340px, calc(100% - 48px))` for the width so the scrim remains tappable. Use the `--raised` surface and the shadow defined under Borders.
- Use an icon-only menu button and place the new-item count in a badge on its corner. Its screen reader label is “Open list, N new items”.

### List

Use the WAI-ARIA Authoring Practices Tree View pattern.

- Show three levels: project, work item, and material. Indent 20px per level and run a 1px `--rule` guide below each expanded node.
- Use chevrons for projects and work items and start with them expanded. Use a dot for material.
- Within a project, list work in progress and to-do items by recency. Put done and cancelled work at the end under a collapsed “Past material (N)” row. Within each work item, show its five most recent entries and a row for “N more items”.
- Mark the current row with `--sel` and weight 600.
- Rows are at least 44px tall with 14px text. Use the latest version's `<title>` as the material's label.
- A value at the right end is a time. For material, show the version time. For a work item, show the time of its newest version. Leave it blank on project rows. Show today's times as `23:07` and older dates as `11-18`. Use a badge for unread counts.
- Up and down arrows move through the rows. Right expands and left collapses. Use `tree`, `treeitem`, `aria-level`, and `aria-expanded`.

### New material

- Put a NEW pill at the right of an unread entry. Use the accent as its background and the page background colour for its text. Put the unread count in a badge on the work item row.
- Opening material in the hub clears its badge. A new version brings it back.

### Notifications

Use the GOV.UK notification banner pattern.

- Show the banner below the top bar when there is new material. Use `--soft` and an 8px corner radius. Each row names one work item and shows an Open action.
- Show up to three rows. Group further entries under an expandable “N more” row. Leave the notification in place until it is opened or closed.
- Close removes the banner entry on this device. The NEW badge and menu count stay visible.

### Home

- Open Home when there is no deep link or when the user presses the title in the top bar. Home gives an overview of each project and where it stands. Each card summarises one project.
- Use two sections. “N active projects” comes first, ordered by last work. “N inactive projects” follows and holds projects whose work items have all been unchanged for more than 14 days. Use 32px between sections and 8px from each heading to its grid.
- Use one grid column below 640px of content width, two from 640px, and three from 960px. Leave 16px between cards. Use a subgrid to align the name, summary, bar, counts, and work rows across cards in the same row.
- Use outlined cards with a 1px `--rule` border, a `--paper` background, an 8px radius, and 16px padding. Keep the surface flat and use `--hover` on hover. The whole card opens the work board and takes a 3px `--accent` outline on keyboard focus.
- Within each card, put the name (17px, weight 600) and last activity (14px, muted) on the same baseline. Follow with the one-line `product.md` summary (14px, muted, blank if missing), the state bar, the counts, and up to three work items in progress with their names and last activity. Dates and counts already show inactivity and totals.
- Make the state bar 12px tall with a 1px `--strong` outer border, 1px `--strong` dividers, and a 4px radius. Segment widths show each state's share of the project. Leave out zero-width segments. Use `--accent` for In progress, `--soft` for To do, `--strong` for Done, and a `--alt` surface with `--strong` stripes for Cancelled. Reserve broad use of the accent colour for work in progress.
- In the counts row, show all four states with matching 12px swatches (4px radius), muted labels, and weight-600 tabular numbers. Use muted weight-400 text for zeroes. Put 16px between states.
- Use the same time and date format as the drawer.
- Mute the name and summary on inactive project cards.
- With no projects, say “No projects yet” and explain in one line that projects will appear here when work starts. If the overview fails to load, say so and show Retry, matching the drawer's error state.

### Top bar title

- Place “Hstack Hub” just to the right of the menu button (17px, weight 600, body text colour). It links to Home and adds an entry to browser history so Back works. On Home, use `--sel` behind the title. The title serves as the home link, following the Material Design 3 top app bar and Nielsen Norman Group's research on home links.
- Show the current item's path after the title in muted 14px text, for example “Example project / Work board”. The path is display text. The Home cards and drawer provide navigation. Hide the path on Home. When space runs out, shorten the earlier parts with an ellipsis and keep the current item's name.
- Give the top bar a `--bg` background. A transparent bar lets iPad Safari show blurred web content at the top edge.

### Work board row in the drawer

- Place the Work board row first in each expanded project. Use a muted three-column icon and the Work board label. Leave the row end blank and use the same height and indentation as work item rows.
- Open the project's board in the content area. Use the same `--sel` background as an open material entry.

## Appearance mode on comparison boards

- Use a segmented control for System, Light, and Dark. Show monitor, sun, and moon icons with accessible labels. Start with System, which follows the device setting.
- Place it at the top right of the header. Each segment is 44px. Use `--sel` and the body text colour for the selected segment and muted icons for the others.
- Comparison boards offer the control so users can view drafts in both modes. Explanation pages follow the device setting.

## Leave out

- A vertical accent stripe on the left for selection or emphasis.
- Underlined work item names in the list. Use the body text colour for list labels and underline links in prose.
- Unicode characters such as `☰` in place of icons.
