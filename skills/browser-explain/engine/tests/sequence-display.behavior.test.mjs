// Review-2 (sequence): display values agreed in DESIGN 「시퀀스 표시 확장」, compared literally.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';
import { clean, run, sandbox } from './helpers/component.mjs';

const cases = resolve(import.meta.dirname, 'fixtures/sequence-cases');
const RESULT = '#8b96a5', MUTED = '#526173';

async function render(name, probe) {
  let out;
  await sandbox(async (work, temp) => {
    const source = join(work, 'in.json'), output = join(work, 'out.svg');
    await writeFile(source, await readFile(join(cases, `${name}.json`)));
    const result = await run(source, output, temp);
    assert.equal(result.code, 0, result.stdout + result.stderr);
    const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: join(work, 'a') });
    try { const page = await browser.newPage(); await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]); await page.goto(pathToFileURL(output).href); await page.evaluate(() => document.fonts.ready); out = await page.evaluate(probe); }
    finally { await browser.close(); }
    await clean(temp);
  });
  return out;
}

// Shared in-page helpers (stringified into each probe).
const H = `
  const box = el => { const { x, y, width, height } = el.getBBox(); return { x, y, w: width, h: height }; };
  const all = sel => [...document.querySelectorAll(sel)];
  const attr = (el, k) => { const v = el?.getAttribute(k) ?? null; const m = v && v.match(/^var\\((--[\\w-]+)\\)$/); return m ? getComputedStyle(el).getPropertyValue(m[1]).trim() : v; };   // a colour role reads as its light value
  const faded = el => { for (let e = el; e && e.tagName !== 'svg'; e = e.parentElement) if (attr(e, 'opacity') !== null && Number(attr(e, 'opacity')) < 1) return true; return false; };
  const head = el => document.getElementById((attr(el, 'marker-end') || '').replace(/^url\\(#|\\)$/g, ''))?.querySelector('path');
`;
const probe = body => new Function(`${H}\n${body}`);

test('a return looks like a C4 result wire: #8b96a5, dashed 8 5, same-colour head, and so does its legend sample', async () => {
  const d = await render('result-design', probe(`
    const returns = all('path[data-message-path]').filter(p => !faded(p) && attr(p, 'stroke-dasharray'));
    const legend = all('[data-legend] path').filter(p => attr(p, 'stroke-dasharray'));
    return { returns: returns.map(p => [attr(p, 'stroke'), attr(p, 'stroke-dasharray'), attr(head(p), 'fill')]), legend: legend.map(p => [attr(p, 'stroke'), attr(p, 'stroke-dasharray')]) };`));
  assert.ok(d.returns.length >= 2);
  for (const r of d.returns) assert.deepEqual(r, [RESULT, '8 5', RESULT]);
  assert.ok(d.legend.some(l => l[0] === RESULT && l[1] === '8 5'), JSON.stringify(d.legend));
});

test('removed: messages keep their line style with only the line faded; text stays readable in grey with a strike', async () => {
  const d = await render('c09-removed', probe(`
    const msg = path => all('path[data-message-path]').find(p => attr(p, 'data-message-path') === path);
    const label = path => all('[data-message-label]').find(t => attr(t, 'data-message-label') === path);
    const out = {};
    for (const path of ['messages[0]', 'messages[1]']) out[path] = { dash: attr(msg(path), 'stroke-dasharray'), stroke: attr(msg(path), 'stroke'), lineFaded: faded(msg(path)),
      fill: attr(label(path), 'fill'), deco: attr(label(path), 'text-decoration'), textFaded: faded(label(path)) };
    const b = document.querySelector('[data-participant-id="b"]');
    const life = document.querySelector('path[data-lifeline="b"]');
    out.participant = { outlineDash: [...b.querySelectorAll('rect, path, ellipse')].map(e => attr(e, 'stroke-dasharray')).filter(Boolean),
      names: [...b.querySelectorAll('text')].map(t => ({ s: t.textContent.trim(), fill: attr(t, 'fill'), deco: attr(t, 'text-decoration'), faded: faded(t) })),
      lifelineFaded: faded(life) };
    return out;`));
  const call = d['messages[0]'], ret = d['messages[1]'];
  assert.equal(call.dash, null, 'a removed call is still a solid line'); assert.ok(call.lineFaded);
  assert.equal(ret.dash, '8 5', 'a removed return is still the result dash'); assert.equal(ret.stroke, RESULT); assert.ok(ret.lineFaded);
  for (const m of [call, ret]) { assert.equal(m.fill, MUTED); assert.equal(m.deco, 'line-through'); assert.equal(m.textFaded, false, 'text not faded'); }
  assert.ok(d.participant.outlineDash.includes('3 4'), 'removed participant head outline is short-dashed');
  const name = d.participant.names.find(n => n.s === '옛 처리자');
  assert.deepEqual([name.fill, name.deco, name.faded], [MUTED, 'line-through', false]);
  assert.ok(d.participant.lifelineFaded);
});

test('a fragment condition has a white backing that hides the lifeline behind it', async () => {
  const d = await render('result-design', probe(`
    return all('[data-branch-condition]').map(t => { const tb = box(t);
      const masks = all('rect').filter(r => attr(r, 'fill') === '#fff' && r !== document.querySelector('svg > rect'))
        .map(box).filter(b => b.x <= tb.x && b.y <= tb.y && b.x + b.w >= tb.x + tb.w && b.y + b.h >= tb.y + tb.h);
      const order = masks.length ? 1 : 0;
      return { c: attr(t, 'data-branch-condition'), masked: masks.length > 0 }; });`));
  assert.ok(d.length >= 5);
  for (const c of d) assert.ok(c.masked, `condition ${c.c} backed by white`);
});

test('note text sits in the middle of its box; a long ref name stays below its ref tag', async () => {
  const n = await render('c04-note-mid', probe(`
    const g = document.querySelector('[data-note-path]');
    const body = [...g.querySelectorAll('path, rect')].map(box).sort((a, b) => b.w * b.h - a.w * a.h)[0];
    const t = [...g.querySelectorAll('text')].map(box);
    const top = Math.min(...t.map(b => b.y)), bottom = Math.max(...t.map(b => b.y + b.h));
    return { above: top - body.y, below: body.y + body.h - bottom };`));
  assert.ok(Math.abs(n.above - n.below) <= 4, `note text centred: above ${n.above}, below ${n.below}`);
  const r = await render('c06-ref-long', probe(`
    const g = document.querySelector('[data-ref-path]');
    const texts = [...g.querySelectorAll('text')];
    const tag = box(texts.find(t => t.textContent.trim() === 'ref'));
    const name = texts.filter(t => t.textContent.trim() !== 'ref').map(box);
    return { tagBottom: tag.y + tag.h, nameTop: Math.min(...name.map(b => b.y)) };`));
  assert.ok(r.nameTop >= r.tagBottom + 4, `ref name below its tag: ${JSON.stringify(r)}`);
});

test('a person’s change badge sits next to the figure, not out in the air', async () => {
  const d = await render('c11-person-badge', probe(`
    const g = document.querySelector('[data-participant-id="u"]');
    const fig = [...g.querySelectorAll('circle, path, line')].map(box);
    const right = Math.max(...fig.map(b => b.x + b.w));
    const badge = box(document.querySelector('[data-change-badge="participants[0]"]'));
    return { gap: badge.x - right };`));
  assert.ok(d.gap <= 16, `badge within 16px of the figure: ${d.gap}`);
});
