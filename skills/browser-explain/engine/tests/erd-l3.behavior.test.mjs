// ERD layer 3 (task ERD-엔진): self references and relation names. A self reference leaves its FK row sideways and
// comes back into the key row on the same side (a side loop, like a sequence self call). A relation name, when given,
// sits on a horizontal run of its own line, so the owner of a name is never in doubt even between neighbouring rows.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, draw, refused, drawn, near, segs, horiz, endOf, rowOf, tableOf, checkLines, checkLabels, crossings } from './helpers/erd.mjs';

const named = (input, ...names) => { names.forEach((n, i) => { if (n !== undefined) input.relations[i].label = n; }); };

// ---------------- input ----------------
test('names and self references are accepted; an empty name is refused', async () => {
  for (const name of ['l3-self', 'l3-self-two', 'l3-self-concept']) assert.equal((await draw(await load(name))).result.code, 0, name);
  const empty = await load('l3-self'); empty.relations[1].label = ' ';
  refused((await draw(empty)).result, 'relations[1].label');
});

// ---------------- self references ----------------
function checkLoop(name, d, rel) {
  const from = endOf(d, rel, 'from'), to = endOf(d, rel, 'to');
  assert.ok(near(from.port[0], to.port[0]), `${name} ${rel}: both ends on the same side (${from.port} / ${to.port})`);
  for (const e of [from, to]) assert.deepEqual(e.rels, [rel], `${name} ${rel}: a self reference's end is its own, never merged`);
  assert.notEqual(from, to);
  const line = d.lines.find(l => l.rel === rel), ss = segs(line.pts);
  // The first turn is at least 30px out from the side: no bend inside the end-mark zone.
  assert.ok(horiz(ss[0]) && Math.abs(ss[0][1][0] - from.port[0]) >= 30, `${name} ${rel}: leaves straight through the end-mark zone`);
  assert.ok(horiz(ss.at(-1)) && Math.abs(ss.at(-1)[0][0] - to.port[0]) >= 30, `${name} ${rel}: comes back straight through the end-mark zone`);
  const out = Math.max(...line.pts.map(p => Math.abs(p[0] - from.port[0])));
  assert.ok(out >= 30, `${name} ${rel}: the loop goes out to the side`);
}

test('a self reference is a side loop from the FK row back into the key row of the same table', async () => {
  const { input, d } = await drawn('l3-self');
  checkLines('l3-self', d, input);
  checkLoop('l3-self', d, 'relations[1]');
  const from = endOf(d, 'relations[1]', 'from'), to = endOf(d, 'relations[1]', 'to');
  const m = rowOf(d, 'employees', 'manager_id').box, id = rowOf(d, 'employees', 'id').box;
  assert.ok(from.port[1] > m.y && from.port[1] < m.y + m.h, 'leaves from manager_id');
  assert.ok(to.port[1] > id.y && to.port[1] < id.y + id.h, 'comes back into id');
  checkLabels('l3-self', d, input);
});

test('two self references on one table nest without touching', async () => {
  const { input, d } = await drawn('l3-self-two');
  checkLines('l3-self-two', d, input);
  const a = endOf(d, 'relations[0]', 'from'), b = endOf(d, 'relations[1]', 'from');
  assert.ok(Math.abs(a.port[1] - b.port[1]) >= 25, 'each leaves from its own row');
});

test('a self reference on a table without columns gets two places on one side, and its name sits on the loop', async () => {
  const { input, d } = await drawn('l3-self-concept');
  checkLines('l3-self-concept', d, input);
  checkLoop('l3-self-concept', d, 'relations[0]');
  assert.ok(tableOf(d, 'person').box.h >= 59, `사람 grows to two 30px places: ${tableOf(d, 'person').box.h}`);
  checkLabels('l3-self-concept', d, input);
});

test('a loop goes out on the side where it crosses nothing: no crossings when a free side exists', async () => {
  for (const name of ['l3-self', 'l3-self-two', 'l3-self-concept']) {
    const { d } = await drawn(name);
    assert.equal(crossings(d), 0, `${name}: crossings`);
  }
});

// ---------------- names ----------------
test('names on neighbouring rows: 구매자 and 판매자 each sit on their own line, apart from the other', async () => {
  const { input, d } = await drawn('l2-twofk', i => named(i, '구매자', '판매자'));
  checkLines('l2-twofk named', d, input);
  checkLabels('l2-twofk named', d, input);
});

test('names on a concept drawing and on a merged hub: each sits on its own line', async () => {
  const concept = await drawn('l2-concept', i => named(i, '주문한다', '담는다'));
  checkLines('l2-concept named', concept.d, concept.input);
  checkLabels('l2-concept named', concept.d, concept.input);
  const hub = await drawn('l2-hub', i => named(i, '소속', undefined, '소속'));
  checkLines('l2-hub named', hub.d, hub.input);
  checkLabels('l2-hub named', hub.d, hub.input);
});

test('a long name wraps at the shared label width (240px) instead of widening the gutter without bound or shrinking', async () => {
  const long = '주문이 결제 완료로 확정되면 사용자에게 영수증을 보내고 적립금을 더한다';
  const { input, d } = await drawn('l2-logical', i => named(i, long));
  checkLines('l2-logical long name', d, input);
  checkLabels('l2-logical long name', d, input);
  const l = d.labels[0];
  assert.ok(l.box.w <= 240 + 16, `wrapped: ${l.box.w}px wide`);
  assert.ok(l.box.h >= 30, `more than one line: ${l.box.h}px tall`);
});

test('names add nothing to the legend', async () => {
  const plain = (await drawn('l2-twofk')).d.legend.map(l => l.item);
  const withNames = (await drawn('l2-twofk', i => named(i, '구매자', '판매자'))).d.legend.map(l => l.item);
  assert.deepEqual(withNames, plain);
});

test('same input, same bytes', async () => {
  const input = await load('l3-self');
  assert.equal((await draw(input)).svg, (await draw(input)).svg);
});
