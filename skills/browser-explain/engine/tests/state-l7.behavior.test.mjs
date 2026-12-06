// State-machine layer 7 (task 상태-전이도-엔진): the marks every diagram kind shares (hstack-diagram DESIGN.md
// 「그림 위 표시」, user 2026-11-19 for this kind too, 공통표시비교/index.html).
// - A state takes `description` (one line or a list, one line each) under its name, 14px normal weight, and the box
//   grows to fit.
// - `undecided: "<reason>"` puts a "미정" pill on a state's top edge on the left (the change badge is on the right) with
//   the reason as one line under the name; on a transition the pill comes before the label words on their line and
//   the reason goes under the label. A transition with no words cannot take it (there is no label to put it on).
// - Lines come into a state through its top edge, where the pill and the badge sit: no line runs into them.
// - The legend gets "미정" only when a drawing uses it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { draw, load, read, refused, segments, crosses, overlap } from './helpers/state.mjs';

const WHY = { s: '저장 위치를 아직 정하지 않았다', t: '재시도 횟수를 아직 정하지 않았다' };
const UNDECIDED_INK = 'rgb(103, 67, 11)';
const base = () => ({ diagram: 'state-machine', title: '시험', initial: 'a',
  states: [{ id: 'a', name: '대기' }, { id: 'b', name: '저장 중', value: 'saving' }, { id: 'c', name: '끝남' }],
  transitions: [{ from: 'a', to: 'b', event: '저장' }, { from: 'b', to: 'c', event: '완료' }, { from: 'b', to: 'a', event: '실패' }] });
const ok = async input => { const { result, svg } = await draw(input); assert.equal(result.code, 0, `${result.stdout}${result.stderr}`); return read(svg); };
const centre = b => b.x + b.w / 2;

test('a description is drawn under the name, one line per item, 14px normal weight, inside a box that grows', async () => {
  const plain = await ok(base());
  const input = base();
  input.states[0].description = '사용자 입력을 기다린다';
  input.states[1].description = ['파일에 쓴다', '끝나면 알린다'];
  const d = await ok(input);
  const a = d.states.find(s => s.id === 'a'), b = d.states.find(s => s.id === 'b');
  assert.deepEqual(a.description.map(x => x.s), ['사용자 입력을 기다린다']);
  assert.deepEqual(b.description.map(x => x.s), ['파일에 쓴다', '끝나면 알린다']);
  for (const st of [a, b]) for (const [k, line] of st.description.entries()) {
    assert.equal(line.size, 14, `${st.id}: description ${line.size}px`);
    assert.ok(+line.weight <= 500, `${st.id}: description weight ${line.weight}`);
    assert.ok(Math.abs(centre(line.box) - centre(st.box)) <= 2, `${st.id}: description centred`);
    assert.ok(line.box.x >= st.box.x && line.box.x + line.box.w <= st.box.x + st.box.w && line.box.y + line.box.h <= st.box.y + st.box.h, `${st.id}: description inside the box`);
    const above = k ? st.description[k - 1].box : (st.valueBox ?? st.nameBox);
    assert.ok(line.box.y >= above.y + above.h - 1, `${st.id}: line ${k} under ${k ? 'the line before' : st.valueBox ? 'the value' : 'the name'}`);
  }
  assert.ok(b.box.h > plain.states.find(s => s.id === 'b').box.h, 'the box grows for its description');
});

test('undecided on a state: a 미정 pill on the top edge left, the change badge right, the reason under the name', async () => {
  const input = base();
  Object.assign(input.states[1], { description: '파일에 쓴다', undecided: WHY.s, change: 'new' });
  const d = await ok(input);
  const st = d.states.find(s => s.id === 'b');
  const pill = d.pills.find(p => p.target === 'states[1]'), badge = d.badges.find(x => x.target === 'states[1]'), why = d.reasons.find(r => r.target === 'states[1]');
  assert.ok(pill && pill.text === '미정', 'one 미정 pill for states[1]');
  assert.equal(d.pills.length, 1, 'only the marked state has a pill');
  assert.ok(Math.abs(pill.box.y + pill.box.h / 2 - st.box.y) <= 2, 'pill centred on the top edge');
  assert.ok(Math.abs(pill.box.x - (st.box.x + 14)) <= 2, 'pill 14px in from the left corner');
  assert.ok(Math.abs(pill.box.h - 24) <= 1.5 && pill.size === 14, `pill 24 high with 14px words (${pill.box.h}, ${pill.size})`);
  assert.ok(Math.abs(badge.box.y + badge.box.h / 2 - st.box.y) <= 2 && badge.box.x > pill.box.x + pill.box.w, 'change badge on the same edge, right of the pill');
  assert.ok(!overlap(pill.box, badge.box), 'pill and badge apart');
  assert.equal(why.s, WHY.s);
  assert.equal(why.size, 14);
  const last = st.description.at(-1).box;
  assert.ok(why.box.y >= last.y + last.h - 1, 'reason under the description');
  assert.ok(why.box.x >= st.box.x && why.box.x + why.box.w <= st.box.x + st.box.w && why.box.y + why.box.h <= st.box.y + st.box.h, 'reason inside the box');
  const ink = d.texts.find(t => t.s.trim() === WHY.s);
  assert.ok(ink, 'reason is visible text');
  assert.ok(d.legend.some(x => x.item === 'undecided' && x.text.includes('미정')), 'the legend explains 미정');
});

test('undecided on a transition: the pill before the label words on their line, the reason under the label', async () => {
  const input = base();
  input.transitions[0].undecided = WHY.t;
  input.transitions[2].undecided = WHY.t + ' 다시';
  const d = await ok(input);
  for (const i of [0, 2]) {
    const l = d.labels.find(x => x.t === String(i)), pill = d.pills.find(p => p.target === `transitions[${i}]`), why = d.reasons.find(r => r.target === `transitions[${i}]`);
    assert.ok(pill && pill.text === '미정', `transitions[${i}]: a 미정 pill`);
    assert.ok(pill.box.x + pill.box.w <= l.textBox.x, `transitions[${i}]: pill before the words`);
    assert.ok(Math.abs(pill.box.y + pill.box.h / 2 - (l.textBox.y + l.textBox.h / 2)) <= 4, `transitions[${i}]: pill on the words' line`);
    assert.ok(why && why.box.y >= l.textBox.y + l.textBox.h - 1, `transitions[${i}]: reason under the label`);
    assert.equal(why.size, 14);
    for (const line of d.lines) if (line.t !== String(i))
      for (const seg of segments(line.pts)) for (const [n, b] of [['pill', pill.box], ['reason', why.box]])
        assert.ok(!crosses(seg, b, 0), `transitions[${line.t}] runs through the ${n} of transitions[${i}]`);
    for (const s of d.states) for (const b of [pill.box, why.box]) assert.ok(!overlap(b, s.box), `transitions[${i}] mark on state ${s.id}`);
  }
});

// The risky place: the top edge is where lines come in. Every state marked (pill and badge), every worded line marked,
// on the busiest hand-made inputs.
test('no line runs into a pill or a badge on a top edge, and no mark sits on another, on busy inputs', async () => {
  for (const name of ['order', 'fuzz18', 'list-screen', 'loops']) {
    const input = await load(name);
    input.states.forEach((s, i) => { s.undecided = `${s.name} 정하지 않음`; if (!s.change) s.change = ['new', 'changed'][i % 2]; });
    input.transitions.forEach((t, i) => { if (t.event || t.guard || t.action) t.undecided = `이유 ${i}`; });
    const d = await ok(input);
    const marks = [...d.pills, ...d.badges, ...d.reasons].map(m => [`${m.text ?? m.s} of ${m.target}`, m.box, m.target]);
    for (const line of d.lines) for (const seg of segments(line.pts))
      for (const [n, b, target] of marks) if (target !== `transitions[${line.t}]`) assert.ok(!crosses(seg, b, 0), `${name}: transitions[${line.t}] runs into ${n}`);
    for (const [n, b, t] of marks) {
      for (const [m, c, u] of marks) if (n < m) assert.ok(!overlap(b, c), `${name}: ${n} on ${m}`);
      for (const s of d.states) if (t !== `states[${input.states.findIndex(x => x.id === s.id)}]`) assert.ok(!overlap(b, s.box), `${name}: ${n} on state ${s.id}`);
      for (const l of d.labels) if (t !== `transitions[${l.t}]`) assert.ok(!overlap(b, l.box), `${name}: ${n} on the label of transitions[${l.t}]`);
      assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= d.frame.w && b.y + b.h <= d.frame.h, `${name}: ${n} inside the picture`);
    }
    for (const t of d.texts) assert.ok(t.size >= 14, `${name}: "${t.s}" is ${t.size}px`);
    assert.equal(d.pills.length, input.states.length + input.transitions.filter(t => t.undecided).length, `${name}: one pill per undecided item`);
  }
});

test('without undecided there is no 미정 and the legend does not mention it', async () => {
  const d = await ok(await load('change'));
  assert.equal(d.pills.length, 0);
  assert.equal(d.reasons.length, 0);
  assert.ok(!d.texts.some(t => t.s.trim() === '미정'));
  assert.ok(!d.legend.some(x => x.item === 'undecided'));
});

test('wrong marks are refused with their path', async () => {
  const cases = [
    [i => { i.states[0].undecided = ''; }, 'states[0].undecided'],
    [i => { i.states[0].undecided = '   '; }, 'states[0].undecided'],
    [i => { i.states[0].undecided = true; }, 'states[0].undecided'],
    [i => { i.transitions[1].undecided = ' '; }, 'transitions[1].undecided'],
    [i => { i.transitions.push({ from: 'c', to: 'a' }); i.transitions[3].undecided = WHY.t; }, 'transitions[3].undecided'],
    [i => { i.states[1].description = []; }, 'states[1].description'],
    [i => { i.states[1].description = 3; }, 'states[1].description'],
    [i => { i.states[1].description = ['좋다', ' ']; }, 'states[1].description[1]'],
    [i => { i.transitions[0].description = '설명'; }, 'transitions[0].description'],
  ];
  for (const [change, target] of cases) {
    const input = base(); change(input);
    refused((await draw(input)).result, target);
  }
});
