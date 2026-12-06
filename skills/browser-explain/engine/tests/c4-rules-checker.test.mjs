// The rule checker (scripts/c4-rules.mjs) is the main agent's ruler for every "the drawing got better" claim,
// so it is tested on hand-built geometry where the right answer is known. Both cases were missed before the
// final review: the "middle box" exemption looked at one axis only, and R2 did not see a pair crossing itself.
import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluate} from '../scripts/c4-rules.mjs';

const box = (id, x, y) => ({id, shape: {x, y, w: 100, h: 100}, box: {x, y, w: 100, h: 100}, content: {x: x + 10, y: y + 10, w: 80, h: 80}});
const wire = (index, from, to, points, kind = 'request', pair = null) => ({index, from, to, kind, pair, points: points.map(([x, y]) => ({x, y}))});
const far = (g, edge) => evaluate(g).details.R3.filter(v => v.edge === edge && v.why.includes('떨어짐'));

// A and B are 400px apart in one row; D/E set a 100px neighbour gap, so one more cell is 300px.
const row = [box('A', 0, 0), box('B', 500, 0), box('D', 0, 200), box('E', 200, 200)];

test('a box linked to both ends excuses a long gap only when it really sits in that gap', () => {
  const below = {width: 700, height: 1200, labels: {}, boundary: null, nodes: [...row, box('C', 250, 1000)], edges: [
    wire(0, 'A', 'B', [[100, 50], [500, 50]]),
    wire(1, 'A', 'C', [[50, 100], [50, 1050], [250, 1050]]),
    wire(2, 'B', 'C', [[550, 100], [550, 1050], [350, 1050]]),
  ]};
  assert.equal(far(below, 0).length, 1, 'C is 900px below the A–B row, not between A and B: A–B is far');

  const between = {width: 700, height: 400, labels: {}, boundary: null, nodes: [...row, box('C', 250, 0)], edges: [
    wire(0, 'A', 'B', [[100, 30], [130, 30], [130, -20], [470, -20], [470, 30], [500, 30]]),
    wire(1, 'A', 'C', [[100, 70], [250, 70]]),
    wire(2, 'C', 'B', [[350, 70], [500, 70]]),
  ]};
  assert.deepEqual(far(between, 0), [], 'C sits between A and B and is linked to both: the gap is the chain, not wasted room');
});

test('R2 flags a request/result pair whose two wires cross each other', () => {
  const ends = [box('A', 0, 550), box('B', 50, 50)];
  const crossing = {width: 700, height: 700, labels: {}, boundary: null, nodes: ends, edges: [
    wire(0, 'A', 'B', [[100, 600], [500, 600], [500, 100], [150, 100]], 'request', '7'),
    wire(1, 'B', 'A', [[150, 124], [524, 124], [524, 624], [100, 624]], 'result', '7'),
  ]};
  assert.ok(evaluate(crossing).details.R2.some(v => v.why.includes('교차')), 'the result wire crosses the request wire at (500,124)');

  const nested = {...crossing, edges: [
    crossing.edges[0],
    wire(1, 'B', 'A', [[150, 76], [524, 76], [524, 624], [100, 624]], 'result', '7'),
  ]};
  assert.deepEqual(evaluate(nested).details.R2, [], 'the same pair running around the outside never crosses: fine even though the order flips at the bend');
});
