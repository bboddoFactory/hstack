// Shared by the state-machine behaviour tests: draw an input through the CLI and read the SVG back in Chrome
// (root coordinates, transforms applied). The SVG contract the tests read:
//   svg[data-page-flow]                      the viewer shows it as page flow
//   svg > title                              the input title (the accessible name; nothing draws it, there is no frame)
//   circle[data-initial], path[data-initial-arrow]   the start dot and its arrow into the initial state
//   g[data-state=id] > rect[data-state-box], [data-state-name], [data-state-value], text[data-state-description]×lines
//   path[data-transition=i][data-from][data-to][data-head="x,y"]   one path per input transition i; data-head is
//                                            where the arrowhead's tip is drawn
//   g[data-transition-label=i] > [data-part=sender|event|guard|action]
//   g[data-final=i] > circle×2   the final state (bullseye) that transition i (final: true) ends in
//   g[data-change-badge="states[i]"|"transitions[i]"] > rect + text   change badge (새로·바뀜·없어짐) for that input item
//   g[data-undecided-badge="states[i]"|"transitions[i]"] > rect + text   the "미정" pill for that input item
//   text[data-undecided-reason="states[i]"|"transitions[i]"]          its reason, one line
//   defs [data-legend] symbol[data-legend-item]
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';
import { clean, json, run, sandbox } from './component.mjs';

const cases = resolve(import.meta.dirname, '../fixtures/state-cases');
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

export const refused = (result, target, code = 'INVALID_INPUT') => {
  assert.notEqual(result.code, 0, `${target}: should be refused`);
  const body = json(result);
  assert.equal(body.error.code, code, `${target}: ${JSON.stringify(body)}`);
  assert.equal(body.error.target, target, JSON.stringify(body));
};

export const READ = `
  const svg = document.documentElement;
  const toRoot = (el, x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = y; const m = svg.getScreenCTM().inverse().multiply(el.getScreenCTM()); const q = p.matrixTransform(m); return [q.x, q.y]; };
  const rbox = el => { const b = el.getBBox(); const [x0, y0] = toRoot(el, b.x, b.y), [x1, y1] = toRoot(el, b.x + b.width, b.y + b.height); return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) }; };
  const all = (sel, root = document) => [...root.querySelectorAll(sel)];
  const attr = (el, k) => el?.getAttribute(k) ?? null;
  const drawn = el => !el.closest('defs');
  const points = el => { const d = attr(el, 'd'); const out = []; let x = 0, y = 0;
    for (const [, c, rest] of d.matchAll(/([MLHV])([^MLHVZ]*)/g)) { const v = rest.trim().split(/[\\s,]+/).filter(Boolean).map(Number);
      if (c === 'H') { for (const a of v) { x = a; out.push(toRoot(el, x, y)); } } else if (c === 'V') { for (const a of v) { y = a; out.push(toRoot(el, x, y)); } }
      else for (let i = 0; i < v.length; i += 2) { x = v[i]; y = v[i + 1]; out.push(toRoot(el, x, y)); } }
    return out; };
  const commands = el => [...attr(el, 'd').matchAll(/[A-Za-z]/g)].map(m => m[0]);
  const head = el => { const v = attr(el, 'data-head'); if (!v) return null; const [x, y] = v.split(',').map(Number); return toRoot(el, x, y); };
  return {
    pageFlow: svg.hasAttribute('data-page-flow'),
    vb: { w: svg.viewBox.baseVal.width, h: svg.viewBox.baseVal.height },
    // The picture's own area (its viewBox); kept under the old name so the "inside the picture" checks read the same.
    frame: { x: 0, y: 0, w: svg.viewBox.baseVal.width, h: svg.viewBox.baseVal.height },
    drawnFrame: !!document.querySelector('[data-frame], [data-frame-tag], [data-frame-kind]'),
    title: svg.querySelector(':scope > title')?.textContent ?? null,
    initial: (() => { const c = document.querySelector('circle[data-initial]'), a = document.querySelector('path[data-initial-arrow]');
      return c ? { dot: rbox(c), arrow: a ? { pts: points(a), head: head(a), to: attr(a, 'data-to') } : null } : null; })(),
    states: all('g[data-state]').filter(drawn).map(g => { const r = g.querySelector('rect[data-state-box]');
      return { id: attr(g, 'data-state'), box: rbox(r), rx: parseFloat(attr(r, 'rx')), name: g.querySelector('[data-state-name]')?.textContent.trim() ?? null,
        value: g.querySelector('[data-state-value]')?.textContent.trim() ?? null,
        valueFont: g.querySelector('[data-state-value]') ? getComputedStyle(g.querySelector('[data-state-value]')).fontFamily : null,
        nameBox: g.querySelector('[data-state-name]') ? rbox(g.querySelector('[data-state-name]')) : null,
        valueBox: g.querySelector('[data-state-value]') ? rbox(g.querySelector('[data-state-value]')) : null,
        description: all('[data-state-description]', g).map(t => ({ s: t.textContent.trim(), box: rbox(t), size: parseFloat(getComputedStyle(t).fontSize), weight: getComputedStyle(t).fontWeight })) }; }),
    lines: all('path[data-transition]').filter(drawn).map(p => { const cs = getComputedStyle(p);
      return { t: attr(p, 'data-transition'), from: attr(p, 'data-from'), to: attr(p, 'data-to'), pts: points(p), cmds: commands(p), head: head(p),
        markerEnd: cs.markerEnd, markerStart: cs.markerStart, sw: parseFloat(cs.strokeWidth), dash: attr(p, 'stroke-dasharray') }; }),
    labels: all('[data-transition-label]').filter(drawn).map(g => ({ t: attr(g, 'data-transition-label'), box: rbox(g),
      textBox: (() => { const ps = all('[data-part]', g).map(rbox); if (!ps.length) return null; const x = Math.min(...ps.map(b => b.x)), y = Math.min(...ps.map(b => b.y));
        return { x, y, w: Math.max(...ps.map(b => b.x + b.w)) - x, h: Math.max(...ps.map(b => b.y + b.h)) - y }; })(),
      parts: all('[data-part]', g).map(p => [attr(p, 'data-part'), p.textContent.trim()]),
      text: g.textContent.replace(/\\s+/g, ' ').trim() })),
    finals: all('g[data-final]').filter(drawn).map(g => ({ t: attr(g, 'data-final'), box: rbox(g), circles: all('circle', g).map(c => ({ r: parseFloat(attr(c, 'r')), fill: getComputedStyle(c).fill, stroke: getComputedStyle(c).stroke })) })),
    badges: all('[data-change-badge]').filter(drawn).map(g => { const r = g.querySelector('rect'), t = g.querySelector('text');
      return { target: attr(g, 'data-change-badge'), text: g.textContent.trim(), box: rbox(g), fill: getComputedStyle(r).fill, stroke: getComputedStyle(r).stroke, ink: getComputedStyle(t).fill, size: parseFloat(getComputedStyle(t).fontSize) }; }),
    pills: all('[data-undecided-badge]').filter(drawn).map(g => { const t = g.querySelector('text');
      return { target: attr(g, 'data-undecided-badge'), text: g.textContent.trim(), box: rbox(g), size: t ? parseFloat(getComputedStyle(t).fontSize) : null }; }),
    reasons: all('[data-undecided-reason]').filter(drawn).map(t => ({ target: attr(t, 'data-undecided-reason'), s: t.textContent.trim(), box: rbox(t), size: parseFloat(getComputedStyle(t).fontSize) })),
    marks: {
      states: all('g[data-state]').filter(drawn).map(g => { const r = g.querySelector('rect[data-state-box]'), n = g.querySelector('[data-state-name]'), cs = getComputedStyle(r);
        return { id: attr(g, 'data-state'), stroke: cs.stroke, sw: parseFloat(cs.strokeWidth), dash: cs.strokeDasharray, nameInk: getComputedStyle(n).fill, nameDeco: getComputedStyle(n).textDecorationLine, opacity: parseFloat(getComputedStyle(g).opacity) }; }),
      lines: all('path[data-transition]').filter(drawn).map(p => { const cs = getComputedStyle(p), id = (cs.markerEnd.match(/#([^"')]+)/) || [])[1], m = id && document.getElementById(id);
        return { t: attr(p, 'data-transition'), stroke: cs.stroke, opacity: parseFloat(cs.opacity), head: m ? getComputedStyle(m.querySelector('path, polygon')).fill : null }; }),
      parts: all('[data-transition-label]').filter(drawn).map(g => ({ t: attr(g, 'data-transition-label'), ink: all('[data-part]', g).map(p => getComputedStyle(p).fill), deco: all('[data-part]', g).map(p => getComputedStyle(p).textDecorationLine) })),
      initial: (() => { const a = document.querySelector('path[data-initial-arrow]'), c = document.querySelector('circle[data-initial]'); return a ? { arrow: parseFloat(getComputedStyle(a).opacity), dot: parseFloat(getComputedStyle(c).opacity) } : null; })(),
    },
    texts: all('text').filter(drawn).map(t => ({ s: t.textContent, box: rbox(t), size: parseFloat(getComputedStyle(t).fontSize) })),
    legendDrawn: all('[data-legend], [data-legend-item]').filter(drawn).length,
    legend: all('defs [data-legend] symbol[data-legend-item]').map(e => ({ item: attr(e, 'data-legend-item'), text: e.textContent.replace(/\\s+/g, ' ').trim(), viewBox: attr(e, 'viewBox') })),
  };`;

export async function read(svg) {
  let out;
  await sandbox(async dir => {
    const file = join(dir, 'look.svg');
    await writeFile(file, svg);
    const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: join(dir, 'audit') });
    try { const page = await browser.newPage(); await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);   // the values asserted are the light ones
      await page.goto(pathToFileURL(file).href); await page.evaluate(() => document.fonts.ready); out = await page.evaluate(new Function(READ)); }
    finally { await browser.close(); }
  });
  return out;
}

// Geometry helpers on what read() returns.
export const inside = (p, b, pad = 0) => p[0] > b.x + pad && p[0] < b.x + b.w - pad && p[1] > b.y + pad && p[1] < b.y + b.h - pad;
export const onEdge = (p, b, tol = 2) => p[0] >= b.x - tol && p[0] <= b.x + b.w + tol && p[1] >= b.y - tol && p[1] <= b.y + b.h + tol && !inside(p, b, tol);
export const overlap = (a, b, pad = 0) => a.x < b.x + b.w - pad && b.x < a.x + a.w - pad && a.y < b.y + b.h - pad && b.y < a.y + a.h - pad;
export const segments = pts => pts.slice(1).map((b, i) => [pts[i], b]).filter(([a, b]) => a[0] !== b[0] || a[1] !== b[1]);
// Does an axis-parallel segment cross the inside of box b (more than touching its edge)?
export const crosses = ([a, b], box, pad = 1) => {
  const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
  return x0 < box.x + box.w - pad && x1 > box.x + pad && y0 < box.y + box.h - pad && y1 > box.y + pad;
};
// The visible label text for a transition, built from the input (the part order and the [ ] and / the engine adds).
export const labelText = t => [t.sender && `${t.sender} ›`, t.event, t.guard && `[${t.guard}]`, t.action && `/ ${t.action}`].filter(Boolean).join(' ');
