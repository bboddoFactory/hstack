// Review-1 (sequence): general placement rules checked on many combinations, not one MacMic family.
// Cases come from the final review (tests/fixtures/sequence-cases): long self calls, badges on self calls inside
// fragments, notes on a middle participant with and without ref, deep nesting, right-to-left badges.
// These are tests, not engine checks: the agent cannot move anything, so the engine must simply not do this.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';
import { clean, json, run, sandbox } from './helpers/component.mjs';

const dir = resolve(import.meta.dirname, 'fixtures/sequence-cases');
const names = (await readdir(dir)).filter(f => f.endsWith('.json')).sort();

async function measure(svgFile, work) {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: join(work, 'audit') });
  try {
    const page = await browser.newPage(); await page.goto(pathToFileURL(svgFile).href);
    return await page.evaluate(async () => {
      await document.fonts.ready;
      const box = el => { const { x, y, width, height } = el.getBBox(); return { x, y, w: width, h: height }; };
      const all = sel => [...document.querySelectorAll(sel)];
      const lifelines = all('path[data-lifeline]').map(p => { const b = box(p); return { id: p.getAttribute('data-lifeline'), x: b.x, top: b.y, bottom: b.y + b.h }; });
      const msgs = all('path[data-message-path]').map(p => ({ path: p.getAttribute('data-message-path'), from: p.getAttribute('data-from'), to: p.getAttribute('data-to'), box: box(p) }));
      return {
        lifelines, msgs,
        labels: all('[data-message-label]').map(t => ({ path: t.getAttribute('data-message-label'), box: box(t) })),
        badges: all('[data-change-badge]').map(g => ({ target: g.getAttribute('data-change-badge'), box: box(g) })),
        notes: all('[data-note-path]').map(g => ({ path: g.getAttribute('data-note-path'), box: [...g.querySelectorAll('path, rect')].map(box).sort((a, b) => b.w * b.h - a.w * a.h)[0] })), // the body, not the dashed tie
        frames: all('rect[data-fragment-path]').map(r => ({ path: r.getAttribute('data-fragment-path'), box: box(r) })),
      };
    });
  } finally { await browser.close(); }
}

const crosses = (b, x, pad = 1) => x > b.x + pad && x < b.x + b.w - pad;
const rowOverlap = (b, l) => b.y < l.bottom && b.y + b.h > l.top;

for (const name of names) test(`sequence placement rules: ${name}`, async () => {
  await sandbox(async (work, temp) => {
    const input = JSON.parse(await readFile(join(dir, name), 'utf8'));
    const source = join(work, 'in.json'), output = join(work, 'out.svg');
    await writeFile(source, JSON.stringify(input));
    const result = await run(source, output, temp);
    assert.equal(result.code, 0, result.stdout + result.stderr);
    const d = await measure(output, work);
    const ids = input.participants.map(p => p.id);
    const life = id => d.lifelines.find(l => l.id === id);

    // A note covers only the lifelines it names.
    const noteOver = new Map();
    const walk = (items, base) => items.forEach((m, i) => {
      const path = `${base}[${i}]`;
      if (m.kind === 'note') noteOver.set(path, m.over);
      if (m.branches) m.branches.forEach((b, j) => walk(b.messages, `${path}.branches[${j}].messages`));
    });
    walk(input.messages, 'messages');
    for (const n of d.notes) for (const id of ids) if (!noteOver.get(n.path).includes(id) && rowOverlap(n.box, life(id)))
      assert.ok(!crosses(n.box, life(id).x), `${name}: note ${n.path} covers lifeline ${id}`);

    // A self call's label and badge sit clear of every other lifeline.
    for (const m of d.msgs.filter(m => m.from === m.to)) {
      const own = [d.labels.find(l => l.path === m.path), d.badges.find(b => b.target === m.path)].filter(Boolean);
      for (const piece of own) for (const id of ids) if (id !== m.from)
        assert.ok(!crosses(piece.box, life(id).x), `${name}: self call ${m.path} text/badge over lifeline ${id}`);
    }

    // Every message's label and badge stay inside each fragment that contains it.
    for (const f of d.frames) for (const m of d.msgs.filter(m => m.path.startsWith(f.path + '.'))) {
      for (const piece of [d.labels.find(l => l.path === m.path), d.badges.find(b => b.target === m.path)].filter(Boolean)) {
        assert.ok(piece.box.x >= f.box.x && piece.box.x + piece.box.w <= f.box.x + f.box.w, `${name}: ${m.path} label/badge outside ${f.path}`);
      }
    }
    await clean(temp);
  });
});
