// ERD review layer 4 (task ERD-엔진, second final review): small and uneven inputs.
// - Ordinary inputs with fewer than 12 tables draw (they failed with ENGINE_FAILED while another layout would work).
// - A concept table that grows to fit its relation ends never covers the table stacked before it.
// - Drawings of 5 or more tables stay within 2.5 times wider than tall (or taller than wide) even when the chain is
//   short, one table is much taller than the rest, or one relation has a long name. Two to four tables side by side
//   are the natural reading and are not held to the ratio here.
// Inputs are the reviewers' reproductions (리뷰-최종2-1.md R1·R2, 리뷰-최종2-2.md N2·N3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, draw, read, checkLines, checkLabels } from './helpers/erd.mjs';

const ratioOf = d => Math.max(d.vb.w / d.vb.h, d.vb.h / d.vb.w);

async function drawsCleanly(name, input) {
  const { result, svg } = await draw(input);
  assert.equal(result.code, 0, `${name}: ${result.stdout}${result.stderr}`);
  const d = await read(svg);
  checkLines(name, d, input);
  checkLabels(name, d, input);
  return d;
}

const DRAWS = [
  ['r4-named7-routing', 'seven tables, one relation with a three-line name'],
  ['r4-concept6-shared-stub', 'six concept tables, self references, changes and a three-line name'],
  ['r4-concept-stacking', 'a standalone table before a table with four self references'],
];

for (const [name, what] of DRAWS) {
  test(`${name} (${what}): draws cleanly`, async () => { await drawsCleanly(name, await load(name)); });
}

test('a grown concept table never covers the table before it, in either order', async () => {
  const input = await load('r4-concept-stacking');
  for (const tables of [input.tables, [...input.tables].reverse()]) {
    const d = await drawsCleanly('r4-concept-stacking', { ...input, tables });
    const boxes = d.tables.map(t => t.box);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      const apart = a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
      assert.ok(apart, `tables ${d.tables[i].id} and ${d.tables[j].id} overlap`);
    }
  }
});

const RATIO = [
  ['r4-chain5', 'a chain of 5 (was 3.29)'],
  ['r4-chain8', 'a chain of 8 (was 5.83)'],
  ['r4-chain11', 'a chain of 11 (was 8.47)'],
  ['r4-rbac5', 'users, roles and permissions, 5 tables (was 3.60)'],
  ['r4-rbac5-onelong', 'the same with one long relation name (was 6.04)'],
  ['r4-chain6-onelong', 'a chain of 6 with one long relation name (was 7.97)'],
  ['r4-concept-shop8', 'a concept shop of 8 with names (was 4.96)'],
  ['r4-mixed11', 'a hub, a chain and standalone tables, 11 (was 3.08)'],
  ['r4-long-names6', 'six tables with long names (was 3.75)'],
  ['r4-l5-chain-onetall', 'a chain of 20 where one table has 20 more columns (was 8.54)'],
  ['r4-chain-branch-onetall', 'a branched chain where one table has 20 more columns (was 4.18)'],
  ['r4-chain14-onetall', 'a chain of 14 where one table has 28 columns (was 5.02)'],
  ['r4-l5-tenant-onetall', 'the multi-tenant shop where users has 20 more columns (was 4.28)'],
];

for (const [name, what] of RATIO) {
  test(`${name} (${what}): draws cleanly within 2.5 times`, async () => {
    const d = await drawsCleanly(name, await load(name));
    assert.ok(ratioOf(d) <= 2.5, `${name}: ${d.vb.w}×${d.vb.h} (ratio ${ratioOf(d).toFixed(2)})`);
  });
}
