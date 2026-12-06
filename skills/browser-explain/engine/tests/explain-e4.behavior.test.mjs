// Two gaps found when explanation pages first used the engine (hstack-diagram tasks/설명-페이지용-엔진-빈-곳 E4):
// - A component drawing of an everyday shape was refused (UNSUPPORTED_LAYOUT): a person's terminal calling the
//   interface, one executor calling three outside services, the coordinator reading an outside store.
//   fixtures/explain/component-common.json is that drawing.
// - ERD columns take the same short description every box takes (description), shown under the column.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
import { sandbox, run } from './helpers/component.mjs';

const fixtures = resolve(import.meta.dirname, 'fixtures');
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const json = async p => JSON.parse(await readFile(join(fixtures, p), 'utf8'));
let browser;
before(async () => { browser = await puppeteer.launch({ executablePath: CHROME, headless: true }); });
after(async () => { await browser?.close(); });

async function draw(input) {
  let out;
  await sandbox(async (dir, temp) => {
    const i = join(dir, 'in.json'), o = join(dir, 'out.svg');
    await writeFile(i, JSON.stringify(input));
    out = await run(i, o, temp);
    out.svg = out.code === 0 ? await readFile(o, 'utf8') : null;
  });
  return out;
}
async function visible(svg) {
  const page = await browser.newPage();
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
  await page.setContent(`<!doctype html><body style="margin:0">${svg}</body>`);
  const r = await page.evaluate(() => {
    const els = [...document.querySelectorAll('svg text, svg foreignObject h3, svg foreignObject p, svg foreignObject .label')].filter(e => !e.closest('defs'));
    const boxes = els.map(e => { const b = e.getBoundingClientRect(); return { s: e.textContent.replace(/\s+/g, ' ').trim(), x: b.x, y: b.y, w: b.width, h: b.height }; }).filter(b => b.w > 0);
    // table outlines: rects with a stroke, outside defs
    const rects = [...document.querySelectorAll('svg rect')].filter(e => !e.closest('defs') && getComputedStyle(e).stroke !== 'none').map(e => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
    return { boxes, rects };
  });
  await page.close();
  return r;
}
const has = (bs, s) => bs.find(b => b.s.includes(s));

test('component: an everyday drawing with outside callers, an executor with three services and a coordinator reading a store draws', async () => {
  const input = await json('explain/component-common.json');
  const r = await draw(input);
  assert.equal(r.code, 0, `engine refused: ${r.stdout}${r.stderr}`);
  const ok = JSON.parse(r.stdout);
  assert.equal(ok.ok, true);
  for (const [k, v] of Object.entries(ok.checks || {})) assert.notEqual(v, false, `engine check ${k} failed`);
  const { boxes } = await visible(r.svg);
  for (const n of input.nodes) {
    assert.ok(has(boxes, n.name), `box ${n.name} not visible`);
    assert.ok(has(boxes, n.description[0]), `description of ${n.name} not visible`);
  }
  for (const e of input.edges) assert.ok(has(boxes, e.label), `edge label ${e.label} not visible`);
  assert.equal((r.svg.match(/data-edge-index="/g) || []).length >= input.edges.length, true, 'not every edge is drawn');
});

test('erd: a column description shows under its column, inside the table', async () => {
  const input = await json('explain/erd.json');
  const t = input.tables[0], c = t.columns.find(c => c.name !== 'id') || t.columns[0];
  c.description = '반응 수를 JSON으로 담는다';
  const r = await draw(input);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  const { boxes, rects } = await visible(r.svg);
  const name = boxes.find(b => b.s === c.name || b.s.startsWith(c.name + ' ')), desc = has(boxes, c.description);
  assert.ok(name, `column ${c.name} not visible`);
  assert.ok(desc, 'column description not visible');
  assert.ok(desc.y >= name.y + name.h - 1, 'description is not under the column name');
  const cx = name.x + 2, cy = name.y + name.h / 2;
  const table = rects.filter(b => cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h).sort((a, b) => b.w * b.h - a.w * a.h)[0];
  assert.ok(table, 'no table outline around the column');
  assert.ok(desc.x >= table.x && desc.x + desc.w <= table.x + table.w + 1 && desc.y + desc.h <= table.y + table.h + 1, 'description is outside its table');
});

test('erd: a column description must be text', async () => {
  const input = await json('explain/erd.json');
  input.tables[0].columns[0].description = '   ';
  const r = await draw(input);
  assert.notEqual(r.code, 0);
  assert.match(r.stdout + r.stderr, /description/);
});
