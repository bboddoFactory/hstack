// State-machine layer 3 (task 상태-전이도-엔진): change marks on states and transitions.
// What the user sees: the shared green rule of every diagram kind (DESIGN 「변경 표시」). A new state has a green 2px
// border, a changed one only its badge, a removed one a dashed border and its name struck through in the muted ink,
// and the lines touching it fade. The state badge straddles the box's top edge on the right like every kind's box
// (user 2026-11-19, replacing choice B of 2026-11-18). A transition's badge sits right of its
// label on the same line; a new line and its arrowhead are green, a removed line fades and its words are struck
// through. The legend explains only the marks used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { json } from './helpers/component.mjs';
import { lightSvg } from './helpers/roles.mjs';
import { draw, load, read, refused, segments, crosses, overlap, inside } from './helpers/state.mjs';

const GREEN = 'rgb(46, 125, 79)', MUTED = 'rgb(82, 97, 115)', WORD = { new: '새로', changed: '바뀜', removed: '없어짐' };
const marked = input => [...input.states.map((s, i) => [`states[${i}]`, s]), ...input.transitions.map((t, i) => [`transitions[${i}]`, t])].filter(([, x]) => x.change);

test('every changed state and transition has one badge with its word; nothing else has one', async () => {
  const input = await load('change');
  const { result, svg } = await draw(input);
  assert.equal(result.code, 0, `${result.stdout}${result.stderr}`);
  const d = await read(svg);
  assert.deepEqual(d.badges.map(b => b.target).sort(), marked(input).map(([p]) => p).sort());
  for (const [path, x] of marked(input)) {
    const b = d.badges.find(b => b.target === path);
    assert.equal(b.text, WORD[x.change], `${path} says ${WORD[x.change]}`);
    assert.ok(b.size >= 14, `${path} badge text ${b.size}px`);
    if (x.change === 'removed') assert.notEqual(b.fill, GREEN, `${path}: a removed badge is not green`);
    else { assert.equal(b.fill, GREEN, `${path}: green badge`); assert.equal(b.ink, 'rgb(255, 255, 255)', `${path}: white words`); }
  }
  for (const s of input.states) assert.equal(d.states.find(x => x.id === s.id).name, s.name, `${s.id}: the name is still the name, the badge is apart from it`);
});

// Layer 7 (user 2026-11-19, 공통표시비교): the shared rule of every kind — a box's change badge straddles its top
// edge, 14px from the right corner, 24 high with 14px words; the name stays centred in the box.
test('a state badge straddles the top edge on the right, the name stays centred', async () => {
  const input = await load('change');
  const d = await read((await draw(input)).svg);
  for (const [i, s] of input.states.entries()) {
    const st = d.states.find(x => x.id === s.id);
    assert.ok(Math.abs(st.nameBox.x + st.nameBox.w / 2 - (st.box.x + st.box.w / 2)) <= 2, `${s.id}: name centred in its box`);
    if (!s.change) continue;
    const b = d.badges.find(x => x.target === `states[${i}]`);
    assert.ok(Math.abs(b.box.y + b.box.h / 2 - st.box.y) <= 2, `${s.id}: badge centred on the top edge`);
    assert.ok(Math.abs(st.box.x + st.box.w - 14 - (b.box.x + b.box.w)) <= 2, `${s.id}: badge 14px in from the right corner`);
    assert.ok(Math.abs(b.box.h - 24) <= 1.5 && b.size === 14, `${s.id}: badge 24 high with 14px words (${b.box.h}, ${b.size})`);
    assert.ok(b.box.x >= st.box.x + st.box.w / 2, `${s.id}: badge on the right half`);
  }
});

test('a transition badge sits right of its label on the same line', async () => {
  const input = await load('change');
  const d = await read((await draw(input)).svg);
  for (const [i, t] of input.transitions.entries()) {
    if (!t.change) continue;
    const l = d.labels.find(x => x.t === String(i)), b = d.badges.find(x => x.target === `transitions[${i}]`);
    assert.ok(b.box.x >= l.textBox.x + l.textBox.w + 2, `transitions[${i}]: badge right of the words`);
    const mid = b.box.y + b.box.h / 2;
    assert.ok(mid > l.textBox.y && mid < l.textBox.y + l.textBox.h, `transitions[${i}]: on the label's line`);
  }
});

test('new is green, removed is dashed or faded and struck through, changed is only its badge', async () => {
  const input = await load('change');
  const d = await read((await draw(input)).svg);
  const gone = new Set(input.states.filter(s => s.change === 'removed').map(s => s.id));
  for (const s of input.states) {
    const m = d.marks.states.find(x => x.id === s.id);
    if (s.change === 'new') { assert.equal(m.stroke, GREEN, `${s.id}: green border`); assert.ok(m.sw >= 2, `${s.id}: 2px border`); }
    else assert.notEqual(m.stroke, GREEN, `${s.id}: border not green`);
    if (s.change === 'removed') {
      assert.ok(m.dash && m.dash !== 'none', `${s.id}: dashed border`);
      assert.equal(m.nameInk, MUTED, `${s.id}: name in the muted ink`); assert.match(m.nameDeco, /line-through/, `${s.id}: name struck through`);
      assert.ok(m.opacity > .9, `${s.id}: the words are not faded (contrast stays readable)`);
    } else { assert.ok(!m.dash || m.dash === 'none', `${s.id}: solid border`); assert.doesNotMatch(m.nameDeco, /line-through/); }
  }
  for (const [i, t] of input.transitions.entries()) {
    const m = d.marks.lines.find(x => x.t === String(i)), p = d.marks.parts.find(x => x.t === String(i));
    const fades = t.change === 'removed' || gone.has(t.from) || gone.has(t.to);
    if (fades) assert.ok(m.opacity <= .5, `transitions[${i}]: faded line`); else assert.ok(m.opacity > .9, `transitions[${i}]: full line`);
    if (t.change === 'new') { assert.equal(m.stroke, GREEN, `transitions[${i}]: green line`); assert.equal(m.head, GREEN, `transitions[${i}]: green arrowhead`); }
    else assert.notEqual(m.stroke, GREEN, `transitions[${i}]: line not green`);
    if (t.change === 'removed') for (const [k, ink] of p.ink.entries()) { assert.equal(ink, MUTED, `transitions[${i}] words muted`); assert.match(p.deco[k], /line-through/, `transitions[${i}] words struck through`); }
    else if (p) for (const deco of p.deco) assert.doesNotMatch(deco, /line-through/, `transitions[${i}] words not struck`);
  }
});

test('when the initial state is removed the start dot and arrow fade with it', async () => {
  const d = await read((await draw(await load('removed-start'))).svg);
  assert.ok(d.marks.initial.arrow <= .5 && d.marks.initial.dot <= .5, JSON.stringify(d.marks.initial));
  const kept = await read((await draw(await load('change'))).svg);
  assert.ok(kept.marks.initial.arrow > .9, 'a kept initial state keeps a full start arrow');
});

test('badges keep the layer 1 promises: no box, label, badge or line runs into a badge', async () => {
  const input = await load('change');
  const d = await read((await draw(input)).svg);
  for (const b of d.badges) {
    const own = b.target.startsWith('states') ? input.states[+b.target.match(/\d+/)[0]].id : null;
    for (const s of d.states) if (s.id !== own) assert.ok(!overlap(b.box, s.box), `${b.target} on state ${s.id}`);
    for (const l of d.labels) if (`transitions[${l.t}]` !== b.target) assert.ok(!overlap(b.box, l.box), `${b.target} on label ${l.t}`);
    for (const o of d.badges) if (o !== b) assert.ok(!overlap(b.box, o.box), `${b.target} on ${o.target}`);
    for (const line of d.lines) for (const seg of segments(line.pts)) assert.ok(!crosses(seg, b.box, 0), `transitions[${line.t}] runs through ${b.target}`);
    assert.ok(b.box.x >= d.frame.x && b.box.x + b.box.w <= d.frame.x + d.frame.w && b.box.y >= d.frame.y && b.box.y + b.box.h <= d.frame.y + d.frame.h, `${b.target} inside the picture`);
  }
});

test('the legend explains only the marks used', async () => {
  const d = await read((await draw(await load('change'))).svg);
  const items = d.legend.map(x => x.item);
  for (const k of ['change-new', 'change-changed', 'change-removed']) assert.ok(items.includes(k), `legend has ${k}`);
  const only = await load('change');
  for (const x of [...only.states, ...only.transitions]) if (x.change && x.change !== 'new') delete x.change;
  const d2 = await read((await draw(only)).svg);
  assert.deepEqual(d2.legend.map(x => x.item).filter(k => k.startsWith('change-')), ['change-new']);
  const none = await read((await draw(await load('macmic'))).svg);
  assert.ok(!none.legend.some(x => x.item.startsWith('change-')), 'no marks, no change items');
  assert.equal(none.badges.length, 0);
});

test('without change marks there is no badge, no green and no faded line', async () => {
  // Byte-for-byte sameness with layer 2 is checked by the main agent's byte compare of the layer 1 and 2 examples.
  const input = await load('change');
  for (const x of [...input.states, ...input.transitions]) delete x.change;
  const { result, svg } = await draw(input);
  assert.equal(result.code, 0, result.stderr);
  const d = await read(svg);
  assert.equal(d.badges.length, 0);
  assert.ok(!/#2e7d4f/i.test(lightSvg(svg)), 'no green anywhere');
  assert.ok(d.marks.lines.every(m => m.opacity > .9) && d.marks.states.every(m => m.stroke !== GREEN));
});

test('a badge saying the wrong word, missing or moved off is an engine failure', async () => {
  const hook = pathToFileURL(resolve(import.meta.dirname, 'helpers/corrupt-state.mjs')).href;
  for (const mode of ['badge-word', 'badge-drop', 'badge-move']) {
    const { result, svg, log } = await draw(await load('change'), ['--log', '$DIR/engine.log'], { NODE_OPTIONS: `--import=${hook}`, DIAGRAM_STATE_FAULT: mode }, 'OLD');
    assert.notEqual(result.code, 0, `${mode}: should fail`);
    assert.equal(json(result).error.code, 'ENGINE_FAILED', `${mode}: ${result.stderr}`);
    assert.equal(svg, 'OLD', `${mode}: the previous output is kept`);
    assert.ok(JSON.parse(log.trim().split('\n').at(-1)).error?.detail, `${mode}: the record says what failed`);
  }
});

test('change values other than new, changed and removed are refused with their path', async () => {
  const input = await load('change');
  const a = structuredClone(input); a.states[1].change = 'modified'; refused((await draw(a)).result, 'states[1].change');
  const b = structuredClone(input); b.transitions[2].change = true; refused((await draw(b)).result, 'transitions[2].change');
});

test('same input, same bytes', async () => {
  const a = await draw(await load('change')), b = await draw(await load('change'));
  assert.equal(a.result.code, 0, a.result.stderr); assert.equal(a.svg, b.svg);
});
