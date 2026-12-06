// State-machine layer 4 (task 상태-전이도-엔진): size and preservation.
// What the user sees: inputs up to the promised size (about 15 states and 30 transitions, and the hard shapes from
// the design: a long chain with long lines back, a hub, fifteen pairs both ways between two states, many loops,
// thirty final bullseyes, a group the start cannot reach) draw with nothing running through a state, nothing
// running together and no words on top of other words. Above 30 states or 60 transitions the input is refused up
// front with LIMIT_EXCEEDED. `--help` explains the state-machine input with an example that draws.
import { help, example } from './helpers/help.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { json } from './helpers/component.mjs';
import { draw, read, refused, overlap, segments, crosses } from './helpers/state.mjs';

const sm = (name, states, transitions, initial = states[0].id) => ({ diagram: 'state-machine', title: name, initial, states, transitions });
const S = n => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: `상태 ${i}` }));

// The hard shapes the design names (설계-정리 「시험」), each at about 15 states / 30 transitions.
const SETS = {
  // 15 in a row, then long lines back up to the top and the middle.
  chain: sm('사슬', S(15), [
    ...Array.from({ length: 14 }, (_, i) => ({ from: `s${i}`, to: `s${i + 1}`, event: `다음 ${i}` })),
    { from: 's14', to: 's0', event: '처음부터' }, { from: 's10', to: 's2', event: '되돌림' }, { from: 's12', to: 's5', event: '다시 확인' },
    { from: 's7', to: 's1', event: '취소', guard: '확인 전' }]),
  // One state with a line to and back from fourteen others.
  hub: sm('허브', [{ id: 'h', name: '대기' }, ...S(14)], Array.from({ length: 14 }, (_, i) => [
    { from: 'h', to: `s${i}`, event: `메뉴 ${i}` }, { from: `s${i}`, to: 'h', event: '닫기' }]).flat().concat([{ from: 's0', to: 's1', event: '넘김' }, { from: 's5', to: 's9', event: '넘김' }]), 'h'),
  // Fifteen different transitions each way between the same two states.
  pairs: sm('왕복', [{ id: 'a', name: '가' }, { id: 'b', name: '나' }],
    Array.from({ length: 15 }, (_, i) => [{ from: 'a', to: 'b', event: `가는 ${i}` }, { from: 'b', to: 'a', event: `오는 ${i}` }]).flat()),
  // A chain where every other state also has two loops (one long label, one with a change mark).
  loops: sm('고리', S(15), [
    ...Array.from({ length: 14 }, (_, i) => ({ from: `s${i}`, to: `s${i + 1}`, event: `다음 ${i}` })),
    ...Array.from({ length: 7 }, (_, k) => [{ from: `s${2 * k}`, to: `s${2 * k}`, event: '새로고침', guard: '목록이 오래됨', action: '다시 불러오기' },
      { from: `s${2 * k}`, to: `s${2 * k}`, event: '저장', change: 'new' }]).flat()]),
  // Thirty final transitions: two from each of fifteen states.
  finals: sm('끝', S(15), [
    ...Array.from({ length: 14 }, (_, i) => ({ from: `s${i}`, to: `s${i + 1}`, event: `다음 ${i}` })),
    ...Array.from({ length: 15 }, (_, i) => [{ from: `s${i}`, final: true, event: '종료' }, { from: `s${i}`, final: true, event: '오류', guard: '복구 불가' }]).flat()]),
  // A group the start cannot reach: a cycle, a pair, two lone states, and lines back into the start.
  unreachable: sm('닿지 않음', S(15), [
    ...Array.from({ length: 5 }, (_, i) => ({ from: `s${i}`, to: `s${i + 1}`, event: `다음 ${i}` })),
    { from: 's5', to: 's0', event: '처음으로' },
    { from: 's6', to: 's7', event: '가' }, { from: 's7', to: 's8', event: '나' }, { from: 's8', to: 's9', event: '다' }, { from: 's9', to: 's6', event: '라' },
    { from: 's12', to: 's0', event: '진입' }, { from: 's13', to: 's14', event: '켜기' }, { from: 's14', to: 's13', event: '끄기' },
    { from: 's9', to: 's0', event: '복귀' }, { from: 's13', to: 's13', event: '유지' }, { from: 's14', final: true, event: '끝' }]),
};

// What "nothing on top of anything" means in a drawing read back in Chrome (same rule as layers 1 to 3, plus
// bullseyes and badges). A state's change badge and "미정" pill straddle its top edge (layer 7), where lines come in:
// no line runs into them, not even the state's own.
function assertClean(d, name) {
  const onTop = [...d.badges.filter(b => b.target.startsWith('states')), ...d.pills.filter(p => p.target.startsWith('states'))].map(b => [`${b.text} of ${b.target}`, b.box]);
  const things = [...d.states.map(s => [`state ${s.id}`, s.box]), ...d.finals.map(f => [`final of transitions[${f.t}]`, f.box])];
  for (const line of d.lines) for (const seg of segments(line.pts)) {
    for (const s of d.states) assert.ok(!crosses(seg, s.box), `${name}: transitions[${line.t}] runs through state ${s.id}`);
    for (const f of d.finals) if (f.t !== line.t) assert.ok(!crosses(seg, f.box, 0), `${name}: transitions[${line.t}] runs through the final of transitions[${f.t}]`);
    for (const l of d.labels) if (l.t !== line.t) assert.ok(!crosses(seg, l.box, 0), `${name}: transitions[${line.t}] runs through the label of transitions[${l.t}]`);
    for (const [n, b] of onTop) assert.ok(!crosses(seg, b, 0), `${name}: transitions[${line.t}] runs into the ${n}`);
  }
  const words = [...d.labels.map(l => [`label ${l.t}`, l.box]), ...d.badges.filter(b => b.target.startsWith('transitions')).map(b => [`badge ${b.target}`, b.box])];
  for (const [n, b] of words) {
    for (const [m, c] of things) assert.ok(!overlap(b, c), `${name}: ${n} on ${m}`);
    for (const [m, c] of words) if (m !== n && !(n.startsWith('badge') && m === `label ${n.match(/\d+/)[0]}`) && !(m.startsWith('badge') && n === `label ${m.match(/\d+/)[0]}`))
      assert.ok(!overlap(b, c), `${name}: ${n} and ${m} overlap`);
    for (const [m, c] of onTop) assert.ok(!overlap(b, c), `${name}: ${n} on the ${m}`);
  }
  for (const [n, b] of things) for (const [m, c] of things) if (n < m) assert.ok(!overlap(b, c, -8), `${name}: ${n} and ${m} closer than 8px`);
  for (const a of d.lines) for (const b of d.lines) if (+a.t < +b.t)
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

for (const [name, input] of Object.entries(SETS)) {
  test(`size set "${name}" (${input.states.length} states, ${input.transitions.length} transitions) draws with nothing on top of anything, in under 10 seconds`, async () => {
    const t0 = Date.now();
    const { result, svg } = await draw(input);
    const ms = Date.now() - t0;
    assert.equal(result.code, 0, `${result.stdout}${result.stderr}`);
    assert.ok(ms < 10000, `${name} took ${ms}ms`);
    const d = await read(svg);
    assert.equal(d.states.length, input.states.length, 'every state drawn');
    assert.equal(d.lines.length, input.transitions.length, 'one line per transition');
    assert.equal(d.finals.length, input.transitions.filter(t => t.final).length, 'one bullseye per final transition');
    assertClean(d, name);
  });
}

// The widest vertical strip inside the picture with nothing in it: no state, label, bullseye, badge or vertical line.
// A drawing that pushes one state far off to the side leaves such a strip (seen in 84 of 300 random inputs before
// this layer, up to 3163px); the hand-made examples have at most 42px.
const emptiest = d => {
  const spans = [...d.states.map(s => s.box), ...d.labels.map(l => l.box), ...d.finals.map(f => f.box), ...d.badges.map(b => b.box)].map(b => [b.x, b.x + b.w]);
  for (const l of d.lines) for (const [a, b] of segments(l.pts)) if (Math.abs(a[0] - b[0]) < .5) spans.push([a[0], a[0]]);
  spans.push([d.frame.x, d.frame.x + 20], [d.frame.x + d.frame.w - 20, d.frame.x + d.frame.w]);
  spans.sort((p, q) => p[0] - q[0]);
  let reach = spans[0][1], best = 0;
  for (const [a, b] of spans) { best = Math.max(best, a - reach); reach = Math.max(reach, b); }
  return best;
};

test('no state is pushed off to the side: no empty strip wider than 120px runs top to bottom through a drawing', async () => {
  const { load } = await import('./helpers/state.mjs');
  const inputs = [...['size-gap-a', 'size-gap-b', 'fuzz18', 'order', 'unreachable', 'change'].map(n => [n, load(n)]), ...Object.entries(SETS)];
  for (const [name, p] of inputs) {
    const input = await p, { result, svg } = await draw(input);
    assert.equal(result.code, 0, `${name}: ${result.stdout}${result.stderr}`);
    const gap = emptiest(await read(svg));
    assert.ok(gap <= 120, `${name}: an empty strip ${Math.round(gap)}px wide`);
  }
});

test('size limit: 30 states and 60 transitions draw; one more state or one more transition is refused up front with LIMIT_EXCEEDED', async () => {
  const big = sm('한도', S(30), [
    ...Array.from({ length: 29 }, (_, i) => ({ from: `s${i}`, to: `s${i + 1}`, event: `다음 ${i}` })),
    ...Array.from({ length: 29 }, (_, i) => ({ from: `s${i + 1}`, to: `s${i}`, event: `이전 ${i}` })),
    { from: 's29', to: 's0', event: '처음부터' }, { from: 's15', final: true, event: '끝' }]);
  assert.equal(big.transitions.length, 60);
  const { result } = await draw(big);
  assert.equal(result.code, 0, `30 states and 60 transitions draw: ${result.stdout}${result.stderr}`);
  refused((await draw({ ...big, states: [...big.states, { id: 'extra', name: '하나 더' }] })).result, 'states', 'LIMIT_EXCEEDED');
  refused((await draw({ ...big, transitions: [...big.transitions, { from: 's3', to: 's9', event: '하나 더' }] })).result, 'transitions', 'LIMIT_EXCEEDED');
  const body = json((await draw({ ...big, transitions: [...big.transitions, { from: 's3', to: 's9', event: '하나 더' }] })).result);
  assert.match(body.error.message, /60/, 'the message names the limit');
});

test('--help explains the state-machine input with an example that draws', async () => {
  const kinds = help().stdout;
  assert.match(kinds, /\bstate-machine\b/, '--help names state-machine');
  const text = help('state-machine').stdout;
  for (const field of ['title', 'initial', 'states', 'transitions', 'value', 'event', 'guard', 'action', 'sender', 'final', 'change', 'description', 'undecided'])
    assert.ok(text.includes(field), `--help state-machine names the field ${field}`);
  assert.ok(text.includes('주 흐름부터 쓰면 그 순서로 위에서 아래'), 'the one line on order');
  assert.match(text, /상태는 최대 30개, 전이는 최대 60개/, 'the size limit');
  const sample = example(text);
  assert.equal(sample.diagram, 'state-machine');
  const { result } = await draw(sample);
  assert.equal(result.code, 0, `the help example draws: ${result.stdout}${result.stderr}`);
});
