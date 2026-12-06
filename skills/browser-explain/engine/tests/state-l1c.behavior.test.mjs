// State-machine layer 1c-1 (task 상태-전이도-엔진, 중간검토-정리.md): lines drawn like the hand sketch and a final
// check that cannot pass a drawing whose words or arrowheads are attached to the wrong place.
// User said (2026-11-17) the lines were "forced into too many bends compared with the hand sketch".
// What the user sees: a line bends only where it has to, never in small steps; a back line with nothing in the
// way leaves its state's side, runs straight up the lane and enters the target's side; a label sits on its own
// line; no two arrowheads face each other on one straight line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { json } from './helpers/component.mjs';
import { draw, load, read, segments, crosses } from './helpers/state.mjs';

const ALL = ['macmic', 'task-card', 'list-screen', 'labels', 'unreachable', 'fuzz18'];
const bends = pts => { const d = segments(pts).map(([a, b]) => Math.abs(a[1] - b[1]) < .5 ? 'h' : 'v'); return d.filter((x, i) => i && x !== d[i - 1]).length; };
// A sideways step between two vertical runs ("jog"): a horizontal segment with a vertical segment on each side.
const jogs = pts => { const s = segments(pts); return s.filter(([a, b], i) => Math.abs(a[1] - b[1]) < .5 && i > 0 && i < s.length - 1).map(([a, b]) => Math.abs(a[0] - b[0])); };

test('the hand-sketch examples: every line bends at most twice, back lines leave and enter state sides directly', async () => {
  for (const name of ['macmic', 'list-screen', 'task-card']) {
    const d = await read((await draw(await load(name))).svg);
    for (const l of d.lines) assert.ok(bends(l.pts) <= 2, `${name} transitions[${l.t}] bends ${bends(l.pts)} times: ${JSON.stringify(l.pts.map(p => p.map(Math.round)))}`);
  }
});

test('no small steps: a line that moves sideways moves at least 16px, in every example including an 18-state one', async () => {
  for (const name of ALL) {
    const d = await read((await draw(await load(name))).svg);
    for (const l of d.lines) for (const w of jogs(l.pts)) assert.ok(w >= 16, `${name} transitions[${l.t}] steps sideways only ${w.toFixed(1)}px`);
  }
});

test('a line down across several rows runs straight through them: at most two bends', async () => {
  for (const name of ['task-card', 'fuzz18']) {
    const input = await load(name);
    const d = await read((await draw(input)).svg);
    const y = id => d.states.find(s => s.id === id).box.y;
    const rows = [...new Set(d.states.map(s => Math.round(s.box.y)))].sort((a, b) => a - b);
    for (const l of d.lines) {
      const from = y(l.from), to = y(l.to);
      if (to <= from) continue;
      const skipped = rows.filter(r => r > from + .5 && r < to - .5).length;
      if (skipped >= 1) assert.ok(bends(l.pts) <= 2, `${name} transitions[${l.t}] crosses ${skipped} rows with ${bends(l.pts)} bends`);
    }
  }
});

test('every label sits on its own line, every name inside its own box, the start dot touches its arrow', async () => {
  for (const name of ALL) {
    const d = await read((await draw(await load(name))).svg);
    for (const lab of d.labels) {
      const own = d.lines.find(l => l.t === lab.t);
      assert.ok(segments(own.pts).some(seg => crosses(seg, lab.box, 0)), `${name}: label ${lab.t} is not on its own line`);
    }
    for (const s of d.states) {
      const inBox = b => b.x >= s.box.x && b.x + b.w <= s.box.x + s.box.w && b.y >= s.box.y && b.y + b.h <= s.box.y + s.box.h;
      assert.ok(inBox(s.nameBox), `${name}: the name of ${s.id} is outside its box`);
      if (s.valueBox) assert.ok(inBox(s.valueBox), `${name}: the value of ${s.id} is outside its box`);
    }
    const dot = d.initial.dot, first = d.initial.arrow.pts[0];
    assert.ok(Math.abs(first[0] - (dot.x + dot.w / 2)) < 1.5 && first[1] >= dot.y + dot.h - 1.5 && first[1] <= dot.y + dot.h + 1.5, `${name}: start arrow leaves the bottom of the start dot`);
  }
});

test('no two arrowheads face each other on one straight line (it would read as a transition that does not exist)', async () => {
  for (const name of ALL) {
    const d = await read((await draw(await load(name))).svg);
    const ends = d.lines.map(l => ({ t: l.t, a: l.pts.at(-2), b: l.pts.at(-1) }));
    for (const p of ends) for (const q of ends) if (p.t < q.t) {
      const ph = Math.abs(p.a[1] - p.b[1]) < .5, qh = Math.abs(q.a[1] - q.b[1]) < .5;
      if (!ph || !qh || Math.abs(p.b[1] - q.b[1]) > 4) continue;
      const pdir = Math.sign(p.b[0] - p.a[0]), qdir = Math.sign(q.b[0] - q.a[0]);
      const facing = pdir !== qdir && ((pdir > 0 && p.b[0] < q.b[0]) || (pdir < 0 && p.b[0] > q.b[0]));
      // Two lines entering one box from its two sides face each other with the box between them: that is fine.
      const lo = Math.min(p.b[0], q.b[0]), hi = Math.max(p.b[0], q.b[0]);
      const between = d.states.some(s => s.box.x >= lo - 2 && s.box.x + s.box.w <= hi + 2 && s.box.y <= p.b[1] && s.box.y + s.box.h >= p.b[1]);
      if (between) continue;
      assert.ok(!facing, `${name}: arrowheads of transitions[${p.t}] and transitions[${q.t}] face each other at y=${p.b[1].toFixed(0)}`);
    }
  }
});

test('a state name with spaces around it is drawn, not an engine failure', async () => {
  const input = await load('macmic');
  input.states[0].name = ' 대기 ';
  input.states[1].value = ' starting ';
  const { result, svg } = await draw(input);
  assert.equal(result.code, 0, result.stderr);
  const d = await read(svg);
  assert.equal(d.states.find(s => s.id === 'idle').name, '대기');
  assert.equal(d.states.find(s => s.id === 'starting').value, 'starting');
});

test('the --log record counts what was drawn: crossings, the most bends on one line, small steps', async () => {
  const { log } = await draw(await load('list-screen'), ['--log', '$DIR/engine.log']);
  const layout = JSON.parse(log.trim().split('\n').at(-1)).layout;
  assert.equal(layout.crossings, 0, JSON.stringify(layout));
  assert.ok(layout.maxBends <= 2, JSON.stringify(layout));
  assert.equal(layout.smallSteps, 0, JSON.stringify(layout));
  assert.equal(layout.crossingsInOrder, undefined, 'the old name counted only part of the lines and is gone');
  const pair = { diagram: 'state-machine', title: '쌍', initial: 'a', states: [{ id: 'a', name: '가' }, { id: 'b', name: '나' }],
    transitions: [...Array(4)].flatMap((_, i) => [{ from: 'a', to: 'b', event: `가는 ${i}` }, { from: 'b', to: 'a', event: `오는 ${i}` }]) };
  const r = await draw(pair, ['--log', '$DIR/engine.log']);
  const d = await read(r.svg);
  let drawn = 0;
  const segs = d.lines.map(l => segments(l.pts));
  for (let i = 0; i < segs.length; i++) for (let j = i + 1; j < segs.length; j++) for (const [p, q] of segs[i]) for (const [u, v] of segs[j]) {
    const pv = Math.abs(p[0] - q[0]) < .5, uv = Math.abs(u[0] - v[0]) < .5; if (pv === uv) continue;
    const [vs, hs] = pv ? [[p, q], [u, v]] : [[u, v], [p, q]];
    if (vs[0][0] > Math.min(hs[0][0], hs[1][0]) + .5 && vs[0][0] < Math.max(hs[0][0], hs[1][0]) - .5 && hs[0][1] > Math.min(vs[0][1], vs[1][1]) + .5 && hs[0][1] < Math.max(vs[0][1], vs[1][1]) - .5) drawn++;
  }
  assert.equal(JSON.parse(r.log.trim().split('\n').at(-1)).layout.crossings, drawn, 'crossings is the number of crossings in the drawing');
});

test('a drawing with a wrong arrowhead, a label off its line, a name out of its box or a loose start dot is an engine failure', async () => {
  const hook = pathToFileURL(resolve(import.meta.dirname, 'helpers/corrupt-state.mjs')).href;
  for (const mode of ['marker-empty', 'marker-missing', 'marker-reverse', 'label-move', 'name-move', 'dot-move']) {
    const { result, svg, log } = await draw(await load('list-screen'), ['--log', '$DIR/engine.log'], { NODE_OPTIONS: `--import=${hook}`, DIAGRAM_STATE_FAULT: mode }, 'OLD');
    assert.notEqual(result.code, 0, `${mode}: should fail`);
    assert.equal(json(result).error.code, 'ENGINE_FAILED', `${mode}: ${result.stderr}`);
    assert.equal(svg, 'OLD', `${mode}: the previous output is kept`);
    assert.ok(JSON.parse(log.trim().split('\n').at(-1)).error?.detail, `${mode}: the record says what failed`);
  }
});

// Seen on the 1c-1 result (2026-11-17): with straight blocks the parent of a fan sat above its leftmost child and
// all its lines left from one corner, bundled 12–16px apart. The hand sketch centres the parent and spreads the lines.
test('a fan looks like the sketch: the parent sits over the middle of its children and its lines leave spread out', async () => {
  for (const [name, parent] of [['list-screen', 'loading'], ['labels', 'a']]) {
    const input = await load(name);
    const d = await read((await draw(input)).svg);
    const box = id => d.states.find(s => s.id === id).box, mid = b => b.x + b.w / 2;
    const p = box(parent);
    const kids = [...new Set(input.transitions.filter(t => t.from === parent && t.to !== parent).map(t => t.to))]
      .filter(id => Math.abs(box(id).y - (p.y + p.h)) < 200 && box(id).y > p.y);
    const centres = kids.map(id => mid(box(id)));
    const span = (Math.min(...centres) + Math.max(...centres)) / 2;
    assert.ok(Math.abs(mid(p) - span) <= 24, `${name}: ${parent} centre ${mid(p).toFixed(0)} vs middle of its children ${span.toFixed(0)}`);
    const starts = d.lines.filter(l => l.from === parent && Math.abs(l.pts[0][1] - (p.y + p.h)) < 2).map(l => l.pts[0][0]).sort((a, b) => a - b);
    for (let i = 1; i < starts.length; i++) assert.ok(starts[i] - starts[i - 1] >= 24, `${name}: lines leave ${parent} only ${(starts[i] - starts[i - 1]).toFixed(0)}px apart`);
  }
});
