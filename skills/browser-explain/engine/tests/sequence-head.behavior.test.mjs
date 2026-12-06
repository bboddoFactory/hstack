// A sequence drawing is read top to bottom in the page; the viewer keeps the participant row stuck to the top of the
// window while the drawing passes (user, 2026-11-15: "스티키한 게 깔끔하다"). The viewer cannot measure the SVG text
// itself before it is shown, so the engine says where the participant row is: data-head-top / data-head-bottom on the
// root <svg>, in viewBox units. The band holds every participant (box, person figure, change badge drawn across the box
// edge) whole: its edges cut nothing in half except the lifelines leaving it, and the title stays above it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';
import { draw } from './helpers/erd.mjs';
import { sandbox } from './helpers/component.mjs';

const fixtures = resolve(import.meta.dirname, 'fixtures');
const json = async path => JSON.parse(await readFile(join(fixtures, path), 'utf8'));
const SLACK = 8;   // the band may keep a little air around the participants, no more

const READ = `
  const svg = document.documentElement, vb = svg.viewBox.baseVal;
  const box = e => { const b = e.getBBox(), m = e.getCTM(); const x = m ? m.a * b.x + m.c * b.y + m.e : b.x, y = m ? m.b * b.x + m.d * b.y + m.f : b.y; return { x, y, w: b.width, h: b.height }; };
  const people = [...svg.querySelectorAll('g[data-participant-id]')].map(g => ({ id: g.getAttribute('data-participant-id'), ...box(g) }));
  const others = [];
  for (const e of svg.querySelectorAll('text, rect, path, line, polyline, polygon, circle, ellipse, use, image')) {
    if (e.closest('defs') || e.closest('g[data-participant-id]') || e.closest('marker')) continue;
    const b = box(e); if (!b.w && !b.h) continue;
    others.push({ tag: e.tagName, text: e.textContent.trim().slice(0, 30), ...b });
  }
  const title = svg.querySelector('title')?.textContent.trim();
  const titleText = [...svg.querySelectorAll('text')].find(t => !t.closest('defs') && t.textContent.trim() === title);
  return { titleBox: titleText ? box(titleText) : null, top: svg.getAttribute('data-head-top'), bottom: svg.getAttribute('data-head-bottom'), w: vb.width, h: vb.height, people, others };
`;

async function inChrome(svg) {
  let out;
  await sandbox(async dir => {
    const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: join(dir, 'chrome') });
    try {
      const file = join(dir, 'look.svg');
      await writeFile(file, svg);
      const page = await browser.newPage();
      await page.goto(pathToFileURL(file).href);
      await page.evaluate(() => document.fonts.ready);
      out = await page.evaluate(new Function(READ));
    } finally { await browser.close(); }
  });
  return out;
}

const cases = { 'sequence-macmic': () => json('sequence-macmic.json') };
for (const name of await readdir(join(fixtures, 'sequence-cases'))) cases[name.replace('.json', '')] = () => json(join('sequence-cases', name));

for (const [name, input] of Object.entries(cases)) {
  test(`${name}: the root <svg> says where the participant row is, and the row holds the participants and nothing else`, async () => {
    const { result, svg } = await draw(await input());
    assert.equal(result.code, 0, `${name}: ${result.stdout}${result.stderr}`);
    const d = await inChrome(svg);
    assert.match(d.top ?? '', /^\d+(\.\d+)?$/, `${name}: data-head-top is a number, got ${d.top}`);
    assert.match(d.bottom ?? '', /^\d+(\.\d+)?$/, `${name}: data-head-bottom is a number, got ${d.bottom}`);
    const top = Number(d.top), bottom = Number(d.bottom);
    assert.ok(top >= 0 && top < bottom && bottom <= d.h, `${name}: 0 <= ${top} < ${bottom} <= ${d.h}`);
    assert.ok(d.people.length >= 2, `${name}: participants found`);

    for (const p of d.people) assert.ok(p.y >= top - 0.5 && p.y + p.h <= bottom + 0.5, `${name} ${p.id}: inside the row ${top}..${bottom}, got ${p.y}..${p.y + p.h}`);

    // The row's edges cut nothing in half; only lifelines (thin vertical lines) and the page background run through.
    const through = o => (o.w <= 3 && o.h > 0) || (o.tag === 'rect' && Math.abs(o.w - d.w) < 1 && Math.abs(o.h - d.h) < 1);
    const cut = d.others.filter(o => !through(o) && o.y < bottom - 0.5 && o.y + o.h > top + 0.5 && (o.y < top - 0.5 || o.y + o.h > bottom + 0.5));
    assert.deepEqual(cut, [], `${name}: something cut by the row edge`);

    // The row fits what is in it, with a little air at most.
    const inside = [...d.people, ...d.others.filter(o => !through(o) && o.y >= top - 0.5 && o.y + o.h <= bottom + 0.5)];
    const inTop = Math.min(...inside.map(p => p.y)), inBottom = Math.max(...inside.map(p => p.y + p.h));
    assert.ok(inTop - top <= SLACK && bottom - inBottom <= SLACK, `${name}: the row fits its content (${top}..${bottom} vs ${inTop}..${inBottom})`);

    assert.equal(d.titleBox, null, `${name}: the title is not drawn inside the picture (the page heading carries it)`);
  });
}
