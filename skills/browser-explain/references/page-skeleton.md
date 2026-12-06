# Page skeleton and component names

Edit only the content of the `page.html` that `new page` creates. `new board` creates a comparison board. Follow [Comparison board skeleton](#comparison-board-skeleton) for it. One [shared stylesheet](../assets/explain.css) sets the look of the page frame.

## What the page loads

Keep the three lines from the source that `new` creates. Do not copy the CSS.

`explain.css` loads the fonts. Put the viewer CSS and script after `</main>`. Keep the same three lines even on a page with no viewer. Use a `style` attribute only to pass a data value to a CSS variable, as in the bar length `style="--v:44%"`.

## Explanation page skeleton

```html
<main class="page">
  <header class="page-head">…</header>
  <section class="claim">…</section>   <!-- One per figure section -->
</main>
```

These are the only direct children of `main.page`.

## Comparison board skeleton

`new board` creates the comparison board for a choice between candidates. It uses the same parts as an explanation page (tables, figures, code) in different places.

```html
<main class="board">
  <header class="page-head">…</header>      <!-- h1 is the choice to make. ul.summary gives what differs and what stays the same. Keep div.modebar (light and dark buttons) as supplied -->
  <section class="choices">                 <!-- Required, exactly one -->
    <article class="choice">                <!-- Two or three -->
      <h3>Candidate name</h3>
      <p class="theory">Theory name: one-line meaning</p>
      …                                      <!-- Content: text, table, or figure -->
    </article>
  </section>
  <section class="claim">…</section>        <!-- If needed -->
  <details class="fold">…</details>         <!-- If needed -->
  <section class="unknowns">…</section>     <!-- Last -->
</main>
```

Candidates sit side by side on wide screens and stack on a phone. `check` looks for two or three candidates and an `h3` name and `p.theory` line for each. Make candidates differ clearly in what is being chosen and keep the rest the same. This shows what drives the choice. Use real data and real screens. Give the recommendation and reason in the conversation while pointing to the board. Leave them off the board. A recommendation on the board draws the person choosing toward it (anchoring, Tversky and Kahneman, 1974). The light and dark buttons affect only that page. An explanation page follows the device's setting.

## Fixed places in order

| Place | Element and class | Contents |
|---|---|---|
| 1 Header | `header.page-head` | `h1` for the title. The header must be the first child |
| 2 Figure section | `section.claim` with an `id` | `h2` with the figure's one-sentence claim, the figure, and any parts needed. The number and contents of sections vary by page |

## Components

| Part | Element and class | Where to use it |
|---|---|---|
| Summary | `ul.summary` | In the comparison board header just below the title. Up to three items, in the form `<li><strong>Bold opening phrase.</strong> The rest</li>` |
| Option heading and description | `h3`, `p.intro` | Before the comparison table. Wrap the first few words of the first paragraph in `span.newthought` |
| Comparison table | `table.compare` | Compare several things by the same criteria. Use `thead > tr > th`, `td.name > b` for the name cell (with a short explanation in a `span` if needed), and `td[data-label="Column name"]` for the rest. On a phone these stack as “Column name: value” |
| Open and decided | `strong.status.status-open`, `strong.status.status-set` | Markers before the text. Their labels are “Open” and “Decided” |
| Figure | `figure.fig` | One picture and its explanation. See the section below |
| Folded details | `details.fold > summary` and `div.fold-body` | On comparison boards only. Inside `div.fold-body` use `h3` and `ul.link-list > li`, with `a` for the link and `span.url` for the address text |
| Unverified points | `ul.unknown-list` | Inside the comparison board's `section.unknowns` |
| Code block | `pre.code > code` | Commands or several lines of code. Long lines scroll within the block while the page itself stays within its width. Text is small (14 px) |
| Inline code | `code` | Commands, file names, or values within a sentence |
| Image | `figure.fig > img[alt]` and `figcaption` | Screenshots and photos. Say what appears in the `alt` text. The `src` points to a file in the page folder, which `build` pins to each version |

## Figure `figure.fig`

Put children in the order below. Include only the parts it has. The `figcaption` appears above the image on screen.

```html
<figure class="fig">
  <div class="diagram-viewer" data-width="1300" data-height="900">…</div>   <!-- Or div.chart -->
  <figcaption>
    <p class="fig-sub">Diagram type and why it was chosen</p>
    <p class="fig-legend">Legend</p>   <!-- Hand-drawn only. For swatches use div.fig-legend > span > i.sw.acc and so on. The viewer shows engine diagrams' legends -->
  </figcaption>
  <ol class="badge-list"><li><strong class="status status-open">Open</strong> Meaning of the numbered badge</li></ol>
  <p class="fig-note">Note below the figure or table</p>   <!-- For several notes, div.fig-note > ul > li -->
</figure>
```

A figure has one of these in its picture slot.

| Picture | Element | Where it goes |
|---|---|---|
| SVG of relationships (flow, sequence, structure, state, table relationships, and so on) | `div.diagram-viewer` | Inside the viewer, using the structure below |
| SVG bars showing magnitudes | `svg` | Inside `div.chart` |
| Bars in HTML | `div.bars > div.panel` (`h3`, `p.meta`, `div.bar > span.who, span.track > i, span.val`). Set length with `<i style="--v:42%">` | Inside `div.chart` |
| Stacked bars in HTML | `div.stack > div` (width ratio per segment with `style="--v:3"`) and `div.stack-total` | Inside `div.chart` |
| Flow of boxes in HTML | `div.lanes > div.lane > div.box(.sec, .acc) + svg.arr` | Inside `div.chart` |
| Tree in HTML | `div.tree > div.root, div.branches > div.branch > div.head + ul.chips`, `div.check` | Inside `div.chart` |
| Comparison table | `table.compare` | Directly under `figure.fig` |
| Screenshot or photo | `img[alt]` | Directly under `figure.fig`. The `figcaption` appears above it |

Give bars and segments neutral grey. Add `class="hl"` only to the one item or group this figure draws attention to, so it gets the accent colour. The segment class marks its display role (highlighted or default). Keep annotation colours such as yellow and open-state colours off the bars.

```html
<div class="chart"><div class="bars"><div class="panel">
  <div class="bar"><span class="who">Now</span><span class="track"><i style="--v:25%"></i></span><span class="val">1,000 cases</span></div>
  <div class="bar"><span class="who">Next year</span><span class="track"><i class="hl" style="--v:100%"></i></span><span class="val">4,000 cases</span></div>
</div></div></div>

<div class="chart">
  <div class="stack" role="img" aria-label="3 successful and 1 retried out of 4 cases">
    <div style="--v:3"><b>3</b>Successful</div><div class="hl" style="--v:1"><b>1</b>Retried</div>
  </div>
  <div class="stack-total"><span>0</span><span>4 cases</span></div>
</div>
```

`div.chart` is the place for a picture that shrinks to the page width without a viewer. Use it for magnitude charts and figures drawn in HTML. Put every relationship SVG in the viewer.

### Diagram viewer structure

```html
<div class="diagram-viewer" data-width="1300" data-height="900">
  <div class="diagram-viewport" tabindex="0" role="region" aria-label="Diagram name">
    <div class="diagram-content">
      <svg viewBox="0 0 1300 900">…</svg>
    </div>
  </div>
</div>
```

- Match `data-width` and `data-height` to the width and height of the SVG `viewBox`.
- The viewer makes the toolbar and legend button. Leave buttons and directions such as “Swipe sideways to view” out of the page.
- Give the diagram an `aria-label` that names it in a phrase.
- Put arrowhead markers in that SVG's own `defs`. For multiple SVGs on a page, give each diagram different marker IDs. The engine uses `arrow`, so use a different name for a hand-drawn SVG, such as `flow-arrow`.

### Embedding a diagram from the engine

Put `<div class="diagram" data-src="diagram.svg"></div>` in the figure slot of the source page. Keep the input `diagram.json` in the same folder. `data-src` is relative to the source page. The skill CLI's `build <page-folder>` redraws the SVG from the JSON and writes a new version with the viewer structure above and the SVG in that slot. Edit the source and let `build` make a new version. Leave published versions alone. Do not read, paste, or edit the generated SVG. Put a hand-drawn SVG directly into the viewer structure above. The engine SVG keeps its own colours and white background, including in dark mode. `explain.css` leaves those colours alone.

- When the root `svg` has `data-head-top`, as in a sequence diagram, the viewer puts it in the page flow without a frame. The participant row sticks to the top of the window on scroll. At phone width, scroll horizontally within the diagram.
- Container, System Context, and ERD diagrams zoom and pan in a fixed-height frame.
- The viewer's legend button opens the legend. Leave out a separate legend on the page.

### The diagram owns its styling

`explain.css` sets only the page frame. It has no classes for an SVG's boxes, lines, or text. A hand-drawn SVG keeps its styling in its own `<style>`.

- A `<style>` applies across the document. Scope the rules to the SVG's `id`, as in `#flow-fig .node`.
- Set colours as CSS variables on the root of the SVG. Switch them in the SVG's own `@media (prefers-color-scheme: dark)` rule. Keep page variables out so the SVG looks the same on its own.
- Choose values from the table. If it lacks a colour you need, use the closest one. SVG text is at least 14 px.

| Role | Light mode | Dark mode |
|---|---|---|
| Paper | `#fff` | `#0b0c0c` |
| Text | `#0b0c0c` | `#fff` |
| Box border | `#6f777b` | `#8f979b` |
| Line | `#505a5f` | `#b1b4b6` |
| Accent | `#1d70b8` | `#a8c1ff` |
| Accent background | `#eaf0ff` | `#283852` |
| Grey background | `#f3f2f1` | `#1f2325` |
| Open background | `#fff5df` | `#342b19` |
| Open line | `#a07b36` | `#d5b477` |
| Open text | `#67430b` | `#f4d49a` |

```html
<svg id="flow-fig" viewBox="0 0 400 120" role="img" aria-labelledby="t1">
  <title id="t1">Flow diagram name</title>
  <style>
  #flow-fig{--paper:#fff;--ink:#0b0c0c;--edge:#6f777b;--line:#505a5f;--accent:#1d70b8;--soft:#eaf0ff}
  @media (prefers-color-scheme:dark){#flow-fig{--paper:#0b0c0c;--ink:#fff;--edge:#8f979b;--line:#b1b4b6;--accent:#a8c1ff;--soft:#283852}}
  #flow-fig .node{fill:var(--paper);stroke:var(--edge);stroke-width:1.7}
  #flow-fig .accent{fill:var(--soft);stroke:var(--accent)}
  #flow-fig .label{fill:var(--ink);font-size:20px;font-weight:600}
  #flow-fig .edge{fill:none;stroke:var(--line);stroke-width:2;marker-end:url(#flow-arrow)}
  #flow-fig marker path{fill:var(--line)}
  </style>
  <defs><marker id="flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 10 5 0 10Z"/></marker></defs>
  <rect x="10" y="30" width="140" height="60" rx="8" class="node"/>
  <text x="80" y="66" class="label" text-anchor="middle">Order server</text>
  <path d="M150 60H250" class="edge"/>
  <rect x="250" y="30" width="140" height="60" rx="8" class="node accent"/>
  <text x="320" y="66" class="label" text-anchor="middle">Notification server</text>
</svg>
```

## Free block for a shape the components cannot provide

Put `<div class="free" id="name">` inside `section.claim` or `figure.fig` when that shape is essential. Only inside it may you use its own `<style>`, classes outside the component list, inline styles, or a `<script>`. Start every `<style>` selector with `#name`. Outside the block, keep `<style>` and classes outside the component list out, except inside SVG. Contrast, small text, clipping, word breaks, and phone overflow checks also apply inside the block. `check` and `build` count the blocks.
