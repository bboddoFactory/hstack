// ERD review layer 3 (task ERD-엔진, final review F10): the readable shape (no more than 2.5 times wider than tall or
// taller than wide) holds for shapes beyond the exact hub and the exact chain: a chain with a branch, a chain joined
// twice, standalone tables (settings, migrations), self references along a chain, a hub with grandchildren, and two
// unrelated groups in one drawing. Inputs are the reviewer's reproductions (리뷰-최종-2.md F10) and one built here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, draw, read, checkLines, checkLabels } from './helpers/erd.mjs';

const ratioOf = d => Math.max(d.vb.w / d.vb.h, d.vb.h / d.vb.w);

async function readable(name, input) {
  const { result, svg } = await draw(input);
  assert.equal(result.code, 0, `${name}: ${result.stdout}${result.stderr}`);
  const d = await read(svg);
  checkLines(name, d, input);
  checkLabels(name, d, input);
  assert.ok(ratioOf(d) <= 2.5, `${name}: ${d.vb.w}×${d.vb.h} (ratio ${ratioOf(d).toFixed(2)})`);
}

const CASES = [
  ['r3-e3-chain-branch', 'a chain of 18 with one branch (was 6.81)'],
  ['r3-e3b-chain-twofk', 'a chain where one pair is joined by two keys (was 10.91)'],
  ['r3-e4-standalone', 'four related tables and eight standalone ones (was 6.45)'],
  ['r3-e6-self-chain20', 'a chain of 20, each with a self reference (was 26.1)'],
  ['r3-t59-self-chain30', 'a chain of 30, each with a self reference (was 79.6)'],
  ['r3-e2-hub-near-star', 'a hub with three grandchildren (was 1.43, stays readable)'],
];

for (const [name, what] of CASES) {
  test(`${name} (${what}): draws cleanly within 2.5 times`, async () => readable(name, await load(name)));
}

test('two unrelated groups in one drawing: draws cleanly within 2.5 times', async () => {
  const a = await load('r2-small4'), b = await load('r2-m3-company');
  const input = { ...a, title: '두 묶음', tables: [...a.tables, ...b.tables], relations: [...a.relations, ...b.relations] };
  await readable('two groups', input);
});
