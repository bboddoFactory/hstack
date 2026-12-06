// Shared by the flowchart behaviour tests (task 흐름도-엔진): draw an input through the CLI, read the SVG back in
// Chrome (screen coordinates), and the checks every layer keeps: lanes in input order, each step inside its lane,
// steps top to bottom in list order, every edge an orthogonal line from its own step to its own step, nothing drawn
// through a step or a word, labels next to their own line, nothing smaller than 13px.
//
// SVG marks the tests read (the engine writes them):
//   g[data-lane=<id>]            rect[data-lane-area] (the lane column, head included), text[data-lane-name]
//   g[data-step=<id>][data-kind] [data-step-shape] (rect / circle / polygon), [data-step-name] (one or more text lines;
//                                the question of a decision), [data-step-number]
//   path[data-edge=<index in input edges>][data-from][data-to][data-edge-kind=forward|loop]
//   [data-edge-label=<index>]    the label of that edge
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';
import { json, sandbox } from './component.mjs';
import { draw } from './erd.mjs';

export { draw };
const cases = resolve(import.meta.dirname, '../fixtures/flowchart-cases');
export const load = async name => JSON.parse(await readFile(join(cases, `${name}.json`), 'utf8'));

export const refused = (result, target, code = 'INVALID_INPUT') => {
  assert.notEqual(result.code, 0, `${target}: should be refused`);
  const body = json(result);
  assert.equal(body.error.code, code, `${target}: ${JSON.stringify(body)}`);
  assert.equal(body.error.target, target, `${JSON.stringify(body)}`);
};

const READ = `
  const svg = document.documentElement;
  const toRoot = (el, x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = y; const q = p.matrixTransform(svg.getScreenCTM().inverse().multiply(el.getScreenCTM())); return [q.x, q.y]; };
  const rbox = el => { const b = el.getBBox(); const [x0, y0] = toRoot(el, b.x, b.y), [x1, y1] = toRoot(el, b.x + b.width, b.y + b.height); return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }; };
  const all = (sel, root = document) => [...root.querySelectorAll(sel)].filter(e => !e.closest('defs'));
  const attr = (el, k) => el?.getAttribute(k) ?? null;
  const points = el => { const out = []; let x = 0, y = 0;
    for (const [, c, rest] of attr(el, 'd').matchAll(/([MLHV])([^MLHVZ]*)/g)) { const v = rest.trim().split(/[\\s,]+/).filter(Boolean).map(Number);
      if (c === 'H') for (const a of v) { x = a; out.push(toRoot(el, x, y)); }
      else if (c === 'V') for (const a of v) { y = a; out.push(toRoot(el, x, y)); }
      else for (let i = 0; i < v.length; i += 2) { x = v[i]; y = v[i + 1]; out.push(toRoot(el, x, y)); } }
    return out; };
  const words = el => all('text', el).map(t => ({ s: t.textContent, box: rbox(t), size: parseFloat(getComputedStyle(t).fontSize) }));
  return {
    title: (() => { const t = document.querySelector('svg > title'); return t ? t.textContent : null; })(),
    lanes: all('g[data-lane]').map(g => ({ id: attr(g, 'data-lane'), area: rbox(g.querySelector('[data-lane-area]')), name: g.querySelector('[data-lane-name]')?.textContent ?? null, nameBox: g.querySelector('[data-lane-name]') ? rbox(g.querySelector('[data-lane-name]')) : null })),
    steps: all('g[data-step]').map(g => ({ id: attr(g, 'data-step'), kind: attr(g, 'data-kind'), shape: rbox(g.querySelector('[data-step-shape]')), tag: g.querySelector('[data-step-shape]').tagName,
      name: all('[data-step-name]', g).map(t => t.textContent).join(''), nameBoxes: all('[data-step-name]', g).map(rbox),
      stroke: getComputedStyle(g.querySelector('[data-step-shape]')).stroke,
      nameFill: g.querySelector('[data-step-name]') ? getComputedStyle(g.querySelector('[data-step-name]')).fill : null,
      strike: g.querySelector('[data-step-name]') ? getComputedStyle(g.querySelector('[data-step-name]')).textDecorationLine.includes('line-through') : false,
      number: g.querySelector('[data-step-number]')?.textContent ?? null, numberBox: g.querySelector('[data-step-number]') ? rbox(g.querySelector('[data-step-number]')) : null })),
    edges: all('path[data-edge]').map(p => ({ i: +attr(p, 'data-edge'), from: attr(p, 'data-from'), to: attr(p, 'data-to'), kind: attr(p, 'data-edge-kind'), pts: points(p),
      marker: attr(p, 'marker-end'), color: getComputedStyle(p).stroke, opacity: (() => { let o = 1; for (let e = p; e && e !== svg; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity) * parseFloat(getComputedStyle(e).strokeOpacity ?? 1); return o; })(),
      markerColor: (() => { const m = (attr(p, 'marker-end') || '').match(/url\\(#([^)]+)\\)/); const mk = m && document.getElementById(m[1]); const sh = mk && mk.querySelector('path, polygon'); return sh ? getComputedStyle(sh).fill : null; })(), dash: attr(p, 'stroke-dasharray') })),
    labels: all('[data-edge-label]').map(e => ({ i: +attr(e, 'data-edge-label'), text: e.textContent.replace(/\\s+/g, ''), box: rbox(e), color: getComputedStyle(e.tagName === 'text' ? e : e.querySelector('text')).fill })),
    texts: all('text').map(t => ({ s: t.textContent, box: rbox(t), size: parseFloat(getComputedStyle(t).fontSize),
      owner: t.closest('[data-step]')?.getAttribute('data-step') ?? (t.closest('[data-change-badge^="step:"],[data-undecided-badge^="step:"]') ? (t.closest('[data-change-badge],[data-undecided-badge]').getAttribute('data-change-badge') ?? t.closest('[data-undecided-badge]').getAttribute('data-undecided-badge')).slice(5) : null) ?? (t.closest('[data-edge-label]') ? 'label:' + t.closest('[data-edge-label]').getAttribute('data-edge-label') : t.closest('[data-lane]') ? 'lane' : 'other') })),
    badges: all('[data-change-badge]').map(g => ({ target: attr(g, 'data-change-badge'), text: g.textContent.trim(), box: rbox(g), inLabel: !!g.closest('[data-edge-label]'),
      size: Math.min(...all('text', g).map(t => parseFloat(getComputedStyle(t).fontSize))) })),
    notes: all('[data-note]').map(g => ({ step: attr(g, 'data-note'), box: rbox(g.querySelector('[data-note-box]')), text: all('text', g).map(t => t.textContent).join(''),
      size: Math.min(...all('text', g).map(t => parseFloat(getComputedStyle(t).fontSize))), border: getComputedStyle(g.querySelector('[data-note-box]')).stroke,
      link: (() => { const l = g.querySelector('[data-note-link]') ?? document.querySelector('[data-note-link="' + attr(g, 'data-note') + '"]'); return l ? { pts: points(l), dash: attr(l, 'stroke-dasharray') ?? getComputedStyle(l).strokeDasharray } : null; })() })),
    vb: { w: svg.viewBox.baseVal.width, h: svg.viewBox.baseVal.height },
  };`;

const launch = dir => puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: join(dir, 'audit') });
const look = async (page, dir, svg) => {
  const file = join(dir, 'look.svg');
  await writeFile(file, svg);
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);   // the values asserted are the light ones
  await page.goto(pathToFileURL(file).href); await page.evaluate(() => document.fonts.ready);
  return page.evaluate(new Function(READ));
};

export async function read(svg) {
  let out;
  await sandbox(async dir => {
    const browser = await launch(dir);
    try { out = await look(await browser.newPage(), dir, svg); }
    finally { await browser.close(); }
  });
  return out;
}

// One browser for many drawings (the seeded fuzz): fn gets read(svg) and the browser for rendering.
export async function withReader(fn) {
  await sandbox(async dir => {
    const browser = await launch(dir);
    try { const page = await browser.newPage(); await fn(svg => look(page, dir, svg), browser); }
    finally { await browser.close(); }
  });
}

export async function drawn(input) {
  const { result, svg } = await draw(input);
  assert.equal(result.code, 0, `${input.title}: ${result.stdout}${result.stderr}`);
  return { d: await read(svg), svg };
}

// ---- geometry (test side) ----
export const segs = pts => pts.slice(1).map((p, i) => [pts[i], p]).filter(([a, b]) => a[0] !== b[0] || a[1] !== b[1]);
export const horiz = ([a, b]) => Math.abs(a[1] - b[1]) < 0.5;
export const vert = ([a, b]) => Math.abs(a[0] - b[0]) < 0.5;
const span = (a, b) => [Math.min(a, b), Math.max(a, b)];
const overlap1 = (a0, a1, b0, b1) => Math.min(Math.max(a0, a1), Math.max(b0, b1)) - Math.max(Math.min(a0, a1), Math.min(b0, b1));
export const boxesOverlap = (a, b, pad = 0) => a.x < b.x + b.w - pad && b.x < a.x + a.w - pad && a.y < b.y + b.h - pad && b.y < a.y + a.h - pad;
// A segment strictly through the inside of a box (touching its edge is not through).
export const segThrough = ([a, b], box, pad = 0.5) => horiz([a, b])
  ? a[1] > box.y + pad && a[1] < box.y + box.h - pad && overlap1(a[0], b[0], box.x + pad, box.x + box.w - pad) > 0
  : a[0] > box.x + pad && a[0] < box.x + box.w - pad && overlap1(a[1], b[1], box.y + pad, box.y + box.h - pad) > 0;
const onEdge = (p, box, t = 2) => {
  const inX = p[0] >= box.x - t && p[0] <= box.x + box.w + t, inY = p[1] >= box.y - t && p[1] <= box.y + box.h + t;
  return inX && inY && (Math.abs(p[0] - box.x) <= t || Math.abs(p[0] - box.x - box.w) <= t || Math.abs(p[1] - box.y) <= t || Math.abs(p[1] - box.y - box.h) <= t);
};
const distSegBox = ([a, b], box) => {
  const [x0, x1] = span(a[0], b[0]), [y0, y1] = span(a[1], b[1]);
  const dx = Math.max(0, box.x - x1, x0 - (box.x + box.w)), dy = Math.max(0, box.y - y1, y0 - (box.y + box.h));
  return Math.hypot(dx, dy);
};

// Small shapes (circles, diamonds) touch a line at a corner of the bounding box only at the vertex; a vertex on the
// bounding-box edge counts as on the edge. Fan-out and fan-in on one vertex may share a stem: two edges may run
// together only when they leave the same step or enter the same step.
export function checkDrawing(input, d, { rows = 'shared' } = {}) {   // branches share rows since layer 6
  const name = input.title;
  assert.equal(d.title, input.title, `${name}: title`);
  // lanes: every lane, input order left to right, side by side
  assert.deepEqual(d.lanes.map(l => l.id), input.lanes.map(l => l.id), `${name}: lanes in input order`);
  d.lanes.forEach((l, k) => {
    assert.equal(l.name, input.lanes[k].name, `${name}: lane ${l.id} name`);
    if (k) assert.ok(l.area.x >= d.lanes[k - 1].area.x + d.lanes[k - 1].area.w - 1, `${name}: lane ${l.id} overlaps the lane on its left`);
  });
  const lane = id => d.lanes.find(l => l.id === id);
  // steps
  assert.deepEqual(d.steps.map(s => s.id).sort(), input.steps.map(s => s.id).sort(), `${name}: every step drawn once`);
  const step = id => d.steps.find(s => s.id === id);
  input.steps.forEach((s, k) => {
    const g = step(s.id), L = lane(s.lane).area;
    assert.equal(g.kind, s.kind, `${name}: ${s.id} kind`);
    assert.ok(g.shape.x >= L.x - 0.5 && g.shape.x + g.shape.w <= L.x + L.w + 0.5, `${name}: ${s.id} inside lane ${s.lane} (${JSON.stringify(g.shape)} vs ${JSON.stringify(L)})`);
    assert.ok(g.shape.y >= L.y, `${name}: ${s.id} below the lane head`);
    if (s.name !== undefined) assert.equal(g.name.replace(/\s+/g, ''), s.name.replace(/\s+/g, ''), `${name}: ${s.id} name`);
    if (s.number !== undefined) assert.equal(g.number, s.number, `${name}: ${s.id} number`); else assert.equal(g.number, null, `${name}: ${s.id} no number`);
    if (s.kind === 'decision' || s.kind === 'start' || s.kind === 'end')
      for (const b of g.nameBoxes) assert.ok(b.x >= g.shape.x + g.shape.w, `${name}: ${s.id} words right of its shape`);
    if (s.kind === 'task') for (const b of [...g.nameBoxes, ...(g.numberBox ? [g.numberBox] : [])])
      assert.ok(b.x >= g.shape.x && b.x + b.w <= g.shape.x + g.shape.w && b.y >= g.shape.y && b.y + b.h <= g.shape.y + g.shape.h, `${name}: ${s.id} words inside the box`);
    if (s.kind === 'decision' && s.number !== undefined) assert.ok(g.numberBox.x >= g.shape.x + g.shape.w && g.numberBox.x < Math.min(...g.nameBoxes.map(b => b.x)), `${name}: ${s.id} number before the question`);
    if (k) {
      const prev = step(input.steps[k - 1].id);
      if (rows === 'strict') assert.ok(g.shape.y >= prev.shape.y + prev.shape.h, `${name}: ${s.id} below ${input.steps[k - 1].id} (one step per row, list order)`);
      // Rows may be shared (layer 3), but a later step is never above an earlier one.
      else assert.ok(g.shape.y + g.shape.h > prev.shape.y + 0.5, `${name}: ${s.id} drawn above ${input.steps[k - 1].id} (list order is top to bottom)`);
    }
  });
  for (let a = 0; a < d.steps.length; a++) for (let b = a + 1; b < d.steps.length; b++)
    assert.ok(!boxesOverlap(d.steps[a].shape, d.steps[b].shape), `${name}: ${d.steps[a].id} and ${d.steps[b].id} overlap`);
  // words: at least 13px, inside the picture, not on a foreign shape, not on other words
  for (const t of d.texts) {
    assert.ok(t.size >= 13, `${name}: "${t.s}" is ${t.size}px`);
    assert.ok(t.box.x >= -0.5 && t.box.y >= -0.5 && t.box.x + t.box.w <= d.vb.w + 0.5 && t.box.y + t.box.h <= d.vb.h + 0.5, `${name}: "${t.s}" outside the picture`);
    for (const s of d.steps) if (s.id !== t.owner) assert.ok(!boxesOverlap(t.box, s.shape, 1), `${name}: "${t.s}" on step ${s.id}`);
  }
  const words = d.texts.filter(t => t.owner !== 'other' || t.s !== d.title);
  for (let a = 0; a < words.length; a++) for (let b = a + 1; b < words.length; b++)
    assert.ok(!boxesOverlap(words[a].box, words[b].box, 1), `${name}: "${words[a].s}" and "${words[b].s}" on top of each other`);
  // edges
  assert.equal(d.edges.length, input.edges.length, `${name}: every edge drawn once`);
  for (const e of d.edges) {
    const want = input.edges[e.i];
    assert.ok(want, `${name}: edge ${e.i} exists in the input`);
    assert.equal(e.from, want.from, `${name}: edge ${e.i} from`); assert.equal(e.to, want.to, `${name}: edge ${e.i} to`);
    assert.ok(e.marker && e.marker.includes('url('), `${name}: edge ${e.i} has an arrowhead`);
    const ss = segs(e.pts);
    assert.ok(ss.length && ss.every(s => horiz(s) || vert(s)), `${name}: edge ${e.i} right angles only`);
    assert.ok(onEdge(e.pts[0], step(e.from).shape), `${name}: edge ${e.i} starts on ${e.from} (${e.pts[0]})`);
    assert.ok(onEdge(e.pts.at(-1), step(e.to).shape), `${name}: edge ${e.i} ends on ${e.to} (${e.pts.at(-1)})`);
    for (const s of ss) {
      for (const st of d.steps) assert.ok(!segThrough(s, st.shape), `${name}: edge ${e.i} through step ${st.id}`);
      for (const t of d.texts) if (t.owner !== `label:${e.i}`) assert.ok(!segThrough(s, t.box, 1), `${name}: edge ${e.i} through "${t.s}"`);
    }
  }
  // two different edges do not run together unless they leave or enter the same step (a shared stem)
  for (let a = 0; a < d.edges.length; a++) for (let b = a + 1; b < d.edges.length; b++) {
    const A = d.edges[a], B = d.edges[b];
    if (A.from === B.from || A.to === B.to) continue;
    for (const s of segs(A.pts)) for (const t of segs(B.pts)) {
      const together = (horiz(s) && horiz(t) && Math.abs(s[0][1] - t[0][1]) < 3 && overlap1(s[0][0], s[1][0], t[0][0], t[1][0]) > 1.5)
        || (vert(s) && vert(t) && Math.abs(s[0][0] - t[0][0]) < 3 && overlap1(s[0][1], s[1][1], t[0][1], t[1][1]) > 1.5);
      assert.ok(!together, `${name}: edges ${A.i} and ${B.i} run together`);
    }
  }
  // labels: each given label once, next to its own line
  input.edges.forEach((e, i) => {
    const ls = d.labels.filter(l => l.i === i);
    if (e.label === undefined) { assert.equal(ls.length, 0, `${name}: edge ${i} has no label`); return; }
    assert.equal(ls.length, 1, `${name}: edge ${i} label once`);
    assert.equal(ls[0].text, e.label.replace(/\s+/g, ''), `${name}: edge ${i} label text`);
    const own = d.edges.find(x => x.i === i);
    assert.ok(Math.min(...segs(own.pts).map(s => distSegBox(s, ls[0].box))) <= 14, `${name}: label "${e.label}" next to its own line`);
    // A label is read as belonging to the nearest line. Ways out of one step share a stem before they split, so the
    // label sits by the piece only its own line uses (after the split), clearly nearer to it than to any sibling's line
    // (design 6: "도착 라벨은 합류 전 자기 토막"; the same holds for ways out).
    nearOwn(name, `label "${e.label}"`, own, ls[0].box, d.edges);
  });
  // A change badge on an edge points at that edge alone: by the piece only its own line uses, not by a stem it shares
  // (design 6: "통로에서 갈라진 뒤 각자의 색·배지로 구분"). A badge inside a loop's arrival label goes with the label.
  for (const b of d.badges.filter(b => b.target.startsWith('edge:') && !b.inLabel)) {
    const own = d.edges.find(x => x.i === +b.target.slice(5));
    nearOwn(name, `badge "${b.text}" of edge ${own.i}`, own, b.box, d.edges);
  }
}

// What a label or badge says about one line must read as that line's: it sits by a piece only that line uses, and
// every other line is clearly further away. A forward line's words need 8px more distance to any other line; a loop's
// arrival label may sit between loops entering one box, so another line that close must wear a different colour
// (colour and label together tell the loops apart, DESIGN.md 흐름도 반복선 구분색).
function nearOwn(name, what, own, box, edges) {
  const others = edges.filter(x => x.i !== own.i);
  const mine = exclusive(own, others);
  const dOwn = Math.min(Infinity, ...mine.map(s => distSegBox(s, box)));
  assert.ok(dOwn <= 14, `${name}: ${what} by the piece only its own line uses (nearest ${dOwn.toFixed(1)}px)`);
  const siblings = others.filter(x => x.from === own.from);
  const dSib = Math.min(Infinity, ...siblings.flatMap(x => segs(x.pts)).map(s => distSegBox(s, box)));
  assert.ok(dSib >= dOwn + 8, `${name}: ${what} ${dOwn.toFixed(1)}px from its own piece but ${dSib.toFixed(1)}px from a sibling way out: reads as the sibling's`);
  for (const o of others) {
    const dO = Math.min(Infinity, ...exclusive(o, [own]).map(s => distSegBox(s, box)));
    if (dO >= dOwn + 8) continue;
    assert.ok(own.kind === 'loop' && o.color !== own.color, `${name}: ${what} ${dOwn.toFixed(1)}px from its own piece but ${dO.toFixed(1)}px from edge ${o.i} (${o.from} -> ${o.to})${o.color === own.color ? ', same colour' : ''}: reads as that line's`);
  }
}

// The pieces of an edge's path that no other given edge runs along (shared stems removed).
function exclusive(edge, others) {
  const out = [];
  for (const s of segs(edge.pts)) {
    const h = horiz(s), k = h ? 0 : 1, fix = s[0][1 - k];
    let pieces = [[Math.min(s[0][k], s[1][k]), Math.max(s[0][k], s[1][k])]];
    for (const o of others) for (const t of segs(o.pts)) {
      if (horiz(t) !== h || Math.abs(t[0][1 - k] - fix) >= 3) continue;
      const [c0, c1] = [Math.min(t[0][k], t[1][k]), Math.max(t[0][k], t[1][k])];
      pieces = pieces.flatMap(([a, b]) => (c1 <= a || c0 >= b) ? [[a, b]] : [[a, Math.max(a, c0)], [Math.min(b, c1), b]].filter(([p, q]) => q - p > 1));
    }
    for (const [a, b] of pieces) out.push(h ? [[a, fix], [b, fix]] : [[fix, a], [fix, b]]);
  }
  return out;
}

// ---- loops (layer 2): edges to an earlier step in the list ----
const LINE = 'rgb(113, 128, 149)', GREEN = 'rgb(46, 125, 79)';   // #718095, new things #2e7d4f
const TRACK = ['rgb(194, 65, 12)', 'rgb(123, 47, 190)', 'rgb(23, 32, 44)'];   // #c2410c #7b2fbe #17202c

export const backward = input => {
  const at = new Map(input.steps.map((s, k) => [s.id, k]));
  return new Set(input.edges.map((e, i) => at.get(e.to) < at.get(e.from) ? i : -1).filter(i => i >= 0));
};

// The rising segment of a loop: its longest vertical segment.
const rise = e => segs(e.pts).filter(vert).sort((a, b) => Math.abs(b[0][1] - b[1][1]) - Math.abs(a[0][1] - a[1][1]))[0];

export function checkLoops(input, d) {
  const name = input.title, loops = backward(input);
  const step = id => d.steps.find(s => s.id === id).shape;
  const leftmost = Math.min(...d.steps.map(s => s.shape.x));
  for (const e of d.edges) {
    if (!loops.has(e.i)) {
      assert.equal(e.kind, 'forward', `${name}: edge ${e.i} is a forward edge`);
      assert.equal(e.color, input.edges[e.i].change === 'new' ? GREEN : LINE, `${name}: forward edge ${e.i} keeps the line colour (green when new)`);
      continue;
    }
    assert.equal(e.kind, 'loop', `${name}: edge ${e.i} (${e.from} -> ${e.to}) is a loop`);
    const src = step(e.from), dst = step(e.to), first = e.pts[0], last = e.pts.at(-1);
    assert.ok(Math.abs(first[0] - src.x) <= 2, `${name}: loop ${e.i} leaves ${e.from} on its left (${first} vs x ${src.x})`);
    // A loop enters from the left. A decision or parallel that also sends a loop out (its left vertex is taken) takes
    // the loop in through its top vertex instead (accepted by the user 2026-11-17).
    const target = input.steps.find(s => s.id === e.to), sendsLoop = d.edges.some(x => loops.has(x.i) && x.from === e.to);
    const top = (target.kind === 'decision' || target.kind === 'parallel') && sendsLoop;
    const into = segs(e.pts).at(-1);
    if (top) assert.ok(Math.abs(last[0] - (dst.x + dst.w / 2)) <= 2 && Math.abs(last[1] - dst.y) <= 2 && vert(into) && into[0][1] < into[1][1], `${name}: loop ${e.i} enters ${e.to} down through its top vertex (${last})`);
    else {
      assert.ok(Math.abs(last[0] - dst.x) <= 2 && last[1] > dst.y && last[1] < dst.y + dst.h, `${name}: loop ${e.i} enters ${e.to} on its left side (${last})`);
      assert.ok(horiz(into) && into[0][0] < into[1][0], `${name}: loop ${e.i} enters going right`);
    }
    const r = rise(e);
    assert.ok(r[0][0] < leftmost, `${name}: loop ${e.i} climbs left of every step (x ${r[0][0]}, leftmost step ${leftmost})`);
    assert.ok(Math.min(r[0][1], r[1][1]) <= last[1] + 0.5 && Math.max(r[0][1], r[1][1]) >= first[1] - 0.5, `${name}: loop ${e.i} climbs from its source row to its target row`);
    assert.ok(input.edges[e.i].change === 'new' ? e.color === GREEN : TRACK.includes(e.color), `${name}: loop ${e.i} has a track colour (green when new), got ${e.color}`);
    assert.equal(e.markerColor, e.color, `${name}: loop ${e.i} arrowhead wears the line colour`);
    const label = d.labels.find(l => l.i === e.i);
    assert.equal(label.color, e.color, `${name}: loop ${e.i} arrival label wears the line colour`);
    // The arrival label stands on the loop's own arrival piece: the last level piece no other line runs along, before
    // the loops into one small shape merge (design 6: "합류 전 자기 가로 토막").
    const arrival = exclusive(e, d.edges.filter(x => x.i !== e.i)).filter(horiz).at(-1);
    assert.ok(arrival, `${name}: loop ${e.i} has a level piece of its own before it enters ${e.to}`);
    const y = arrival[0][1], [ax0, ax1] = [Math.min(arrival[0][0], arrival[1][0]), Math.max(arrival[0][0], arrival[1][0])];
    assert.ok(label.box.y + label.box.h <= y + 1 && y - (label.box.y + label.box.h) <= 10 && label.box.x < ax1 && label.box.x + label.box.w > ax0,
      `${name}: loop ${e.i} label stands on its own arrival piece (label ${JSON.stringify(label.box)}, piece y ${y} x ${ax0}..${ax1})`);
    assert.ok(label.box.x >= r[0][0] - 1 && label.box.x + label.box.w <= (top ? dst.x + dst.w / 2 : dst.x) + 1, `${name}: loop ${e.i} label between the gutter and ${e.to}`);
  }
  // tracks: the longer of two overlapping loops runs outside (further left); colours follow track order, inner first.
  const L = d.edges.filter(e => loops.has(e.i)).map(e => { const r = rise(e); return { e, x: r[0][0], y0: Math.min(r[0][1], r[1][1]), y1: Math.max(r[0][1], r[1][1]) }; });
  for (const a of L) for (const b of L) {
    if (a === b || a.e.from === b.e.from && Math.abs(a.x - b.x) < 0.5) continue;
    const overlap = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    if (overlap <= 1) continue;
    assert.ok(Math.abs(a.x - b.x) >= 8, `${name}: loops ${a.e.i} and ${b.e.i} overlap in height but share a track`);
    if (a.y1 - a.y0 > b.y1 - b.y0 + 1) assert.ok(a.x < b.x, `${name}: loop ${a.e.i} is longer than ${b.e.i} so it runs outside`);
  }
  // The left side is for loops (design 5): a forward way out never shares a stem with a loop, or a grey line seems to
  // split off a coloured one.
  for (const f of d.edges.filter(e => !loops.has(e.i))) for (const l of d.edges.filter(e => loops.has(e.i))) {
    if (f.to === l.to && vert(segs(l.pts).at(-1))) continue;   // both come down into the top vertex of one step
    for (const s of segs(f.pts)) for (const t of segs(l.pts)) {
      const together = (horiz(s) && horiz(t) && Math.abs(s[0][1] - t[0][1]) < 3 && Math.min(Math.max(s[0][0], s[1][0]), Math.max(t[0][0], t[1][0])) - Math.max(Math.min(s[0][0], s[1][0]), Math.min(t[0][0], t[1][0])) > 1.5)
        || (vert(s) && vert(t) && Math.abs(s[0][0] - t[0][0]) < 3 && Math.min(Math.max(s[0][1], s[1][1]), Math.max(t[0][1], t[1][1])) - Math.max(Math.min(s[0][1], s[1][1]), Math.min(t[0][1], t[1][1])) > 1.5);
      assert.ok(!together, `${name}: forward edge ${f.i} runs along loop ${l.i}`);
    }
  }
  const xs = [...new Set(L.map(l => Math.round(l.x)))].sort((p, q) => q - p);
  for (const l of L.filter(l => input.edges[l.e.i].change !== 'new')) assert.equal(l.e.color, TRACK[xs.indexOf(Math.round(l.x)) % 3], `${name}: loop ${l.e.i} colour follows its track (track ${xs.indexOf(Math.round(l.x))})`);
  return L;
}

