// Flowchart layer 2 (task 흐름도-엔진): loops. An edge to an earlier step in the list is a loop. It leaves its step on
// the left, climbs the shared gutter at the far left of the picture, and enters the target from the left. The longer
// loop runs outside the shorter one; loops take their colour from their track (inner first): orange, purple, ink, and
// the arrowhead and the arrival label (why it goes back) wear the same colour. Several loops into one box enter at
// different heights; several loops out of one decision share its left stem.
// The input order is the drawing order: an edge to an earlier step must be a way back (its target leads forward to
// its source), otherwise the agent is told to put the steps in flow order.
import test from 'node:test';
import assert from 'node:assert/strict';
import { backward, checkDrawing, checkLoops, draw, drawn, load, refused } from './helpers/flowchart.mjs';
import { json } from './helpers/component.mjs';

for (const name of ['l2-one-lane', 'l2-into-decision', 'l2-shared-target', 'l2-shorts']) {
  test(`flowchart ${name}: loops climb the left gutter and enter from the left, nothing drawn through anything`, async () => {
    const input = await load(name);
    const { d } = await drawn(input);
    checkDrawing(input, d);
    checkLoops(input, d);
  });
}

test('flowchart: the shorts workflow keeps all 11 loops', async () => {
  const input = await load('l2-shorts');
  assert.equal(backward(input).size, 11);
  const { d } = await drawn(input);
  assert.equal(d.edges.filter(e => e.kind === 'loop').length, 11);
});

test('flowchart: one lane, the gutter is still left of the lane', async () => {
  const input = await load('l2-one-lane');
  const { d } = await drawn(input);
  const L = checkLoops(input, d);
  assert.equal(L.length, 1);
  assert.ok(L[0].x < d.lanes[0].area.x + 24, 'the gutter is at the left edge of the picture');
});

test('flowchart: two loops into one box enter at different heights, far enough apart for their labels', async () => {
  const input = await load('l2-shared-target');
  const { d } = await drawn(input);
  const into = d.edges.filter(e => e.kind === 'loop' && e.to === 't1');
  assert.equal(into.length, 2);
  const [a, b] = into.map(e => e.pts.at(-1)[1]).sort((p, q) => p - q);
  const tallest = Math.max(...d.labels.filter(l => into.some(e => e.i === l.i)).map(l => l.box.h));
  assert.ok(b - a >= tallest, `entry heights ${a}, ${b} are at least a label (${tallest}px) apart`);
});

test('flowchart: three loops back into one decision share its left vertex', async () => {
  const input = await load('l2-into-decision');
  const { d } = await drawn(input);
  const into = d.edges.filter(e => e.kind === 'loop' && e.to === 'q');
  assert.equal(into.length, 3);
  const q = d.steps.find(s => s.id === 'q').shape;
  for (const e of into) assert.ok(Math.abs(e.pts.at(-1)[1] - (q.y + q.h / 2)) <= 1.5, `loop ${e.i} enters the decision at its left vertex`);
});

test('flowchart: same input with loops, same bytes', async () => {
  const input = await load('l2-shorts');
  assert.equal((await draw(input)).svg, (await draw(input)).svg);
});

test('flowchart input: a loop needs a label (why it goes back)', async () => {
  const input = await load('l2-one-lane');
  delete input.edges[4].label;
  refused((await draw(input)).result, 'edges[4].label');
});

test('flowchart input: an edge up the list that is not a way back asks for flow order', async () => {
  // 배포 listed before the decision that leads to it: d1 -> t3 points up the list, but t3 never leads back to d1.
  const input = await load('l2-one-lane');
  const t3 = input.steps.splice(4, 1)[0];
  input.steps.splice(3, 0, t3);
  const { result } = await draw(input);
  refused(result, 'edges[3]');
  assert.match(json(result).error.message, /흐름 순서/);
});
