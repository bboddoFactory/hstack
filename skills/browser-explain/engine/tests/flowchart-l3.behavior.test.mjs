// Flowchart layer 3 (task 흐름도-엔진): parallel and shared rows. A `parallel` step is the BPMN parallel gateway (a
// diamond with +); one in and several out splits the flow, several in and one out joins it. Branches that split at
// the same point stand side by side on one row: a step's row is the later of the previous step's row and one below
// the latest step leading into it. Two branches in the same lane share it in cells, left to right in list order.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDrawing, draw, drawn, load, refused } from './helpers/flowchart.mjs';

const step = (d, id) => d.steps.find(s => s.id === id);
const sameRow = (a, b) => Math.min(a.shape.y + a.shape.h, b.shape.y + b.shape.h) - Math.max(a.shape.y, b.shape.y) > 0;
const below = (a, b) => a.shape.y >= b.shape.y + b.shape.h;   // a entirely below b

for (const name of ['l3-fork-lanes', 'l3-evaluation', 'l3-shorts']) {
  test(`flowchart ${name}: parallel splits and joins, nothing drawn through anything`, async () => {
    const input = await load(name);
    const { d } = await drawn(input);
    checkDrawing(input, d, { rows: 'shared' });
    for (const s of input.steps.filter(s => s.kind === 'parallel')) {
      const g = step(d, s.id);
      assert.equal(g.tag, 'polygon', `${name}: ${s.id} is a diamond`);
      assert.ok(Math.abs(g.shape.w - 50) <= 1 && Math.abs(g.shape.h - 50) <= 1, `${name}: ${s.id} is 50x50`);
      assert.equal(g.name, '', `${name}: ${s.id} has no words`);
    }
  });
}

test('flowchart: three branches of one split stand on one row, a step after two of them goes below both', async () => {
  const input = await load('l3-fork-lanes');
  const { d } = await drawn(input);
  const [x, y, z, y2] = ['x', 'y', 'z', 'y2'].map(id => step(d, id));
  assert.ok(sameRow(x, y) && sameRow(y, z), 'x, y, z on one row');
  assert.ok(below(y2, y) && below(y2, z), 'y2 below both y and z');
});

test('flowchart: two branches in one lane share it in cells, list order left to right', async () => {
  const input = await load('l3-evaluation');
  const { d } = await drawn(input);
  const j1 = step(d, 'j1'), j2 = step(d, 'j2'), lane = d.lanes.find(l => l.id === 'j').area;
  assert.ok(sameRow(j1, j2), 'Claude 쪽 and OpenAI 쪽 on one row');
  assert.ok(j1.shape.x + j1.shape.w <= j2.shape.x, 'Claude 쪽 (first in the list) on the left');
  for (const g of [j1, j2]) assert.ok(g.shape.x >= lane.x && g.shape.x + g.shape.w <= lane.x + lane.w, `${g.id} inside its lane`);
});

test('flowchart: the shorts split (12a, 12b) shares a row; 12c follows 12b below', async () => {
  const input = await load('l3-shorts');
  const { d } = await drawn(input);
  assert.ok(sameRow(step(d, 'n12a'), step(d, 'n12b')), '12a and 12b on one row');
  assert.ok(below(step(d, 'n12c'), step(d, 'n12b')), '12c below 12b');
  assert.equal(d.edges.filter(e => e.kind === 'loop').length, 11, 'all 11 loops still drawn');
});

test('flowchart: same input with parallel, same bytes', async () => {
  const input = await load('l3-shorts');
  assert.equal((await draw(input)).svg, (await draw(input)).svg);
});

test('flowchart input: a parallel step has no name and no number', async () => {
  const named = await load('l3-fork-lanes');
  named.steps[2].name = '동시에';
  refused((await draw(named)).result, 'steps[2].name');
  const numbered = await load('l3-fork-lanes');
  numbered.steps[2].number = '3';
  refused((await draw(numbered)).result, 'steps[2].number');
});
