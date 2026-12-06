// Inner tests of the flowchart grid plan (pure, no browser): which route each edge takes and the tracks it needs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { planFlowchart } from '../src/flowchart-layout.mjs';

const load = async name => JSON.parse(await readFile(resolve(import.meta.dirname, `fixtures/flowchart-cases/${name}.json`), 'utf8'));
const routes = plan => plan.edges.map(e => e.route);

test('plan: a skip inside the lane goes by the bypass lane, the rest runs straight', async () => {
  const plan = planFlowchart(await load('l1-one-lane'));
  assert.deepEqual(routes(plan), ['straight', 'straight', 'straight', 'bypass', 'straight', 'straight']);
  assert.deepEqual(plan.bypassTracks, [1]);
});

test('plan: a decision leaves by its left corner for a lane on the left when that column is free', async () => {
  const plan = planFlowchart(await load('l1-ends'));
  assert.deepEqual(routes(plan), ['late', 'straight', 'left', 'left', 'straight', 'straight', 'late', 'late']);
});

test('plan: one step per row, in list order', async () => {
  const input = await load('l1-lanes');
  const plan = planFlowchart(input);
  assert.deepEqual(plan.rows, input.steps.map((_, i) => [i]));
});

test('plan: two edges that would cross inside one channel cannot both keep their columns; the later one takes the bypass lane', () => {
  // a(col 1, row 0) -> d(col 0, row 2) comes down column 1 and turns left under row 1; b(col 0, row 1) -> e(col 1, row 3)
  // comes down column 0 and turns right: each would have to lie above the other in the channel under row 1.
  const input = { diagram: 'flowchart', title: '교차', lanes: [{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }], steps: [
    { id: 'a', kind: 'task', lane: 'y', name: 'a' }, { id: 'b', kind: 'task', lane: 'x', name: 'b' },
    { id: 'd', kind: 'task', lane: 'x', name: 'd' }, { id: 'e', kind: 'task', lane: 'y', name: 'e' }],
  edges: [{ from: 'a', to: 'd' }, { from: 'b', to: 'e' }] };
  const plan = planFlowchart(input);
  assert.ok(plan.edges.some(e => e.route === 'bypass'), JSON.stringify(routes(plan)));
});

test('plan: loops take gutter tracks shortest first, each outside the outermost loop it overlaps', async () => {
  const plan = planFlowchart(await load('l2-into-decision'));
  const tracks = plan.edges.filter(e => e.route === 'loop').map(e => [e.from, e.loopTrack]);
  assert.deepEqual(tracks, [['d1', 0], ['d2', 1], ['d3', 2]]);
  assert.equal(plan.loopTracks, 3);
});

test('plan: a decision that is both the target and the source of loops takes its incoming loop from the top', () => {
  const task = (id, lane) => ({ id, kind: 'task', lane, name: id }), dec = (id, lane) => ({ id, kind: 'decision', lane, name: id });
  const input = { diagram: 'flowchart', title: '고리', lanes: [{ id: 'u', name: 'U' }], steps: [task('a', 'u'), dec('q', 'u'), task('b', 'u'), dec('d', 'u')],
    edges: [{ from: 'a', to: 'q' }, { from: 'q', to: 'b', label: 'x' }, { from: 'q', to: 'a', label: 'y' }, { from: 'b', to: 'd' }, { from: 'd', to: 'q', label: 'z' }] };
  const plan = planFlowchart(input);
  assert.deepEqual(plan.edges.filter(e => e.route === 'loop').map(e => e.entry), ['left', 'top']);
});

test('plan: the branches of a parallel split share one row, so do the ways out of a decision; other steps have their own row', async () => {
  const fork = planFlowchart(await load('l3-fork-lanes'));
  const row = id => fork.steps.find(s => s.id === id).row;
  assert.equal(row('x'), row('y')); assert.equal(row('y'), row('z'));
  assert.ok(row('y2') > row('y') && row('p2') > row('y2'));
  const passing = planFlowchart(await load('l1-passing'));   // the two ways out of a decision stand on one row too (layer 6)
  assert.deepEqual(passing.steps.map(s => s.row), [0, 1, 2, 3, 3, 4]);
});

test('plan: two branches in one lane take two cells of it, in list order; a loop into one of them keeps it on a row of its own', async () => {
  const plan = planFlowchart(await load('l3-evaluation'));
  const [j1, j2] = ['j1', 'j2'].map(id => plan.steps.find(s => s.id === id));
  assert.equal(j1.row, j2.row); assert.equal(j2.col, j1.col + 1);
  const task = (id, lane) => ({ id, kind: 'task', lane, name: id });
  const input = { diagram: 'flowchart', title: '고리', lanes: [{ id: 'u', name: 'U' }, { id: 'w', name: 'W' }], steps: [task('a', 'u'), { id: 'p', kind: 'parallel', lane: 'u' }, task('b', 'u'), task('c', 'w'), task('d', 'u')],
    edges: [{ from: 'a', to: 'p' }, { from: 'p', to: 'b' }, { from: 'p', to: 'c' }, { from: 'b', to: 'd' }, { from: 'c', to: 'd' }, { from: 'd', to: 'c', label: '다시' }] };
  // the loop into c runs along c's row from the gutter at the far left, across the lane of b: they cannot share the row
  assert.deepEqual(planFlowchart(input).steps.map(s => s.row), [0, 1, 2, 3, 4]);
  input.edges.pop();
  assert.deepEqual(planFlowchart(input).steps.map(s => s.row), [0, 1, 2, 2, 3]);
});
