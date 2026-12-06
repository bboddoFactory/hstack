// ERD layer 2 (task ERD-엔진): relations. A relation leaves its FK column row and enters the key column row of the
// other table (the table's side when that table has no columns), with crow's-foot ends read from `count`.
// Tables stack in columns; lines turn only in the gutters between columns. Lines that go to the same key row with the
// same end merge into one entry and one end symbol; every other pair of lines stays apart (no shared or touching run).
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { json } from './helpers/component.mjs';
import { load, draw, refused, drawn, near, endOf, rowOf, tableOf, checkLines, crossings } from './helpers/erd.mjs';

// ---------------- input ----------------
test('relation input: wrong references, missing or extra columns, bad counts and contradictions are refused with their path', async () => {
  const cases = [
    [i => { i.relations[0].from.table = 'nope'; }, 'relations[0].from.table'],
    [i => { delete i.relations[0].to.column; }, 'relations[0].to.column'],          // users has columns: say which one
    [i => { i.relations[0].from.column = 'nope'; }, 'relations[0].from.column'],
    [i => { i.relations[0].from.count = '2'; }, 'relations[0].from.count'],
    [i => { i.relations[0].weight = 1; }, 'relations[0].weight'],
    [i => { i.relations[0].to.label = 'x'; }, 'relations[0].to.label'],
    [i => { i.tables[1].columns[1].nullable = true; }, 'relations[0].to.count'],     // user_id may be NULL but every order has exactly one user
    [i => { i.relations[0].to.count = '0..*'; }, 'relations[0].to.count'],           // an FK points at one row
  ];
  for (const [change, target] of cases) {
    const input = await load('l2-logical'); change(input);
    refused((await draw(input)).result, target);
  }
  const concept = await load('l2-concept');
  concept.relations[0].to.column = 'id';                                             // users has no columns here
  refused((await draw(concept)).result, 'relations[0].to.column');
});

test('nullable left out is unknown, not a contradiction; an explicit NULL FK with an optional end is fine', async () => {
  const input = await load('l2-logical');
  input.relations[0].to.count = '0..1';                                              // user_id nullable not given
  assert.equal((await draw(input)).result.code, 0);
  const mixed = await load('l2-mixed');                                               // payment_id nullable, to 0..1
  assert.equal((await draw(mixed)).result.code, 0);
});

// ---------------- drawing ----------------
for (const name of ['l2-logical', 'l2-concept', 'l2-mixed', 'l2-twofk', 'l2-hub', 'l2-dogleg', 'l2-concept-ends', 'l2-concept-four']) {
  test(`${name}: every end on the right row and side, right-angle solid lines, no line through a table, no two lines running together`, async () => {
    const { input, d } = await drawn(name);
    assert.equal(new Set(d.lines.map(l => l.rel)).size, input.relations.length, 'every relation has its line');
    checkLines(name, d, input);
  });
}

test('the chain and the hub draw without line crossings', async () => {
  for (const name of ['l2-logical', 'l2-hub', 'l2-twofk', 'l2-mixed']) {
    const { d } = await drawn(name);
    assert.equal(crossings(d), 0, `${name}: crossings`);
  }
});

test('hub: eight lines to tenants.id merge into one entry and one end symbol; the id row keeps its height', async () => {
  const { input, d } = await drawn('l2-hub');
  const to = d.ends.filter(e => e.end === 'to');
  assert.equal(to.length, 1, `one end symbol at tenants.id, got ${to.length}`);
  assert.deepEqual([...to[0].rels].sort(), input.relations.map((_, i) => `relations[${i}]`).sort());
  assert.equal(d.ends.filter(e => e.end === 'from').length, 8, 'each FK row keeps its own end');
  const row = rowOf(d, 'tenants', 'id');
  assert.ok(near(row.box.h, 30, 1), `id row height ${row.box.h}`);
  assert.ok(d.trunks.length >= 1 && d.trunks.some(t => t.rels.length === 8), 'the shared entry is one trunk owned by all eight');
});

test('ends that differ do not merge: a required and an optional FK to the same key enter separately', async () => {
  const { d } = await drawn('l2-twofk', i => { i.relations[1].to.count = '0..1'; i.tables[0].columns[2].nullable = true; });
  const a = endOf(d, 'relations[0]', 'to'), b = endOf(d, 'relations[1]', 'to');
  assert.notEqual(a, b);
  assert.ok(Math.abs(a.port[1] - b.port[1]) >= 8 || Math.abs(a.port[0] - b.port[0]) > 1, `distinct entries: ${a.port} ${b.port}`);
  const symbolsApart = a.box.y + a.box.h <= b.box.y || b.box.y + b.box.h <= a.box.y || a.box.x + a.box.w <= b.box.x || b.box.x + b.box.w <= a.box.x;
  assert.ok(symbolsApart, 'the two end symbols do not overlap');
});

test('a table without columns: two different end marks go to its two sides, each in the middle', async () => {
  const { input, d } = await drawn('l2-concept-ends', i => { i.relations.pop(); });
  checkLines('l2-concept-ends two', d, input);
  const a = endOf(d, 'relations[0]', 'to'), b = endOf(d, 'relations[1]', 'to');
  const order = tableOf(d, 'order').box;
  assert.ok(Math.abs(a.port[0] - b.port[0]) > order.w / 2, `different sides: ${a.port} ${b.port}`);
  for (const e of [a, b]) assert.ok(near(e.port[1], order.y + order.h / 2, 2), `middle: ${e.port}`);
});

test('a table without columns: three different end marks still draw; marks sharing a side get their own places', async () => {
  const { input, d } = await drawn('l2-concept-ends');
  checkLines('l2-concept-ends', d, input);
  const to = input.relations.map((_, i) => endOf(d, `relations[${i}]`, 'to'));
  assert.equal(new Set(to).size, 3, 'three separate end symbols');
  // 회원 meets 주문 alone on that side: growing 주문 for its other side must not leave a jog in this line.
  const ys = new Set(d.lines.find(l => l.rel === 'relations[0]').pts.map(p => Math.round(p[1])));
  assert.equal(ys.size, 1, `회원→주문 is one straight line, y values ${[...ys]}`);
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
    const a = to[i].box, b = to[j].box;
    assert.ok(a.y + a.h <= b.y || b.y + b.h <= a.y || a.x + a.w <= b.x || b.x + b.w <= a.x, `end symbols ${i} and ${j} overlap`);
  }
});

test('two FKs from one table to the same key start from their own rows', async () => {
  const { d } = await drawn('l2-twofk');
  const a = endOf(d, 'relations[0]', 'from'), b = endOf(d, 'relations[1]', 'from');
  assert.ok(Math.abs(a.port[1] - b.port[1]) >= 25, 'buyer_id and seller_id leave from different rows');
});

test('the crossed pins (a1→b2, a2→b1 at matching heights) do not collapse into one line', async () => {
  const { input, d } = await drawn('l2-dogleg');
  checkLines('l2-dogleg', d, input);
});

test('legend lists exactly the end marks used, each with its meaning', async () => {
  const { d } = await drawn('l2-logical');
  const ends = d.legend.filter(l => l.item.startsWith('end-'));
  assert.deepEqual(ends.map(l => l.item).sort(), ['end-0..*', 'end-1', 'end-1..*'].sort());
  const meaning = { 'end-0..1': '0개 또는 1개', 'end-1': '정확히 1개', 'end-0..*': '0개 이상', 'end-1..*': '1개 이상' };
  for (const l of ends) assert.ok(l.text.includes(meaning[l.item]), `${l.item}: "${l.text}"`);
  const mixed = (await drawn('l2-mixed')).d.legend.map(l => l.item).sort();
  assert.deepEqual(mixed, ['end-0..*', 'end-0..1', 'end-1', 'null'].sort());
});

test('same input, same bytes', async () => {
  const input = await load('l2-hub');
  assert.equal((await draw(input)).svg, (await draw(input)).svg);
});

test('the final check catches two lines running 2px apart: ENGINE_FAILED, old file kept, details in the log', async () => {
  const hook = pathToFileURL(resolve(import.meta.dirname, 'helpers/corrupt-erd.mjs')).href;
  const { result, svg, log } = await draw(await load('l2-logical'), ['--log', '$DIR/engine.log'], { NODE_OPTIONS: `--import=${hook}`, DIAGRAM_ERD_FAULT: 'parallel' }, 'OLD');
  assert.notEqual(result.code, 0);
  assert.equal(json(result).error.code, 'ENGINE_FAILED');
  assert.equal(svg, 'OLD');
  assert.equal(JSON.parse(log.trim().split('\n').at(-1)).ok, false);
});
