// The legend is not drawn in the picture (user, 2026-11-16: "SVG 안에서 범례는 아예 없애버려야지"). The shared viewer
// shows it from its legend button instead. So every kind of drawing (C4, sequence, ERD) keeps its legend only as
// data the viewer can lift out: inside <defs> (never rendered), one <symbol> per item with its own viewBox, so each
// item can be drawn alone and wrapped to the screen width. The picture no longer reserves room for a legend.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';
import { draw } from './helpers/erd.mjs';
import { sandbox } from './helpers/component.mjs';

const fixtures = resolve(import.meta.dirname, 'fixtures');
const json = async path => JSON.parse(await readFile(join(fixtures, path), 'utf8'));
const BOTTOM_MARGIN = 48;   // room under the last drawn thing; a legend row needs more than this

const CASES = {
  'C4 with a core box': async () => { const i = await json('c4-layout/large.json'); i.nodes.find(n => n.id === 'worker').core = true; return i; },
  'sequence MacMic': () => json('sequence-macmic.json'),
  'ERD with change marks': () => json('erd-cases/l4-change.json'),
  'ERD physical with NULL': () => json('erd-cases/l1-physical.json'),
  'flowchart one lane': () => json('flowchart-cases/l1-one-lane.json'),
  'flowchart with change marks': () => json('flowchart-cases/l4-change.json'),
};

const INSPECT = `
  const svg = document.querySelector('svg');
  const vb = svg.viewBox.baseVal;
  const inDefs = e => !!e.closest('defs');
  const marks = [...document.querySelectorAll('[data-legend], [data-legend-item]')];
  const items = [...document.querySelectorAll('[data-legend-item]')].map(s => ({
    tag: s.tagName, name: s.getAttribute('data-legend-item'), viewBox: s.getAttribute('viewBox'),
    text: s.textContent.replace(/\\s+/g, ' ').trim(), html: s.innerHTML,
  }));
  let bottom = -Infinity;
  for (const e of svg.querySelectorAll('*')) {
    if (inDefs(e) || typeof e.getBBox !== 'function' || e.closest('marker')) continue;
    const b = e.getBBox(); if (!b.width && !b.height) continue;
    const m = e.getCTM(), y = b.y + b.height;
    bottom = Math.max(bottom, m ? m.b * b.x + m.d * y + m.f : y);
  }
  const otherDefs = [...svg.querySelectorAll('defs > *')].filter(e => !e.matches('[data-legend]') && !e.closest('[data-legend]')).map(e => e.outerHTML).join('');
  return { vb: { w: vb.width, h: vb.height }, outside: marks.filter(e => !inDefs(e)).map(e => e.tagName + ' ' + (e.getAttribute('data-legend-item') ?? 'data-legend')),
    legendInDefs: !!document.querySelector('defs [data-legend]'), items, bottom, otherDefs };
`;

// One legend item drawn alone at its own size: everything inside its box, no two texts on top of each other.
const ALONE = `
  const svg = document.querySelector('svg'), w = svg.viewBox.baseVal.width, h = svg.viewBox.baseVal.height;
  const out = [], texts = [];
  for (const e of svg.querySelectorAll('*')) {
    if (e.closest('defs') || typeof e.getBBox !== 'function') continue;
    const b = e.getBBox(); if (!b.width && !b.height) continue;
    if (b.x < -1 || b.y < -1 || b.x + b.width > w + 1 || b.y + b.height > h + 1) out.push(e.tagName + ' ' + [b.x, b.y, b.width, b.height].map(Math.round).join(','));
    if (e.tagName === 'text') texts.push({ s: e.textContent, b });
  }
  const hits = [];
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i].b, c = texts[j].b;
    if (a.x < c.x + c.width - 1 && c.x < a.x + a.width - 1 && a.y < c.y + c.height - 1 && c.y < a.y + a.height - 1) hits.push(texts[i].s + ' / ' + texts[j].s);
  }
  return { out, hits, texts: texts.length };
`;

async function inChrome(svgs, script) {
  const results = [];
  await sandbox(async dir => {
    const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: join(dir, 'chrome') });
    try {
      for (const [k, svg] of svgs.entries()) {
        const file = join(dir, `look-${k}.svg`);
        await writeFile(file, svg);
        const page = await browser.newPage();
        await page.goto(pathToFileURL(file).href);
        await page.evaluate(() => document.fonts.ready);
        results.push(await page.evaluate(new Function(script)));
        await page.close();
      }
    } finally { await browser.close(); }
  });
  return results;
}

for (const [name, input] of Object.entries(CASES)) {
  test(`${name}: the legend is not drawn; each item is a symbol in <defs> that draws alone; no room is kept for it`, async () => {
    const { result, svg } = await draw(await input());
    assert.equal(result.code, 0, `${name}: ${result.stdout}${result.stderr}`);
    const [d] = await inChrome([svg], INSPECT);

    assert.deepEqual(d.outside, [], `${name}: legend drawn in the picture`);
    assert.ok(d.legendInDefs, `${name}: the legend data is kept inside <defs>`);
    assert.ok(d.items.length >= 1, `${name}: legend items ${JSON.stringify(d.items.map(i => i.name))}`);
    assert.equal(new Set(d.items.map(i => i.name)).size, d.items.length, `${name}: item names are unique`);

    const alone = [];
    for (const item of d.items) {
      assert.equal(item.tag, 'symbol', `${name} ${item.name}: one item is one <symbol>`);
      const m = (item.viewBox || '').match(/^0 0 ([\d.]+) ([\d.]+)$/);
      assert.ok(m && +m[1] > 0 && +m[2] > 0, `${name} ${item.name}: own viewBox "0 0 w h", got ${item.viewBox}`);
      assert.ok(item.text.length > 0, `${name} ${item.name}: says what the mark means`);
      alone.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${m[1]}" height="${m[2]}" viewBox="0 0 ${m[1]} ${m[2]}"><defs>${d.otherDefs}</defs>${item.html}</svg>`);
    }
    const drawn = await inChrome(alone, ALONE);
    drawn.forEach((r, k) => {
      const item = d.items[k].name;
      assert.ok(r.texts > 0, `${name} ${item}: has its words`);
      assert.deepEqual(r.out, [], `${name} ${item}: drawn outside its own box`);
      assert.deepEqual(r.hits, [], `${name} ${item}: words on top of each other`);
    });

    assert.ok(d.bottom <= d.vb.h + 0.5, `${name}: drawing runs past the bottom (${d.bottom} > ${d.vb.h})`);
    assert.ok(d.vb.h - d.bottom <= BOTTOM_MARGIN, `${name}: ${Math.round(d.vb.h - d.bottom)}px empty under the drawing, at most ${BOTTOM_MARGIN}`);
  });
}
