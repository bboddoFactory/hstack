// State-machine layer 2 (task 상태-전이도-엔진): self-transitions and final states.
// What the user sees: a transition from a state back to itself is a right-angled loop on the state's right side;
// several loops on one state stack top to bottom and the box grows to hold them. A transition with final: true ends
// in its own bullseye (UML final state) below the state it leaves; the legend explains the bullseye.
import test from 'node:test';
import assert from 'node:assert/strict';
import { json } from './helpers/component.mjs';
import { draw, load, read, refused, segments, crosses, overlap, onEdge, labelText } from './helpers/state.mjs';

const bends = pts => { const d = segments(pts).map(([a, b]) => Math.abs(a[1] - b[1]) < .5 ? 'h' : 'v'); return d.filter((x, i) => i && x !== d[i - 1]).length; };

test('the recording example draws: the save-failure loop, the app-exit bullseye, every label as given', async () => {
  const input = await load('recording');
  const { result, svg } = await draw(input);
  assert.equal(result.code, 0, `${result.stdout}${result.stderr}`);
  const d = await read(svg);
  assert.equal(d.lines.length, input.transitions.length, 'one line per transition, the final one included');
  for (const [i, t] of input.transitions.entries()) {
    const label = d.labels.find(l => l.t === String(i));
    if (labelText(t)) assert.equal(label?.text, labelText(t), `transitions[${i}] label`);
  }
  assert.equal(d.finals.length, 1, 'one bullseye for the one final transition');
});

test('a self-transition is a right-angled loop on the right side of its state, two bends, arrow back into that side', async () => {
  for (const name of ['recording', 'loops']) {
    const input = await load(name);
    const d = await read((await draw(input)).svg);
    for (const [i, t] of input.transitions.entries()) {
      if (t.to !== t.from) continue;
      const line = d.lines.find(l => l.t === String(i)), box = d.states.find(s => s.id === t.from).box;
      const right = box.x + box.w;
      assert.equal(line.from, t.from); assert.equal(line.to, t.from);
      assert.ok(Math.abs(line.pts[0][0] - right) < 2, `${name} transitions[${i}] leaves the right side`);
      assert.ok(Math.abs(line.head[0] - right) < 2, `${name} transitions[${i}] comes back into the right side`);
      assert.ok(line.head[1] > box.y && line.head[1] < box.y + box.h && line.pts[0][1] > box.y && line.pts[0][1] < box.y + box.h, `${name} transitions[${i}] both ends within the box's height`);
      assert.ok(line.pts.every(p => p[0] >= right - 2), `${name} transitions[${i}] stays right of the box`);
      assert.equal(bends(line.pts), 2, `${name} transitions[${i}] is a plain loop`);
      if (labelText(t)) {
        const label = d.labels.find(l => l.t === String(i));
        assert.ok(label.box.x >= right, `${name} transitions[${i}] label sits right of the box`);
      }
    }
  }
});

test('several loops on one state stack without touching, the box grows to hold them, their labels do not overlap', async () => {
  const input = await load('loops');
  const d = await read((await draw(input)).svg);
  const box = d.states.find(s => s.id === 'a').box, plain = d.states.find(s => s.id === 'c').box;
  const loops = input.transitions.map((t, i) => [t, i]).filter(([t]) => t.from === 'a' && t.to === 'a').map(([, i]) => d.lines.find(l => l.t === String(i)));
  assert.equal(loops.length, 3);
  const spans = loops.map(l => [Math.min(...l.pts.map(p => p[1])), Math.max(...l.pts.map(p => p[1]))]).sort((p, q) => p[0] - q[0]);
  for (let k = 1; k < spans.length; k++) assert.ok(spans[k][0] >= spans[k - 1][1] + 8, `loops ${JSON.stringify(spans)} stack 8px apart`);
  assert.ok(box.h > plain.h, `the state with three loops is taller (${box.h}) than a plain one (${plain.h})`);
  const labels = d.labels.filter(l => loops.some(x => x.t === l.t));
  for (const p of labels) for (const q of labels) if (p !== q) assert.ok(!overlap(p.box, q.box), `loop labels ${p.t} and ${q.t} overlap`);
});

test('each final transition ends in its own bullseye below its state; the legend explains it', async () => {
  for (const name of ['recording', 'loops']) {
    const input = await load(name);
    const d = await read((await draw(input)).svg);
    const finals = input.transitions.map((t, i) => [t, i]).filter(([t]) => t.final);
    assert.equal(d.finals.length, finals.length, `${name}: one bullseye per final transition`);
    for (const [t, i] of finals) {
      const f = d.finals.find(x => x.t === String(i)), line = d.lines.find(l => l.t === String(i)), from = d.states.find(s => s.id === t.from).box;
      assert.ok(f, `${name} transitions[${i}] has its bullseye`);
      assert.equal(f.circles.length, 2, `${name} transitions[${i}]: ring and filled dot`);
      assert.ok(f.box.y >= from.y + from.h, `${name} transitions[${i}]: bullseye below ${t.from}`);
      assert.ok(onEdge(line.pts[0], from), `${name} transitions[${i}] leaves ${t.from}`);
      assert.ok(onEdge(line.head, f.box, 3) && Math.abs(line.head[1] - f.box.y) < 3, `${name} transitions[${i}]: arrow into the top of its bullseye`);
      assert.equal(line.to, null, `${name} transitions[${i}]: a final line has no data-to state`);
    }
    const legend = d.legend.map(x => x.item);
    assert.ok(legend.includes('final'), `${name}: legend has the final state`);
  }
  const noFinal = await read((await draw(await load('macmic'))).svg);
  assert.ok(!noFinal.legend.some(x => x.item === 'final'), 'no final, no final in the legend');
});

test('loops and bullseyes keep the layer 1 promises: nothing runs through a box or bullseye, no label collisions, all readable', async () => {
  for (const name of ['recording', 'loops']) {
    const d = await read((await draw(await load(name))).svg);
    const blocks = [...d.states.map(s => [s.id, s.box]), ...d.finals.map(f => [`final ${f.t}`, f.box])];
    for (const line of d.lines) for (const seg of segments(line.pts)) for (const [id, b] of blocks) {
      if (id === line.from || id === `final ${line.t}`) continue;
      if (line.to === id) continue;
      assert.ok(!crosses(seg, b), `${name} transitions[${line.t}] runs through ${id}`);
    }
    for (const p of d.labels) {
      for (const [id, b] of blocks) assert.ok(!overlap(p.box, b), `${name} label ${p.t} on ${id}`);
      for (const q of d.labels) if (p !== q) assert.ok(!overlap(p.box, q.box), `${name} labels ${p.t} and ${q.t} overlap`);
      for (const line of d.lines) if (line.t !== p.t) for (const seg of segments(line.pts)) assert.ok(!crosses(seg, p.box, 0), `${name} transitions[${line.t}] runs through label ${p.t}`);
    }
    for (const t of d.texts) assert.ok(t.size >= 13, `${name}: "${t.s}" ${t.size}px`);
  }
});

test('a right outside lane, when chosen, runs outside the loops', async () => {
  // b loops on itself and also goes back up to a; whichever way the back line takes, it must not cut a loop.
  const d = await read((await draw(await load('loops'))).svg);
  const loopLines = d.lines.filter(l => l.from === l.to && l.from);
  for (const l of d.lines) if (!loopLines.includes(l)) for (const seg of segments(l.pts)) for (const loop of loopLines) for (const ls of segments(loop.pts)) {
    const [p, q] = seg, [u, v] = ls, pv = Math.abs(p[0] - q[0]) < .5, uv = Math.abs(u[0] - v[0]) < .5;
    if (pv === uv) continue;
    const [vs, hs] = pv ? [[p, q], [u, v]] : [[u, v], [p, q]];
    const hit = vs[0][0] > Math.min(hs[0][0], hs[1][0]) + .5 && vs[0][0] < Math.max(hs[0][0], hs[1][0]) - .5 && hs[0][1] > Math.min(vs[0][1], vs[1][1]) + .5 && hs[0][1] < Math.max(vs[0][1], vs[1][1]) - .5;
    assert.ok(!hit, `transitions[${l.t}] cuts the loop transitions[${loop.t}]`);
  }
});

test('to and final together, or final other than true, are refused with their path', async () => {
  const input = await load('recording');
  const both = structuredClone(input); both.transitions[6].to = 'idle';
  refused((await draw(both)).result, 'transitions[6].final');
  const no = structuredClone(input); no.transitions[6].final = 'yes';
  refused((await draw(no)).result, 'transitions[6].final');
});

test('same input, same bytes', async () => {
  const a = await draw(await load('loops')), b = await draw(await load('loops'));
  assert.equal(a.result.code, 0, a.result.stderr);
  assert.equal(a.svg, b.svg);
});
