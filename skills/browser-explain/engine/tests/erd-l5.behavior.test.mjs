// ERD layer 5 (task ERD-엔진): about twenty tables. Four shapes (a hub, a chain, a multi-tenant schema, a tangled
// commerce schema) draw without overlaps and in a readable shape (no more than 2.5 times wider than tall or taller
// than wide, the same ratio the C4 layout aims for). How the layout was chosen goes to the --log record, and a
// failure there names the relations involved. Beyond 30 tables or 60 relations the engine refuses up front: larger
// schemas are a later task (ERD-큰-스키마).
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { json } from './helpers/component.mjs';
import { load, draw, read, checkLines, checkLabels, crossings } from './helpers/erd.mjs';

const SHAPES = ['l5-hub', 'l5-chain', 'l5-tenant', 'l5-tangle', 'l5-tangle30'];
const record = log => { const r = JSON.parse(log.trim().split('\n').at(-1)); return r; };
const results = new Map();
async function drawLogged(name) {
  if (!results.has(name)) {
    const input = await load(name);
    const { result, svg, log } = await draw(input, ['--log', '$DIR/engine.log']);
    assert.equal(result.code, 0, `${name}: ${result.stdout}${result.stderr}`);
    results.set(name, { input, d: await read(svg), r: record(log) });
  }
  return results.get(name);
}

for (const name of SHAPES) {
  test(`${name}: draws with every end on its row and side, no line through a table, no two lines together`, async () => {
    const { input, d } = await drawLogged(name);
    assert.equal(d.tables.length, input.tables.length);
    assert.equal(new Set(d.lines.map(l => l.rel)).size, input.relations.length);
    checkLines(name, d, input);
    checkLabels(name, d, input);
  });
}

test('readable shape: no drawing is more than 2.5 times wider than tall or taller than wide', async () => {
  for (const name of SHAPES) {
    const { d } = await drawLogged(name);
    const ratio = Math.max(d.vb.w / d.vb.h, d.vb.h / d.vb.w);
    assert.ok(ratio <= 2.5, `${name}: ${d.vb.w}×${d.vb.h} (ratio ${ratio.toFixed(2)})`);
  }
});

test('a hub and a chain have no crossings', async () => {
  for (const name of ['l5-hub', 'l5-chain']) assert.equal(crossings((await drawLogged(name)).d), 0, name);
});

test('the --log record says how the layout was chosen, and its numbers match the drawing', async () => {
  for (const name of SHAPES) {
    const { d, r } = await drawLogged(name);
    assert.equal(r.ok, true);
    assert.ok(r.layout, `${name}: a layout entry`);
    assert.ok(Number.isInteger(r.layout.candidates) && r.layout.candidates >= 1, `${name}: candidates ${r.layout.candidates}`);
    assert.equal(r.layout.crossings, crossings(d), `${name}: crossings in the record`);
    assert.ok(Math.abs(r.layout.width - d.vb.w) <= 1 && Math.abs(r.layout.height - d.vb.h) <= 1, `${name}: size in the record`);
    assert.ok(Math.abs(r.layout.ratio - Math.max(d.vb.w / d.vb.h, d.vb.h / d.vb.w)) <= 0.01, `${name}: ratio in the record`);
  }
});

test('a failure in the final check names the relations involved in the --log record only', async () => {
  const hook = pathToFileURL(resolve(import.meta.dirname, 'helpers/corrupt-erd.mjs')).href;
  const { result, log } = await draw(await load('l2-logical'), ['--log', '$DIR/engine.log'], { NODE_OPTIONS: `--import=${hook}`, DIAGRAM_ERD_FAULT: 'parallel' });
  const body = json(result);
  assert.equal(body.error.code, 'ENGINE_FAILED');
  assert.ok(!JSON.stringify(body).includes('relations['), 'the agent result stays plain');
  const r = record(log);
  assert.match(JSON.stringify(r.error), /relations\[\d+\][\s\S]*relations\[\d+\]/, `the record names both relations: ${JSON.stringify(r.error).slice(0, 400)}`);
});

test('size limit: 30 tables and 60 relations draw; one more is refused up front with LIMIT_EXCEEDED', async () => {
  const tables = await load('l5-tangle30');
  assert.equal(tables.tables.length, 30);
  tables.tables.push({ id: 'extra', name: 'extra' });
  let body = json((await draw(tables)).result);
  assert.equal(body.error.code, 'LIMIT_EXCEEDED');
  assert.equal(body.error.target, 'tables');
  // Up to 60 distinct relations: tables gain audit columns (created_by, updated_by, ...) pointing at users.
  const rels = await load('l5-tangle30');
  const audit = ['created_by', 'updated_by', 'approved_by'];
  const more = () => { for (const t of rels.tables.filter(t => t.id !== 'users')) for (const c of audit) {
    if (rels.relations.length >= 60) return;
    if (t.columns.some(x => x.name === c)) continue;
    t.columns.push({ name: c, type: 'bigint', keys: ['FK'], nullable: true });
    rels.relations.push({ from: { table: t.id, column: c, count: '0..*' }, to: { table: 'users', column: 'id', count: '0..1' } });
  } };
  more();
  assert.equal(rels.relations.length, 60);
  assert.equal((await draw(rels)).result.code, 0, '60 relations draw');
  rels.tables[1].columns.push({ name: 'checked_by', type: 'bigint', keys: ['FK'], nullable: true });
  rels.relations.push({ from: { table: rels.tables[1].id, column: 'checked_by', count: '0..*' }, to: { table: 'users', column: 'id', count: '0..1' } });
  body = json((await draw(rels)).result);
  assert.equal(body.error.code, 'LIMIT_EXCEEDED');
  assert.equal(body.error.target, 'relations');
});

test('time: the 30-table tangle draws in under 10 seconds', async () => {
  const t0 = Date.now();
  const { result } = await draw(await load('l5-tangle30'));
  assert.equal(result.code, 0);
  assert.ok(Date.now() - t0 < 10000, `${Date.now() - t0}ms`);
});
