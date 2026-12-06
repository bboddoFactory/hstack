// Flowchart layer 5 (task 흐름도-엔진): the two originals and the limits.
// l5-shorts-original and l5-evaluation-original carry the same steps, lanes, words, numbers and edges as the two
// hand-made swimlanes they come from (side-income youtube-workflow/흐름.html, hstack hstack-evaluation/설계.html),
// with only the accepted changes: no grouping region, no tried/untried marks, 편 시작 as a task, second lines folded
// into the name or a note, "?" open points as notes. The engine draws both with nothing on top of anything.
// The limits (lanes 8, steps 60, edges 120) are set by the largest inputs that still draw: the shorts twice over and
// a dense 60-step input with 55 loops. The --log record says what the layout came out as.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { checkDrawing, draw, drawn, load, refused, segs, horiz, vert } from './helpers/flowchart.mjs';

for (const name of ['l5-shorts-original', 'l5-evaluation-original', 'l5-shorts-twice', 'l5-limit-dense']) {
  test(`flowchart ${name}: drawn whole, nothing on top of anything`, async () => {
    const input = await load(name);
    const { d } = await drawn(input);
    checkDrawing(input, d, { rows: 'shared' });
    assert.equal(d.notes.length, input.steps.filter(s => s.note).length, `${name}: every note drawn`);
  });
}

test('flowchart: the shorts original keeps its 11 ways back, its decision numbers and the repeated 12b', async () => {
  const input = await load('l5-shorts-original');
  const { d } = await drawn(input);
  assert.equal(d.edges.filter(e => e.kind === 'loop').length, 11);
  assert.deepEqual(d.steps.filter(s => s.kind === 'decision').map(s => s.number).sort((a, b) => a - b), ['6', '8', '10', '13', '16', '18', '20']);
  assert.equal(d.steps.filter(s => s.number === '12b').length, 2, 'the original numbers both 12b steps 12b');
});

test('flowchart input: edges over 120 are refused', async () => {
  const input = await load('l5-limit-dense');
  for (let k = 0; input.edges.length <= 120; k++) input.edges.push({ from: `q${k}`, to: `t${k}`, label: `또 ${k}` });
  refused((await draw(input)).result, 'edges', 'LIMIT_EXCEEDED');
});

// Crossings as the record counts them: a horizontal piece of one edge and a vertical piece of another meeting at a
// point inside both (not at an end of either); one meeting point counts once.
function crossings(d) {
  const seen = new Set();
  for (const A of d.edges) for (const B of d.edges) {
    if (A === B) continue;
    for (const h of segs(A.pts).filter(horiz)) for (const v of segs(B.pts).filter(vert)) {
      const x = v[0][0], y = h[0][1];
      const inH = x > Math.min(h[0][0], h[1][0]) + 1 && x < Math.max(h[0][0], h[1][0]) - 1;
      const inV = y > Math.min(v[0][1], v[1][1]) + 1 && y < Math.max(v[0][1], v[1][1]) - 1;
      if (inH && inV) seen.add(`${Math.round(x)},${Math.round(y)}`);
    }
  }
  return seen.size;
}

test('flowchart --log: the layout record says rows, lane widths, tracks, crossings and size', async () => {
  const input = await load('l5-shorts-original');
  const { result, svg, log } = await draw(input, ['--log', '$DIR/engine.log']);
  assert.equal(result.code, 0, result.stderr);
  const record = JSON.parse(log.trim().split('\n').at(-1)), L = record.layout;
  const { d } = await drawn(input);
  assert.equal(record.ok, true);
  assert.equal(typeof L.rows, 'number'); assert.ok(L.rows > 0);
  assert.equal(L.laneWidths.length, input.lanes.length, 'a width per lane');
  assert.equal(L.loopTracks, 4, 'the shorts loops need 4 tracks (design 8, hand count)');
  assert.equal(L.width, d.vb.w, 'width is the picture width'); assert.equal(L.height, d.vb.h, 'height is the picture height');
  assert.equal(L.crossings, crossings(d), `crossings counted as drawn (record ${L.crossings})`);
  assert.ok(svg.length > 0);
});
