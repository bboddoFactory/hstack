// ERD layer 1 (task ERD-엔진): input and tables. The agent gives tables with optional columns, types, keys and
// NULL; the engine draws them. Relations are layer 2 (erd-l2).
// An engine-side failure is not the agent's to fix: it gets ENGINE_FAILED, details go only to the --log record.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';
import { clean, json, run, sandbox } from './helpers/component.mjs';

const cases = resolve(import.meta.dirname, 'fixtures/erd-cases');
const load = async name => JSON.parse(await readFile(join(cases, `${name}.json`), 'utf8'));

async function draw(input, extra = [], env = {}, keep) {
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

async function look(svg, body) {
  let out;
  await sandbox(async dir => {
    const file = join(dir, 'look.svg');
    await writeFile(file, svg);
    const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: join(dir, 'audit') });
    try {
      const page = await browser.newPage();
      await page.goto(pathToFileURL(file).href);
      await page.evaluate(() => document.fonts.ready);
      out = await page.evaluate(new Function(`
        const box = el => { const { x, y, width, height } = el.getBBox(); return { x, y, w: width, h: height }; };
        const all = (sel, root = document) => [...root.querySelectorAll(sel)];
        const attr = (el, k) => el?.getAttribute(k) ?? null;
        const text = el => el ? el.textContent.trim() : null;
        ${body}`));
    } finally { await browser.close(); }
  });
  return out;
}

const refused = (result, target) => {
  assert.notEqual(result.code, 0, `${target}: should be refused`);
  const body = json(result);
  assert.equal(body.error.code, 'INVALID_INPUT', `${target}: ${JSON.stringify(body)}`);
  assert.equal(body.error.target, target);
};

test('erd input: unknown fields, empty tables, duplicate ids and column names are refused with their path', async () => {
  const cases = [
    [i => { i.color = 'red'; }, 'input.color'],
    [i => { i.tables[0].color = 'red'; }, 'tables[0].color'],
    [i => { i.tables[1].columns[0].default = 0; }, 'tables[1].columns[0].default'],
    [i => { i.tables = []; }, 'tables'],
    [i => { i.tables[1].id = 'users'; }, 'tables[1].id'],
    [i => { i.tables[0].columns[2].name = 'id'; }, 'tables[0].columns[2].name'],
    [i => { i.tables[0].columns[0].keys = ['UK']; }, 'tables[0].columns[0].keys[0]'],
    [i => { i.tables[0].columns[0].nullable = true; }, 'tables[0].columns[0].nullable'], // a PK cannot be NULL
    [i => { i.tables[0].columns = []; }, 'tables[0].columns'],
  ];
  for (const [change, target] of cases) {
    const input = await load('l1-logical'); change(input);
    refused((await draw(input)).result, target);
  }
});

const TABLES = `
  return all('g[data-table-id]').map(g => ({
    id: attr(g, 'data-table-id'),
    name: text(g.querySelector('[data-table-name]')),
    box: box(g.querySelector('rect[data-table-box]')),
    columns: all('g[data-column]', g).map(c => ({
      key: attr(c, 'data-column'),
      name: text(c.querySelector('[data-column-name]')),
      type: text(c.querySelector('[data-column-type]')),
      keys: all('[data-key]', c).map(k => [attr(k, 'data-key'), text(k)]),
      nul: text(c.querySelector('[data-null]')),
      row: box(c),
    })),
  }));`;

test('the same example draws at three levels: names only, logical types, physical types with NULL and a composite PK', async () => {
  for (const level of ['concept', 'logical', 'physical']) {
    const input = await load(`l1-${level}`);
    const { result, svg } = await draw(input);
    assert.equal(result.code, 0, `${level}: ${result.stdout}${result.stderr}`);
    assert.equal(json(result).ok, true);
    const tables = await look(svg, TABLES);
    assert.deepEqual(tables.map(t => [t.id, t.name]), input.tables.map(t => [t.id, t.name]), `${level}: every table, in input order, by its display name`);
    for (const [i, t] of tables.entries()) {
      const want = input.tables[i].columns || [];
      assert.deepEqual(t.columns.map(c => c.key), want.map(c => `${t.id}.${c.name}`), `${level} ${t.id}: one row per column, in order`);
      for (const [j, c] of t.columns.entries()) {
        const w = want[j];
        assert.equal(c.name, w.name);
        assert.equal(c.type, w.type ?? null, `${t.id}.${w.name} type shown literally`);
        assert.deepEqual(c.keys, (w.keys || []).map(k => [k, k]), `${t.id}.${w.name} key badges`);
        assert.equal(c.nul, w.nullable ? 'NULL' : null, `${t.id}.${w.name} NULL only when nullable`);
        assert.ok(c.row.y >= t.box.y + 30 && c.row.y + c.row.h <= t.box.y + t.box.h + 0.5, `${t.id}.${w.name} row inside its table under the header`);
      }
      for (let j = 1; j < t.columns.length; j++) assert.ok(t.columns[j].row.y >= t.columns[j - 1].row.y + t.columns[j - 1].row.h - 0.5, `${t.id}: rows stack without overlap`);
    }
    if (level !== 'concept') {
      const items = tables.find(t => t.id === 'order_items');
      assert.deepEqual(items.columns.filter(c => c.keys.some(k => k[0] === 'PK')).map(c => c.name), ['order_id', 'product_id'], 'composite PK: both columns carry PK');
    }
  }
});

test('readable and contained: text is 13px or more, inside its table, tables do not overlap, all inside the drawing', async () => {
  for (const level of ['concept', 'logical', 'physical']) {
    const { svg } = await draw(await load(`l1-${level}`));
    const d = await look(svg, `
      const root = document.documentElement, vb = root.viewBox.baseVal;
      const tables = all('g[data-table-id]').map(g => ({ id: attr(g, 'data-table-id'), box: box(g.querySelector('rect[data-table-box]')), texts: all('text', g).map(t => ({ s: t.textContent, b: box(t) })) }));
      const sizes = all('text').map(t => parseFloat(getComputedStyle(t).fontSize));
      const allBoxes = all('text, rect, path').map(box);
      return { vb: { w: vb.width, h: vb.height }, tables, minSize: Math.min(...sizes), allBoxes };`);
    assert.ok(d.minSize >= 13, `${level}: smallest text ${d.minSize}px`);
    for (const t of d.tables) for (const x of t.texts) {
      assert.ok(x.b.x >= t.box.x - 0.5 && x.b.x + x.b.w <= t.box.x + t.box.w + 0.5, `${level} ${t.id}: "${x.s}" sticks out sideways`);
    }
    for (let i = 0; i < d.tables.length; i++) for (let j = i + 1; j < d.tables.length; j++) {
      const a = d.tables[i].box, b = d.tables[j].box;
      const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      assert.ok(apart, `${level}: ${d.tables[i].id} and ${d.tables[j].id} overlap`);
    }
    for (const b of d.allBoxes) assert.ok(b.x >= -0.5 && b.y >= -0.5 && b.x + b.w <= d.vb.w + 0.5 && b.y + b.h <= d.vb.h + 0.5, `${level}: something drawn outside the canvas ${JSON.stringify(b)}`);
  }
});

test('a long type or name widens its table instead of overflowing or shrinking the text', async () => {
  const input = await load('l1-physical');
  input.tables[0].columns[1].type = 'varchar(255) collate "ko_KR.utf8" not null default \'\'';
  input.tables[0].columns[1].name = 'primary_contact_email_address_for_billing';
  const { result, svg } = await draw(input);
  assert.equal(result.code, 0, result.stdout + result.stderr);
  const d = await look(svg, `
    const g = document.querySelector('g[data-table-id="users"]'), t = box(g.querySelector('rect[data-table-box]'));
    const row = g.querySelector('g[data-column="users.primary_contact_email_address_for_billing"]'), n = box(row.querySelector('[data-column-name]')), ty = box(row.querySelector('[data-column-type]'));
    return { t, n, ty, size: parseFloat(getComputedStyle(row.querySelector('[data-column-type]')).fontSize) };`);
  assert.ok(d.size >= 13);
  assert.ok(d.n.x + d.n.w <= d.ty.x, 'name and type do not touch');
  assert.ok(d.ty.x + d.ty.w <= d.t.x + d.t.w, 'type stays inside the table');
});

test('legend: NULL is explained only when some column is nullable; a drawing without it has no NULL legend', async () => {
  const withNull = await look((await draw(await load('l1-physical'))).svg, `return all('[data-legend-item]').map(e => attr(e, 'data-legend-item'));`);
  assert.ok(withNull.includes('null'), JSON.stringify(withNull));
  const input = await load('l1-physical');
  delete input.tables[0].columns[2].nullable;
  const without = await look((await draw(input)).svg, `return all('[data-legend-item]').map(e => attr(e, 'data-legend-item'));`);
  assert.ok(!without.includes('null'), JSON.stringify(without));
  const concept = await look((await draw(await load('l1-concept'))).svg, `return document.querySelector('[data-legend]') ? 'legend' : null;`);
  assert.equal(concept, null, 'nothing to explain, no legend');
});

test('same input, same bytes', async () => {
  const input = await load('l1-physical');
  assert.equal((await draw(input)).svg, (await draw(input)).svg);
});

test('an engine-side failure: ENGINE_FAILED without target or details, the old output stays, details only in --log', async () => {
  const hook = pathToFileURL(resolve(import.meta.dirname, 'helpers/corrupt-erd.mjs')).href;
  const input = await load('l1-physical');
  const { result, svg, log } = await draw(input, ['--log', '$DIR/engine.log'], { NODE_OPTIONS: `--import=${hook}` }, 'OLD');
  assert.notEqual(result.code, 0);
  const body = json(result);
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'ENGINE_FAILED');
  assert.equal(body.error.target, undefined, 'no input path: the input is not wrong');
  assert.match(body.error.message, /입력 문제가 아니/);
  assert.deepEqual(Object.keys(body.error).sort(), ['code', 'message'], JSON.stringify(body.error));
  assert.equal(svg, 'OLD', 'the previous output file is kept');
  const record = JSON.parse(log.trim().split('\n').at(-1));
  assert.equal(record.ok, false);
  assert.equal(record.diagram, 'erd');
  assert.ok(JSON.stringify(record.error?.detail ?? null).includes('14'), `the record says what failed (text below 14px):${JSON.stringify(record).slice(0, 400)}`);
});
