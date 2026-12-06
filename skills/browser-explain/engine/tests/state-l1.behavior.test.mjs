// State-machine layer 1 (task 상태-전이도-엔진): input, states and transitions.
// The agent gives a title, its states and the transitions between them; the engine lays them out top to bottom
// (UML state machine notation) with no coordinates from the agent. Self-transitions, final states and change marks
// come in later layers, so this layer still refuses them (what is not drawn yet is not accepted).
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { json } from './helpers/component.mjs';
import { draw, load, read, refused, onEdge, overlap, segments, crosses, labelText } from './helpers/state.mjs';

const EXAMPLES = ['macmic', 'task-card', 'list-screen'];

test('state input: wrong or not-yet-supported input is refused with its path', async () => {
  const cases = [
    [i => { i.color = 'red'; }, 'input.color'],
    [i => { delete i.title; }, 'title'],
    [i => { i.title = ' '; }, 'title'],
    [i => { i.subject = { name: i.title, kind: '화면' }; }, 'input.subject'],
    [i => { i.states = []; }, 'states'],
    [i => { i.states[0].color = 'red'; }, 'states[0].color'],
    [i => { i.states[1].id = 'idle'; }, 'states[1].id'],
    [i => { delete i.states[0].name; }, 'states[0].name'],
    [i => { i.states[0].value = ''; }, 'states[0].value'],
    [i => { delete i.initial; }, 'initial'],
    [i => { i.initial = 'nope'; }, 'initial'],
    [i => { i.transitions = {}; }, 'transitions'],
    [i => { i.transitions[0].color = 'red'; }, 'transitions[0].color'],
    [i => { i.transitions[0].from = 'nope'; }, 'transitions[0].from'],
    [i => { i.transitions[0].to = 'nope'; }, 'transitions[0].to'],
    [i => { delete i.transitions[0].to; }, 'transitions[0].to'],
    [i => { i.transitions[0].event = ''; }, 'transitions[0].event'],
    [i => { delete i.transitions[1].event; i.transitions[1].sender = '사용자'; }, 'transitions[1].sender'],
    [i => { i.transitions.push({ ...i.transitions[0] }); }, `transitions[6]`],
    // Layer 2: self-transitions and final are drawn now; to and final together, or final other than true, are wrong.
    [i => { i.transitions[0].final = true; }, 'transitions[0].final'],
    [i => { delete i.transitions[0].to; i.transitions[0].final = false; }, 'transitions[0].final'],
    // Layer 3 draws change marks; only new, changed and removed are change values.
    [i => { i.states[0].change = 'deleted'; }, 'states[0].change'],
    [i => { i.transitions[0].change = ''; }, 'transitions[0].change'],
  ];
  for (const [change, target] of cases) {
    const input = await load('macmic'); change(input);
    refused((await draw(input)).result, target);
  }
});

test('the three examples draw: every state and every transition from the input, nothing more', async () => {
  for (const name of EXAMPLES) {
    const input = await load(name);
    const { result, svg } = await draw(input);
    assert.equal(result.code, 0, `${name}: ${result.stdout}${result.stderr}`);
    assert.equal(json(result).ok, true);
    const d = await read(svg);
    assert.deepEqual(d.states.map(s => s.id).sort(), input.states.map(s => s.id).sort(), `${name}: one box per state`);
    for (const s of input.states) {
      const got = d.states.find(x => x.id === s.id);
      assert.equal(got.name, s.name, `${name} ${s.id}: name`);
      assert.equal(got.value, s.value ?? null, `${name} ${s.id}: value shown only when given`);
      assert.equal(got.rx, 16, `${name} ${s.id}: rounded corners 16 (shape A)`);
      if (s.value) assert.doesNotMatch(got.valueFont, /mono|menlo|courier/i, `${name} ${s.id}: value in the body font`);
    }
    assert.equal(d.lines.length, input.transitions.length, `${name}: one line per transition`);
    for (const [i, t] of input.transitions.entries()) {
      const line = d.lines.find(l => l.t === String(i));
      assert.ok(line, `${name} transitions[${i}] drawn`);
      assert.deepEqual([line.from, line.to], [t.from, t.to], `${name} transitions[${i}]: from/to kept as given`);
      const from = d.states.find(s => s.id === t.from).box, to = d.states.find(s => s.id === t.to).box;
      assert.ok(onEdge(line.pts[0], from), `${name} transitions[${i}] starts on the edge of ${t.from}: ${line.pts[0]}`);
      assert.ok(line.head, `${name} transitions[${i}] says where its arrowhead is`);
      assert.ok(onEdge(line.head, to), `${name} transitions[${i}] arrowhead on the edge of ${t.to}: ${line.head}`);
      assert.deepEqual(line.head.map(Math.round), line.pts.at(-1).map(Math.round), `${name} transitions[${i}]: the arrowhead is at the end of the line`);
      assert.match(line.markerEnd, /url\(/, `${name} transitions[${i}] has an arrowhead`);
      assert.ok(line.markerStart === 'none' || !line.markerStart, `${name} transitions[${i}]: no arrowhead at the start`);
      assert.ok(line.cmds.every(c => 'MLHV'.includes(c)), `${name} transitions[${i}]: straight segments only`);
      for (const [a, b] of segments(line.pts)) assert.ok(Math.abs(a[0] - b[0]) < .5 || Math.abs(a[1] - b[1]) < .5, `${name} transitions[${i}]: right angles`);
      const label = d.labels.find(l => l.t === String(i));
      if (labelText(t)) {
        assert.ok(label, `${name} transitions[${i}] has a label`);
        assert.equal(label.text, labelText(t), `${name} transitions[${i}]: label words and order`);
        const parts = ['sender', 'event', 'guard', 'action'].filter(k => t[k]);
        assert.deepEqual(label.parts.map(p => p[0]), parts, `${name} transitions[${i}]: label parts`);
      } else assert.equal(label, undefined, `${name} transitions[${i}]: no label when nothing to say`);
    }
  }
});

// The shared marks rule (DESIGN.md 「그림 위 표시」, user 2026-11-19 for this kind too): no title drawn inside the
// picture; the page the picture sits in has the heading. The title is the SVG's accessible name only. No UML frame.
test('no frame and no drawn title, start and direction: start dot above the initial state, top to bottom', async () => {
  for (const name of EXAMPLES) {
    const input = await load(name);
    const d = await read((await draw(input)).svg);
    assert.ok(d.pageFlow, `${name}: the viewer is told to show it as page flow`);
    assert.equal(d.drawnFrame, false, `${name}: no frame, tag or kind text`);
    assert.equal(d.title, input.title, `${name}: the title is the accessible name`);
    assert.ok(!d.texts.some(t => t.s.trim() === input.title), `${name}: the title is not drawn`);
    const init = d.states.find(s => s.id === input.initial).box;
    assert.ok(d.initial?.arrow, `${name}: start dot and arrow`);
    assert.equal(d.initial.arrow.to, input.initial);
    assert.ok(d.initial.dot.y + d.initial.dot.h <= init.y, `${name}: start dot above the initial state`);
    assert.ok(onEdge(d.initial.arrow.head, init) && Math.abs(d.initial.arrow.head[1] - init.y) < 2, `${name}: start arrow into the top of the initial state`);
    assert.ok(d.states.every(s => s.box.y >= init.y - .5), `${name}: the initial state is on the top row`);
  }
  const d = await read((await draw(await load('macmic'))).svg);
  const y = id => d.states.find(s => s.id === id).box.y;
  assert.ok(y('idle') < y('starting') && y('starting') < y('recording') && y('recording') < y('processing'), 'MacMic main flow reads top to bottom');
});

// User choice 2026-11-18 (통로비교, C): each line going back up takes, of three ways, the one that crosses least
// for its length: straight up beside its own state (a chain), or the outside lane on the left or on the right.
// Either way it leaves a side of its state and enters a side of its target.
test('lines going back up leave a side of their state and enter a side of their target; lines going down enter the top', async () => {
  for (const name of [...EXAMPLES, 'labels', 'unreachable', 'order']) {
    const input = await load(name);
    const d = await read((await draw(input)).svg);
    for (const line of d.lines) {
      const from = d.states.find(s => s.id === line.from).box, to = d.states.find(s => s.id === line.to).box;
      if (to.y < from.y - .5) {
        const side = b => Math.abs(line.head[0] - b.x) < 2 || Math.abs(line.head[0] - (b.x + b.w)) < 2;
        assert.ok(side(to), `${name} transitions[${line.t}] enters a side of ${line.to}`);
        const p = line.pts[0];
        assert.ok(Math.abs(p[0] - from.x) < 2 || Math.abs(p[0] - (from.x + from.w)) < 2, `${name} transitions[${line.t}] leaves a side of ${line.from}`);
      } else if (to.y > from.y + .5) {
        assert.ok(Math.abs(line.head[1] - to.y) < 2, `${name} transitions[${line.t}] enters the top of ${line.to}`);
      }
    }
  }
});

test('the two cases the user pointed at: 결제 실패 → 장바구니 goes round the right edge, 재시도 → 오류 crosses nothing', async () => {
  const lineCross = (d, l) => { let n = 0; for (const o of d.lines) if (o !== l) for (const [p, q] of segments(l.pts)) for (const [u, v] of segments(o.pts)) {
    const pv = Math.abs(p[0] - q[0]) < .5, uv = Math.abs(u[0] - v[0]) < .5; if (pv === uv) continue;
    const [vs, hs] = pv ? [[p, q], [u, v]] : [[u, v], [p, q]];
    if (vs[0][0] > Math.min(hs[0][0], hs[1][0]) + .5 && vs[0][0] < Math.max(hs[0][0], hs[1][0]) - .5 && hs[0][1] > Math.min(vs[0][1], vs[1][1]) + .5 && hs[0][1] < Math.max(vs[0][1], vs[1][1]) - .5) n++; } return n; };
  const order = await read((await draw(await load('order'))).svg);
  const right = Math.max(...order.states.map(s => s.box.x + s.box.w)), left = Math.min(...order.states.map(s => s.box.x));
  const back = order.lines.find(l => l.t === '5');
  assert.ok(segments(back.pts).some(([p, q]) => Math.abs(p[0] - q[0]) < .5 && p[0] > right + 4), '결제 실패 → 장바구니 goes up outside every state on the right');
  assert.ok(!segments(back.pts).some(([p, q]) => p[0] < left - 4 || q[0] < left - 4), '... and never goes to the left edge');
  const un = await read((await draw(await load('unreachable'))).svg);
  // 재시도 sits at the edge of its row, so "beside its state" and "outside lane" can look alike there; what the user
  // pointed at is that it no longer runs across the drawing.
  const retry = un.lines.find(l => l.t === '3');
  assert.equal(lineCross(un, retry), 0, '재시도 → 오류 crosses nothing');
});

test('the list screen as on board "나": "다시 시도" goes up the right without crossing any line, "새로고침" up the left', async () => {
  const input = await load('list-screen');
  const d = await read((await draw(input)).svg);
  const right = Math.max(...d.states.map(s => s.box.x + s.box.w)), left = Math.min(...d.states.map(s => s.box.x));
  const retry = d.lines.find(l => l.t === '3'), refresh = d.lines.find(l => l.t === '4');
  assert.ok(segments(retry.pts).some(([p, q]) => Math.abs(p[0] - q[0]) < .5 && p[0] > right + 4), '다시 시도 on the right');
  assert.ok(segments(refresh.pts).some(([p, q]) => Math.abs(p[0] - q[0]) < .5 && p[0] < left - 4), '새로고침 on the left');
  const cross = ([p, q], [r, s]) => { const pv = Math.abs(p[0] - q[0]) < .5, rv = Math.abs(r[0] - s[0]) < .5; if (pv === rv) return false;
    const [v, h] = pv ? [[p, q], [r, s]] : [[r, s], [p, q]]; const x = v[0][0], y = h[0][1];
    return x > Math.min(h[0][0], h[1][0]) + .5 && x < Math.max(h[0][0], h[1][0]) - .5 && y > Math.min(v[0][1], v[1][1]) + .5 && y < Math.max(v[0][1], v[1][1]) - .5; };
  for (const back of [retry, refresh]) for (const other of d.lines) if (other !== back)
    for (const a of segments(back.pts)) for (const b of segments(other.pts)) assert.ok(!cross(a, b), `transitions[${back.t}] crosses transitions[${other.t}]`);
});

test('MacMic: a single column of states still uses both lanes', async () => {
  const d = await read((await draw(await load('macmic'))).svg);
  const left = Math.min(...d.states.map(s => s.box.x)), right = Math.max(...d.states.map(s => s.box.x + s.box.w));
  const backs = d.lines.filter(l => l.head[1] < l.pts[0][1] - 1);
  const sides = backs.map(l => segments(l.pts).some(([p, q]) => Math.abs(p[0] - q[0]) < .5 && p[0] < left - 4) ? 'left' : 'right');
  assert.equal(backs.length, 3);
  assert.ok(sides.includes('left') && sides.includes('right'), JSON.stringify(sides));
});

test('nothing runs through a state, labels sit clear of states and other lines, nothing runs together, all readable', async () => {
  for (const name of [...EXAMPLES, 'labels', 'unreachable']) {
    const input = await load(name);
    const d = await read((await draw(input)).svg);
    for (const line of d.lines) {
      for (const seg of segments(line.pts)) for (const s of d.states) assert.ok(!crosses(seg, s.box), `${name} transitions[${line.t}] runs through ${s.id}`);
      for (const label of d.labels) if (label.t !== line.t)
        for (const seg of segments(line.pts)) assert.ok(!crosses(seg, label.box, 0), `${name} transitions[${line.t}] runs through the label of transitions[${label.t}]`);
    }
    for (const label of d.labels) {
      for (const s of d.states) assert.ok(!overlap(label.box, s.box), `${name} label ${label.t} on ${s.id}`);
      for (const other of d.labels) if (other !== label) assert.ok(!overlap(label.box, other.box), `${name} labels ${label.t} and ${other.t} overlap`);
    }
    for (const s of d.states) for (const o of d.states) if (s !== o) assert.ok(!overlap(s.box, o.box, -8), `${name}: ${s.id} and ${o.id} closer than 8px`);
    // Two different transitions never run side by side closer than 8px (parallel segments that overlap in extent).
    for (const a of d.lines) for (const b of d.lines) if (a.t < b.t)
      for (const [p, q] of segments(a.pts)) for (const [r, s] of segments(b.pts)) {
        const av = Math.abs(p[0] - q[0]) < .5, bv = Math.abs(r[0] - s[0]) < .5;
        if (av !== bv) continue;
        const [i, j] = av ? [0, 1] : [1, 0];
        const gap = Math.abs(p[i] - r[i]);
        const shared = Math.min(Math.max(p[j], q[j]), Math.max(r[j], s[j])) - Math.max(Math.min(p[j], q[j]), Math.min(r[j], s[j]));
        assert.ok(!(gap < 8 && shared > 0), `${name}: transitions[${a.t}] and transitions[${b.t}] run together (${gap.toFixed(1)}px apart for ${shared.toFixed(1)}px)`);
      }
    for (const t of d.texts) {
      assert.ok(t.size >= 14, `${name}: "${t.s}" is ${t.size}px`);
      assert.ok(t.box.x >= d.frame.x && t.box.x + t.box.w <= d.frame.x + d.frame.w && t.box.y >= d.frame.y && t.box.y + t.box.h <= d.frame.y + d.frame.h, `${name}: "${t.s}" inside the picture`);
    }
  }
});

test('states the start cannot reach, cycles among them and lines into the start are all drawn', async () => {
  const input = await load('unreachable');
  const { result, svg } = await draw(input);
  assert.equal(result.code, 0, result.stderr);
  const d = await read(svg);
  assert.equal(d.states.length, input.states.length);
  assert.equal(d.lines.length, input.transitions.length);
  assert.equal(d.initial.arrow.to, 'idle', 'one start arrow, to the given initial state');
});

test('label combinations: each part shown as given, same-direction and opposite pairs stay separate', async () => {
  const input = await load('labels');
  const d = await read((await draw(input)).svg);
  const pairs = input.transitions.map((t, i) => [t.from, t.to, i]).filter(([f, to]) => (f === 'a' && to === 'b') || (f === 'b' && to === 'a'));
  assert.equal(pairs.length, 3);
  const lines = pairs.map(([, , i]) => d.lines.find(l => l.t === String(i)));
  for (const a of lines) for (const b of lines) if (a !== b) assert.notDeepEqual(a.pts, b.pts, 'separate lines');
  const guardOnly = d.labels.find(l => l.t === '1'), actionOnly = d.labels.find(l => l.t === '2');
  assert.equal(guardOnly.text, '[조건만]');
  assert.equal(actionOnly.text, '/ 동작만');
});

test('legend lives only in defs and explains only what is used: start always, guard and action when they appear', async () => {
  const items = async name => { const d = await read((await draw(await load(name))).svg); assert.equal(d.legendDrawn, 0, `${name}: legend not drawn in the picture`); return d.legend; };
  const mac = await items('macmic'), list = await items('list-screen'), card = await items('task-card');
  const names = l => l.map(i => i.item).sort();
  assert.deepEqual(names(mac), ['action', 'initial']);
  assert.deepEqual(names(list), ['guard', 'initial']);
  assert.deepEqual(names(card), ['initial']);
  assert.match(list.find(i => i.item === 'guard').text, /\[.*\].*조건/);
  assert.match(mac.find(i => i.item === 'action').text, /\/.*/);
  for (const i of [...mac, ...list]) assert.match(i.viewBox ?? '', /^0 0 [\d.]+ [\d.]+$/, `${i.item}: own viewBox`);
});

test('same input, same bytes', async () => {
  const input = await load('macmic');
  const a = await draw(input), b = await draw(input);
  assert.equal(a.result.code, 0, a.result.stderr);
  assert.ok(a.svg?.startsWith('<svg'));
  assert.equal(a.svg, b.svg);
});

test('a drawing that does not match the input is an engine failure: ENGINE_FAILED, old output kept, details in --log', async () => {
  const hook = pathToFileURL(resolve(import.meta.dirname, 'helpers/corrupt-state.mjs')).href;
  for (const [mode, input] of [['reverse', 'macmic'], ['drop-part', 'list-screen'], ['tiny-text', 'macmic']]) {
    const { result, svg, log } = await draw(await load(input), ['--log', '$DIR/engine.log'], { NODE_OPTIONS: `--import=${hook}`, DIAGRAM_STATE_FAULT: mode }, 'OLD');
    assert.notEqual(result.code, 0, `${mode}: should fail`);
    const body = json(result);
    assert.equal(body.error.code, 'ENGINE_FAILED', `${mode}: ${JSON.stringify(body)}`);
    assert.equal(body.error.target, undefined, `${mode}: no input path, the input is not wrong`);
    assert.equal(svg, 'OLD', `${mode}: the previous output is kept`);
    const record = JSON.parse(log.trim().split('\n').at(-1));
    assert.equal(record.ok, false);
    assert.equal(record.diagram, 'state-machine');
    assert.ok(record.error?.detail, `${mode}: the record says what failed`);
  }
});
