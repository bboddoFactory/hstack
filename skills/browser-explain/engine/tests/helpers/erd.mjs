// Shared by the ERD behaviour tests: draw an input through the CLI, read the SVG back in Chrome (screen coordinates),
// and the geometry checks every layer keeps (ends on the right row and side, right angles, no line through a table,
// no two relations running together, labels owned by their own line).
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';
import { clean, json, run, sandbox } from './component.mjs';

const cases = resolve(import.meta.dirname, '../fixtures/erd-cases');
export const load = async name => JSON.parse(await readFile(join(cases, `${name}.json`), 'utf8'));

export async function draw(input, extra = [], env = {}, keep) {
  let out;
  await sandbox(async (dir, temp) => {
    const source = join(dir, 'in.json'), output = join(dir, 'out.svg');
    await writeFile(source, JSON.stringify(input));
    if (keep !== undefined) await writeFile(output, keep);
    const result = await run(source, output, temp, extra.map(a => a.replace('$DIR', dir)), env);
    out = { result, svg: await readFile(output, 'utf8').catch(() => null), log: await readFile(join(dir, 'engine.log'), 'utf8').catch(() => null) };
    await clean(temp);
  });
  return out;
}

export const refused = (result, target) => {
  assert.notEqual(result.code, 0, `${target}: should be refused`);
  const body = json(result);
  assert.equal(body.error.code, 'INVALID_INPUT', `${target}: ${JSON.stringify(body)}`);
  assert.equal(body.error.target, target);
};

// Everything read from the rendered SVG in screen coordinates (transforms applied).
export const READ = `
  const svg = document.documentElement;
  const toRoot = (el, x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = y; const m = svg.getScreenCTM().inverse().multiply(el.getScreenCTM()); const q = p.matrixTransform(m); return [q.x, q.y]; };
  const rbox = el => { const b = el.getBBox(); const [x0, y0] = toRoot(el, b.x, b.y), [x1, y1] = toRoot(el, b.x + b.width, b.y + b.height); return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }; };
  const all = (sel, root = document) => [...root.querySelectorAll(sel)];
  const attr = (el, k) => el?.getAttribute(k) ?? null;
  const points = el => { const n = el.getTotalLength(); const segs = el.pathSegList; const out = []; const d = attr(el, 'd');
    // Parse absolute M/L/H/V only (orthogonal polylines).
    let x = 0, y = 0; for (const [, c, rest] of d.matchAll(/([MLHV])([^MLHVZ]*)/g)) { const v = rest.trim().split(/[\\s,]+/).filter(Boolean).map(Number);
      if (c === 'H') { for (const a of v) { x = a; out.push(toRoot(el, x, y)); } } else if (c === 'V') { for (const a of v) { y = a; out.push(toRoot(el, x, y)); } }
      else for (let i = 0; i < v.length; i += 2) { x = v[i]; y = v[i + 1]; out.push(toRoot(el, x, y)); } }
    return out; };
  const commands = el => [...attr(el, 'd').matchAll(/[A-Za-z]/g)].map(m => m[0]);
  return {
    tables: all('g[data-table-id]').map(g => { const r = g.querySelector('rect[data-table-box]'), n = g.querySelector('[data-table-name]'), cs = getComputedStyle(r);
      return { id: attr(g, 'data-table-id'), box: rbox(r), stroke: cs.stroke, strokeWidth: parseFloat(cs.strokeWidth), dash: cs.strokeDasharray,
        name: { fill: getComputedStyle(n).fill, strike: getComputedStyle(n).textDecorationLine.includes('line-through') },
        texts: all('text', g).map(t => ({ s: t.textContent, box: rbox(t), size: parseFloat(getComputedStyle(t).fontSize) })),
        rows: all('g[data-column]', g).map(c => { const cn = c.querySelector('[data-column-name]');
          return { key: attr(c, 'data-column'), box: rbox(c), band: c.querySelector('[data-change-band]') ? { box: rbox(c.querySelector('[data-change-band]')), fill: getComputedStyle(c.querySelector('[data-change-band]')).fill } : null,
            name: { fill: getComputedStyle(cn).fill, strike: getComputedStyle(cn).textDecorationLine.includes('line-through') },
            texts: all('text', c).filter(t => !t.closest('[data-change-badge]')).map(t => ({ s: t.textContent, box: rbox(t) })) }; }) }; }),
    badges: all('[data-change-badge]').map(g => ({ target: attr(g, 'data-change-badge'), text: g.textContent.trim(), box: rbox(g), size: Math.min(...all('text', g).map(t => parseFloat(getComputedStyle(t).fontSize))) })),
    lines: all('path[data-relation]').map(p => { const cs = getComputedStyle(p); let o = 1; for (let e = p; e && e !== svg; e = e.parentElement) o *= parseFloat(getComputedStyle(e).opacity) * parseFloat(getComputedStyle(e).strokeOpacity ?? 1);
      return { rel: attr(p, 'data-relation'), pts: points(p), cmds: commands(p), sw: parseFloat(cs.strokeWidth), dash: attr(p, 'stroke-dasharray'), color: cs.stroke, opacity: o }; }),
    trunks: all('path[data-trunk]').map(p => ({ rels: attr(p, 'data-relations').split(' '), pts: points(p) })),
    ends: all('g[data-end-symbol]').map(g => ({ rels: attr(g, 'data-relations').split(' '), end: attr(g, 'data-end'), count: attr(g, 'data-count'),
      port: attr(g, 'data-port').split(',').map(Number), circle: !!g.querySelector('circle'), foot: !!g.querySelector('[data-foot]'), box: rbox(g) })),
    labels: all('[data-relation-label]').map(g => ({ rel: attr(g, 'data-relation-label'), text: g.textContent.replace(/\\s+/g, ''), box: rbox(g),
      size: Math.min(...all('text', g).map(t => parseFloat(getComputedStyle(t).fontSize))) })),
    title: (() => { const t = document.querySelector('svg > text'); return t ? rbox(t) : null; })(),
    legend: all('[data-legend-item]').map(e => ({ item: attr(e, 'data-legend-item'), text: e.textContent.replace(/\\s+/g, ' ').trim() })),
    vb: { w: svg.viewBox.baseVal.width, h: svg.viewBox.baseVal.height },
  };`;

export async function read(svg) {
  let out;
  await sandbox(async dir => {
    const file = join(dir, 'look.svg');
    await writeFile(file, svg);
    const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: join(dir, 'audit') });
    try { const page = await browser.newPage(); await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]); await page.goto(pathToFileURL(file).href); await page.evaluate(() => document.fonts.ready); out = await page.evaluate(new Function(READ)); }
    finally { await browser.close(); }
  });
  return out;
}

export async function drawn(name, mutate) {
  const input = await load(name); if (mutate) mutate(input);
  const { result, svg } = await draw(input);
  assert.equal(result.code, 0, `${name}: ${result.stdout}${result.stderr}`);
  return { input, d: await read(svg), svg };
}

// ---- geometry helpers (test side) ----
export const segs = pts => pts.slice(1).map((p, i) => [pts[i], p]);
export const horiz = ([a, b]) => Math.abs(a[1] - b[1]) < 0.5;
export const vert = ([a, b]) => Math.abs(a[0] - b[0]) < 0.5;
export const near = (a, b, t = 1.5) => Math.abs(a - b) <= t;
export const overlap1 = (a0, a1, b0, b1) => Math.min(Math.max(a0, a1), Math.max(b0, b1)) - Math.max(Math.min(a0, a1), Math.min(b0, b1));
export const inside = (p, b, pad = 0) => p[0] > b.x + pad && p[0] < b.x + b.w - pad && p[1] > b.y + pad && p[1] < b.y + b.h - pad;
export const segCrossesBox = ([a, b], box) => {
  // strictly through the interior of the box
  if (horiz([a, b])) return a[1] > box.y + 0.5 && a[1] < box.y + box.h - 0.5 && overlap1(a[0], b[0], box.x, box.x + box.w) > 0.5;
  return a[0] > box.x + 0.5 && a[0] < box.x + box.w - 0.5 && overlap1(a[1], b[1], box.y, box.y + box.h) > 0.5;
};
export const endOf = (d, rel, which) => d.ends.find(e => e.end === which && e.rels.includes(rel));
export const rowOf = (d, table, column) => d.tables.find(t => t.id === table).rows.find(r => r.key === `${table}.${column}`);
export const tableOf = (d, id) => d.tables.find(t => t.id === id);

export function checkPort(d, rel, which, end) {
  const e = endOf(d, rel, which);
  assert.ok(e, `${rel} ${which}: an end symbol`);
  assert.equal(e.count, end.count, `${rel} ${which}: count`);
  assert.equal(e.circle, end.count.startsWith('0'), `${rel} ${which}: a circle means the minimum is 0`);
  assert.equal(e.foot, end.count.endsWith('*'), `${rel} ${which}: a crow's foot means many`);
  const t = tableOf(d, end.table);
  assert.ok(near(e.port[0], t.box.x) || near(e.port[0], t.box.x + t.box.w), `${rel} ${which}: on the left or right side of ${end.table}, port ${e.port}`);
  if (end.column) {
    const r = rowOf(d, end.table, end.column);
    assert.ok(e.port[1] > r.box.y && e.port[1] < r.box.y + r.box.h, `${rel} ${which}: enters the ${end.table}.${end.column} row (port y ${e.port[1]}, row ${r.box.y}..${r.box.y + r.box.h})`);
  } else {
    // A table without columns: on its side, inside its height; in the middle when it is the only end symbol on that side.
    assert.ok(e.port[1] > t.box.y && e.port[1] < t.box.y + t.box.h, `${rel} ${which}: within the side of ${end.table}`);
    const sameSide = d.ends.filter(o => near(o.port[0], e.port[0]) && o.port[1] > t.box.y && o.port[1] < t.box.y + t.box.h);
    if (sameSide.length === 1) assert.ok(near(e.port[1], t.box.y + t.box.h / 2, 2), `${rel} ${which}: alone on its side, so in the middle`);
    // Places on a side are 30px bands like column rows: the whole mark stays well inside the box, away from its corners.
    assert.ok(e.box.y >= t.box.y + 4 && e.box.y + e.box.h <= t.box.y + t.box.h - 4, `${rel} ${which}: end mark ${JSON.stringify(e.box)} reaches the corner of ${end.table} ${JSON.stringify(t.box)}`);
  }
}

// Every drawn line: each relation's own path, plus the merged entries (trunks) shared by several relations.
export const paths = d => [...d.lines.map(l => ({ id: l.rel, rels: [l.rel], pts: l.pts })), ...d.trunks.map((t, i) => ({ id: `trunk ${i} (${t.rels.join(' ')})`, rels: t.rels, pts: t.pts }))];
const shareRel = (A, B) => A.rels.some(r => B.rels.includes(r));
export const GAP = 8;   // two different lines closer than this read as one line
export const LINEUP = 60;   // two different lines on one row need at least this break between them

// Follow a relation's own path and the trunks it belongs to: both end symbols must be reached.
function connected(d, rel) {
  const own = paths(d).filter(P => P.rels.includes(rel)).flatMap(P => segs(P.pts));
  const onSeg = (p, [a, b]) => (horiz([a, b]) && Math.abs(p[1] - a[1]) <= 1.5 && p[0] >= Math.min(a[0], b[0]) - 1.5 && p[0] <= Math.max(a[0], b[0]) + 1.5)
    || (vert([a, b]) && Math.abs(p[0] - a[0]) <= 1.5 && p[1] >= Math.min(a[1], b[1]) - 1.5 && p[1] <= Math.max(a[1], b[1]) + 1.5);
  const touch = (s, t) => s.some(p => onSeg(p, t)) || t.some(p => onSeg(p, s));
  const start = endOf(d, rel, 'from'), goal = endOf(d, rel, 'to');
  if (!start || !goal || !own.length) return false;
  const seen = new Set(own.map((s, i) => onSeg(start.port, s) ? i : -1).filter(i => i >= 0)), todo = [...seen];
  while (todo.length) { const i = todo.pop(); own.forEach((t, j) => { if (!seen.has(j) && touch(own[i], t)) { seen.add(j); todo.push(j); } }); }
  return [...seen].some(i => onSeg(goal.port, own[i]));
}

export function checkLines(name, d, input) {
  for (const l of d.lines) {
    assert.ok(l.cmds.every(c => 'MLHV'.includes(c)), `${name} ${l.rel}: absolute straight segments only (${l.cmds.join('')})`);
    for (const s of segs(l.pts)) assert.ok(horiz(s) || vert(s), `${name} ${l.rel}: right angles only`);
    assert.equal(l.dash, null, `${name} ${l.rel}: ERD lines are never dashed`);
  }
  const all = paths(d);
  for (const P of all) for (const t of d.tables) for (const s of segs(P.pts)) assert.ok(!segCrossesBox(s, t.box), `${name} ${P.id} runs through table ${t.id}`);
  // Two lines that belong to different relations never share or run alongside each other closer than GAP.
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const A = all[i], B = all[j];
    if (shareRel(A, B)) continue;
    for (const a of segs(A.pts)) for (const b of segs(B.pts)) {
      if (horiz(a) && horiz(b) && Math.abs(a[0][1] - b[0][1]) < GAP) assert.ok(overlap1(a[0][0], a[1][0], b[0][0], b[1][0]) <= 0.5, `${name}: ${A.id} and ${B.id} run together horizontally at y≈${a[0][1]} (${Math.abs(a[0][1] - b[0][1]).toFixed(1)}px apart)`);
      if (vert(a) && vert(b) && Math.abs(a[0][0] - b[0][0]) < GAP) assert.ok(overlap1(a[0][1], a[1][1], b[0][1], b[1][1]) <= 0.5, `${name}: ${A.id} and ${B.id} run together vertically at x≈${a[0][0]} (${Math.abs(a[0][0] - b[0][0]).toFixed(1)}px apart)`);
      // Nor do they line up end to end on one row with a short break: the eye reads one line from the left table to the
      // right one (a column joined to the wrong table). Seen with breaks of 12–48px; LINEUP is the shortest break allowed.
      if (horiz(a) && horiz(b) && Math.abs(a[0][1] - b[0][1]) < GAP) assert.ok(-overlap1(a[0][0], a[1][0], b[0][0], b[1][0]) >= LINEUP, `${name}: ${A.id} and ${B.id} line up on one row at y≈${a[0][1]} with only ${(-overlap1(a[0][0], a[1][0], b[0][0], b[1][0])).toFixed(0)}px between them`);
    }
  }
  for (const [i, r] of input.relations.entries()) {
    const rel = `relations[${i}]`;
    checkPort(d, rel, 'from', r.from); checkPort(d, rel, 'to', r.to);
    assert.ok(connected(d, rel), `${name} ${rel}: its line (with any shared entry) runs from one end mark to the other`);
  }
  for (const e of d.ends) assert.ok(e.box.x >= 0 && e.box.x + e.box.w <= d.vb.w && e.box.y >= 0 && e.box.y + e.box.h <= d.vb.h, `${name}: end symbol outside the canvas`);
  // The title stays clear: no table, line, end mark, name or badge over it.
  if (d.title) {
    const T = d.title, apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
    for (const t of d.tables) assert.ok(apart(T, t.box), `${name}: table ${t.id} covers the title`);
    for (const x of [...d.ends, ...d.labels, ...(d.badges || [])]) assert.ok(apart(T, x.box), `${name}: something covers the title ${JSON.stringify(x.box)}`);
    for (const P of all) for (const [a, b] of segs(P.pts)) assert.ok(apart(T, { x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]) || 0.1, h: Math.abs(a[1] - b[1]) || 0.1 }), `${name}: ${P.id} crosses the title`);
  }
}

// Line crossings, trunks included; two lines of the same relation (its path and its trunk) do not count.
export function crossings(d) {
  const all = paths(d);
  let n = 0;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    if (shareRel(all[i], all[j])) continue;
    for (const a of segs(all[i].pts)) for (const b of segs(all[j].pts)) {
      const [h, v] = horiz(a) && vert(b) ? [a, b] : vert(a) && horiz(b) ? [b, a] : [null, null];
      if (!h) continue;
      const x = v[0][0], y = h[0][1];
      if (x > Math.min(h[0][0], h[1][0]) + 0.5 && x < Math.max(h[0][0], h[1][0]) - 0.5 && y > Math.min(v[0][1], v[1][1]) + 0.5 && y < Math.max(v[0][1], v[1][1]) - 0.5) n++;
    }
  }
  return n;
}


// A label sits on a horizontal run of its own line (the line passes behind it), touches no other relation's line,
// no table, no end mark, no other label, and stays readable and inside the drawing.
export function checkLabels(name, d, input) {
  const want = input.relations.map((r, i) => [`relations[${i}]`, r.label]).filter(([, l]) => l !== undefined);
  assert.deepEqual(d.labels.map(l => l.rel).sort(), want.map(([r]) => r).sort(), `${name}: one label per named relation`);
  const hit = (b, s, pad = 1) => {
    const [a, c] = s; const x0 = Math.min(a[0], c[0]) - pad, x1 = Math.max(a[0], c[0]) + pad, y0 = Math.min(a[1], c[1]) - pad, y1 = Math.max(a[1], c[1]) + pad;
    return x0 < b.x + b.w && x1 > b.x && y0 < b.y + b.h && y1 > b.y;
  };
  const apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
  for (const l of d.labels) {
    const label = want.find(([r]) => r === l.rel)[1];
    assert.equal(l.text, label.replace(/\s+/g, ''), `${name} ${l.rel}: the whole name, as given`);
    assert.ok(l.size >= 13, `${name} ${l.rel}: ${l.size}px`);
    const cy = l.box.y + l.box.h / 2;
    const own = d.lines.find(x => x.rel === l.rel);
    const ownSegs = segs(own.pts);
    const carrier = ownSegs.find(s => horiz(s) && Math.abs(s[0][1] - cy) <= 1.5 && Math.min(s[0][0], s[1][0]) <= l.box.x && Math.max(s[0][0], s[1][0]) >= l.box.x + l.box.w);
    assert.ok(carrier, `${name} ${l.rel}: sits on a horizontal run of its own line (label ${JSON.stringify(l.box)})`);
    // Its own line runs behind it only along that one run: no bend of its own line hides under the name.
    for (const s of ownSegs) if (s !== carrier) assert.ok(!hit(l.box, s, 2), `${name} ${l.rel}: its name covers a bend of its own line`);
    for (const other of paths(d).filter(P => !P.rels.includes(l.rel))) for (const s of segs(other.pts))
      assert.ok(!hit(l.box, s), `${name} ${l.rel}: its name touches the line of ${other.id}`);
    for (const t of d.tables) assert.ok(apart(l.box, t.box), `${name} ${l.rel}: name over table ${t.id}`);
    for (const e of d.ends) assert.ok(apart(l.box, e.box), `${name} ${l.rel}: name over an end mark`);
    for (const o of d.labels) if (o !== l) assert.ok(apart(l.box, o.box), `${name}: names of ${l.rel} and ${o.rel} overlap`);
    assert.ok(l.box.x >= 0 && l.box.y >= 0 && l.box.x + l.box.w <= d.vb.w && l.box.y + l.box.h <= d.vb.h, `${name} ${l.rel}: name outside the canvas`);
  }
}
