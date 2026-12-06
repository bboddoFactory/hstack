// Flowchart layer 4 (task 흐름도-엔진): notes and change marks.
// A task's `note` is a UML note (folded-corner box, 14px words) to the right of the step, tied to it with a dashed line
// (4 3) — the same shape as the sequence note. Change marks follow the rule every diagram kind shares: green #2e7d4f
// plus a word badge (새로 / 바뀜 / 없어짐), never colour alone. A new step gets a green border, a removed one a muted,
// struck-through name. A new edge is a green line; a new loop is green instead of its track colour (arrowhead and
// arrival label too); a removed edge or loop is faded to 0.45. Lines leaving or entering one small shape share its
// stem whatever their change state and split in the passage (user choice 2026-11-17, the shorts mock with two new loops).
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDrawing, draw, drawn, load, refused, segs, horiz, vert, boxesOverlap, segThrough } from './helpers/flowchart.mjs';

const GREEN = 'rgb(46, 125, 79)', MUTED = 'rgb(82, 97, 115)', LINE = 'rgb(113, 128, 149)';
const TRACK = ['rgb(194, 65, 12)', 'rgb(123, 47, 190)', 'rgb(23, 32, 44)'];
const WORD = { new: '새로', changed: '바뀜', removed: '없어짐' };

const dist = (a, b) => Math.hypot(Math.max(0, a.x - (b.x + b.w), b.x - (a.x + a.w)), Math.max(0, a.y - (b.y + b.h), b.y - (a.y + a.h)));

test('flowchart l4-notes: each note is a folded box right of its task, tied by a dashed line, clear of everything', async () => {
  const input = await load('l4-notes');
  const { d } = await drawn(input);
  checkDrawing(input, d);
  const noted = input.steps.filter(s => s.note);
  assert.equal(d.notes.length, noted.length, 'one note per noted task');
  for (const s of noted) {
    const n = d.notes.find(x => x.step === s.id), g = d.steps.find(x => x.id === s.id).shape;
    assert.ok(n, `${s.id}: a note`);
    assert.equal(n.text.replace(/\s+/g, ''), s.note.replace(/\s+/g, ''), `${s.id}: note words`);
    assert.equal(n.size, 14, `${s.id}: note words are 14px`);
    assert.equal(n.border, LINE, `${s.id}: note border is the line colour`);
    assert.ok(n.box.x >= g.x + g.w, `${s.id}: the note is right of its task`);
    assert.ok(n.box.x + n.box.w <= d.vb.w + 0.5, `${s.id}: the note is inside the picture (the rightmost lane makes the picture wider)`);
    assert.ok(n.link && /4[ ,]+3/.test(n.link.dash), `${s.id}: tied with a 4 3 dashed line, got ${n.link?.dash}`);
    const [a, b] = [n.link.pts[0], n.link.pts.at(-1)];
    assert.ok(Math.abs(a[0] - (g.x + g.w)) <= 2 && a[1] > g.y && a[1] < g.y + g.h, `${s.id}: the dashed line starts on the task's right side`);
    assert.ok(Math.abs(b[0] - n.box.x) <= 2, `${s.id}: the dashed line ends on the note`);
    for (const o of d.steps) assert.ok(!boxesOverlap(n.box, o.shape, 1), `${s.id}: note on step ${o.id}`);
    for (const t of d.texts) if (!n.text.includes(t.s)) assert.ok(!boxesOverlap(n.box, t.box, 1), `${s.id}: note on "${t.s}"`);
    for (const e of d.edges) for (const sg of segs(e.pts)) assert.ok(!segThrough(sg, n.box), `${s.id}: edge ${e.i} through the note`);
    for (const o of d.notes) if (o !== n) assert.ok(!boxesOverlap(n.box, o.box, 1), `${s.id}: notes overlap`);
  }
});

test('flowchart input: a note belongs to a task', async () => {
  const input = await load('l4-notes');
  input.steps[3].note = '질문 메모';
  refused((await draw(input)).result, 'steps[3].note');
});

test('flowchart l4-change: steps and edges carry their change marks; nothing drawn through anything', async () => {
  const input = await load('l4-change');
  const { d } = await drawn(input);
  checkDrawing(input, d);
  const badge = target => d.badges.filter(b => b.target === target);
  for (const s of input.steps) {
    const g = d.steps.find(x => x.id === s.id), b = badge(`step:${s.id}`);
    if (!s.change) { assert.equal(b.length, 0, `${s.id}: no badge`); continue; }
    assert.equal(b.length, 1, `${s.id}: one badge`);
    assert.equal(b[0].text, WORD[s.change], `${s.id}: badge word`);
    assert.ok(b[0].size >= 13, `${s.id}: badge words at least 13px`);
    assert.ok(dist(b[0].box, g.shape) <= 12, `${s.id}: badge on or beside its step`);
    if (s.change === 'new') assert.equal(g.stroke, GREEN, `${s.id}: a new step has a green border`);
    if (s.change === 'removed') { assert.ok(g.strike, `${s.id}: removed name struck through`); assert.equal(g.nameFill, MUTED, `${s.id}: removed name muted`); }
  }
  const at = new Map(input.steps.map((s, k) => [s.id, k]));
  input.edges.forEach((e, i) => {
    const line = d.edges.find(x => x.i === i), b = badge(`edge:${i}`), loop = at.get(e.to) < at.get(e.from);
    if (!e.change) { assert.equal(b.length, 0, `edge ${i}: no badge`); assert.ok(Math.abs(line.opacity - 1) < 0.01, `edge ${i}: not faded`); return; }
    assert.equal(b.length, 1, `edge ${i}: one badge`);
    assert.equal(b[0].text, WORD[e.change], `edge ${i}: badge word`);
    assert.ok(!b[0].inLabel, `edge ${i}: the badge is its own mark, not part of the label words`);
    const near = Math.min(...segs(line.pts).map(([p, q]) => dist(b[0].box, { x: Math.min(p[0], q[0]), y: Math.min(p[1], q[1]), w: Math.abs(p[0] - q[0]), h: Math.abs(p[1] - q[1]) })));
    assert.ok(near <= 12, `edge ${i}: badge beside its own line (${near.toFixed(1)}px)`);
    const label = d.labels.find(l => l.i === i);
    if (e.change === 'new') {
      assert.equal(line.color, GREEN, `edge ${i}: a new ${loop ? 'loop' : 'edge'} is green`);
      assert.equal(line.markerColor, GREEN, `edge ${i}: green arrowhead`);
      if (loop) { assert.equal(label.color, GREEN, `edge ${i}: the new loop's arrival label is green`); assert.ok(dist(b[0].box, label.box) <= 12, `edge ${i}: "새로" beside the arrival label`); }
    }
    if (e.change === 'removed') {
      assert.ok(Math.abs(line.opacity - 0.45) < 0.02, `edge ${i}: faded to 0.45, got ${line.opacity}`);
      assert.equal(line.color, loop ? line.color : LINE, `edge ${i}: removed edge keeps its line colour`);
      if (loop) assert.ok(TRACK.includes(line.color), `edge ${i}: a removed loop keeps its track colour, got ${line.color}`);
    }
    if (e.change === 'changed') assert.equal(line.color, loop ? line.color : LINE, `edge ${i}: a changed edge keeps its colour (the badge says it)`);
  });
});

test('flowchart l4-change: same input, same bytes', async () => {
  const input = await load('l4-change');
  assert.equal((await draw(input)).svg, (await draw(input)).svg);
});

test('flowchart: the shorts scene with two new loops out of one decision is drawn (shared stem, green after the split)', async () => {
  const input = await load('l4-shorts-new');
  const { d } = await drawn(input);
  checkDrawing(input, d, { rows: 'shared' });
  const fresh = input.edges.map((e, i) => e.change === 'new' ? i : -1).filter(i => i >= 0);
  assert.equal(fresh.length, 2);
  for (const i of fresh) {
    const line = d.edges.find(x => x.i === i);
    assert.equal(line.kind, 'loop'); assert.equal(line.color, GREEN, `loop ${i} is green`); assert.equal(line.markerColor, GREEN);
    assert.equal(d.labels.find(l => l.i === i).color, GREEN, `loop ${i} arrival label is green`);
    const b = d.badges.filter(b => b.target === `edge:${i}` && b.text === '새로');
    assert.equal(b.length, 1, `loop ${i} has its 새로 badge`);
    // beside the arrival label, not on the stem it shares with older loops (there it reads as theirs)
    assert.ok(dist(b[0].box, d.labels.find(l => l.i === i).box) <= 12, `loop ${i}: "새로" beside its arrival label, got ${JSON.stringify(b[0].box)}`);
  }
});
