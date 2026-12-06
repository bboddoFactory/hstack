// ERD layer 4 (task ERD-엔진): change marks on tables, columns and relations, with the same green rule as the
// sequence diagram. Every mark is said with a word badge (새로, 바뀜, 없어짐), never by colour alone; green is only for
// new or changed; something going away is grey and struck through, and lines touching it fade.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, draw, refused, drawn, near, segs, horiz, endOf, tableOf, checkLines, checkLabels } from './helpers/erd.mjs';

const GREEN = 'rgb(46, 125, 79)', SUB = 'rgb(82, 97, 115)', WORD = { new: '새로', changed: '바뀜', removed: '없어짐' };
const apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
const within = (a, b, pad = 0.5) => a.x >= b.x - pad && a.y >= b.y - pad && a.x + a.w <= b.x + b.w + pad && a.y + a.h <= b.y + b.h + pad;
const badgeOf = (d, target) => d.badges.find(b => b.target === target);
const rowOf = (d, t, c) => tableOf(d, t).rows.find(r => r.key === `${t}.${c}`);

// ---------------- input ----------------
test('change is accepted on tables, columns and relations; a value outside new/changed/removed is refused with its path', async () => {
  assert.equal((await draw(await load('l4-change'))).result.code, 0);
  for (const [change, target] of [
    [i => { i.tables[0].change = 'gone'; }, 'tables[0].change'],
    [i => { i.tables[0].columns[1].change = 'edited'; }, 'tables[0].columns[1].change'],
    [i => { i.relations[0].change = 'old'; }, 'relations[0].change'],
  ]) { const input = await load('l4-change'); change(input); refused((await draw(input)).result, target); }
});

test('combinations are not judged: a new column in a table that goes away is drawn as given', async () => {
  const input = await load('l4-change');
  input.tables[3].columns.push({ name: 'note', type: 'text', change: 'new' });
  assert.equal((await draw(input)).result.code, 0);
});

// ---------------- tables ----------------
test('tables: new is a green 2px border with 새로 in the header; changed has 바뀜; removed is a grey solid border, struck name and 없어짐', async () => {
  const { input, d } = await drawn('l4-change');
  for (const [i, t] of input.tables.entries()) {
    const drawnT = tableOf(d, t.id), badge = badgeOf(d, `tables[${i}]`);
    if (!t.change) { assert.equal(badge, undefined, `${t.id}: no badge`); assert.notEqual(drawnT.stroke, GREEN); continue; }
    assert.ok(badge, `${t.id}: a badge`);
    assert.equal(badge.text, WORD[t.change]);
    assert.ok(badge.size >= 13, `${t.id}: badge text ${badge.size}px`);
    // the badge straddles the top edge (12px above it) and stands 14px in from the right (DESIGN.md "그림 위 표시")
    assert.ok(Math.abs(badge.box.y - (drawnT.box.y - 12)) < 0.6 && Math.abs(badge.box.x + badge.box.w - (drawnT.box.x + drawnT.box.w - 14)) < 0.6, `${t.id}: badge on the top edge, right`);
    for (const x of drawnT.texts.filter(x => x.s.trim() === t.name)) assert.ok(apart(x.box, badge.box), `${t.id}: badge covers the name`);
    if (t.change === 'new') { assert.equal(drawnT.stroke, GREEN); assert.ok(drawnT.strokeWidth >= 2, `${t.id}: ${drawnT.strokeWidth}px`); }
    else assert.notEqual(drawnT.stroke, GREEN, `${t.id}: green only for new`);
    if (t.change === 'removed') {
      assert.equal(drawnT.dash, 'none', `${t.id}: solid border (ERD has no dashed lines)`);
      assert.ok(drawnT.name.strike, `${t.id}: name struck through`);
      assert.equal(drawnT.name.fill, SUB);
    } else assert.ok(!drawnT.name.strike);
  }
});

// ---------------- columns ----------------
test('columns: new and changed have a 4px green band on the left and a badge at the row end; removed is grey, struck, with 없어짐 and no band', async () => {
  const { input, d } = await drawn('l4-change');
  for (const [i, t] of input.tables.entries()) for (const [j, c] of (t.columns || []).entries()) {
    const row = rowOf(d, t.id, c.name), badge = badgeOf(d, `tables[${i}].columns[${j}]`), box = tableOf(d, t.id).box;
    if (!c.change) { assert.equal(badge, undefined); assert.equal(row.band, null); continue; }
    assert.ok(badge, `${t.id}.${c.name}: a badge`);
    assert.equal(badge.text, WORD[c.change]);
    assert.ok(badge.box.y >= row.box.y - 0.5 && badge.box.y + badge.box.h <= row.box.y + row.box.h + 0.5, `${t.id}.${c.name}: badge in its row`);
    assert.ok(within(badge.box, box), `${t.id}.${c.name}: badge inside the table`);
    assert.ok(badge.box.x > row.box.x + row.box.w / 2, `${t.id}.${c.name}: badge at the row end`);
    for (const x of row.texts) assert.ok(apart(x.box, badge.box), `${t.id}.${c.name}: badge covers "${x.s}"`);
    if (c.change === 'removed') {
      assert.equal(row.band, null, `${t.id}.${c.name}: no green band`);
      assert.ok(row.name.strike); assert.equal(row.name.fill, SUB);
    } else {
      assert.ok(row.band, `${t.id}.${c.name}: a band`);
      assert.equal(row.band.fill, GREEN);
      assert.ok(near(row.band.box.w, 4, 0.6) && near(row.band.box.x, box.x, 4), `${t.id}.${c.name}: 4px band at the left ${JSON.stringify(row.band.box)}`);
      assert.ok(!row.name.strike);
    }
  }
});

// ---------------- relations ----------------
test('relations: a badge on its own line (right of its name when it has one); new is green, removed and lines touching a removed table fade', async () => {
  const { input, d } = await drawn('l4-change');
  checkLines('l4-change', d, input);
  checkLabels('l4-change', d, input);
  const removedTables = input.tables.filter(t => t.change === 'removed').map(t => t.id);
  for (const [i, r] of input.relations.entries()) {
    const rel = `relations[${i}]`, line = d.lines.find(l => l.rel === rel), badge = badgeOf(d, rel);
    const fades = r.change === 'removed' || removedTables.includes(r.from.table) || removedTables.includes(r.to.table);
    if (fades) assert.ok(line.opacity <= 0.5, `${rel}: faded (${line.opacity})`); else assert.ok(line.opacity > 0.9, `${rel}: not faded (${line.opacity})`);
    if (r.change === 'new') assert.equal(line.color, GREEN, `${rel}: green`); else assert.notEqual(line.color, GREEN, `${rel}: green only for new`);
    if (!r.change) { assert.equal(badge, undefined, `${rel}: no badge`); continue; }
    assert.equal(badge.text, WORD[r.change]);
    const cy = badge.box.y + badge.box.h / 2;
    assert.ok(segs(line.pts).some(s => horiz(s) && Math.abs(s[0][1] - cy) <= 1.5 && Math.min(s[0][0], s[1][0]) <= badge.box.x && Math.max(s[0][0], s[1][0]) >= badge.box.x + badge.box.w), `${rel}: badge sits on a horizontal run of its own line`);
    for (const other of d.lines.filter(l => l.rel !== rel)) for (const [a, b] of segs(other.pts)) {
      const s = { x: Math.min(a[0], b[0]) - 1, y: Math.min(a[1], b[1]) - 1, w: Math.abs(a[0] - b[0]) + 2, h: Math.abs(a[1] - b[1]) + 2 };
      assert.ok(apart(badge.box, s), `${rel}: badge touches the line of ${other.rel}`);
    }
    for (const t of d.tables) assert.ok(apart(badge.box, t.box), `${rel}: badge over table ${t.id}`);
    for (const e of d.ends) assert.ok(apart(badge.box, e.box), `${rel}: badge over an end mark`);
    for (const l of d.labels) assert.ok(apart(badge.box, l.box), `${rel}: badge over a name`);
    const name = d.labels.find(l => l.rel === rel);
    if (name) {
      assert.ok(near(name.box.y + name.box.h / 2, cy, 2), `${rel}: badge on the same run as its name`);
      assert.ok(badge.box.x >= name.box.x + name.box.w, `${rel}: badge right of its name`);
    }
  }
});

test('ends whose change differs do not merge: three relations into users.id with changed, none and removed enter separately', async () => {
  const { d } = await drawn('l4-change');
  const ends = [0, 2, 3].map(i => endOf(d, `relations[${i}]`, 'to'));
  assert.equal(new Set(ends).size, 3);
  const hub = await drawn('l2-hub', i => { i.relations[0].change = 'new'; });
  assert.notEqual(endOf(hub.d, 'relations[0]', 'to'), endOf(hub.d, 'relations[1]', 'to'), 'a new relation does not join the existing merge');
  assert.equal(endOf(hub.d, 'relations[1]', 'to'), endOf(hub.d, 'relations[7]', 'to'), 'the unchanged ones still merge');
  checkLines('l2-hub with one new', hub.d, hub.input);
});

// ---------------- legend and the rest ----------------
test('legend: each change mark used, once, with its meaning; none when nothing changes', async () => {
  const { d } = await drawn('l4-change');
  const items = d.legend.filter(l => l.item.startsWith('change-'));
  assert.deepEqual(items.map(l => l.item).sort(), ['change-changed', 'change-new', 'change-removed']);
  const meaning = { 'change-new': '이번에 새로 생김', 'change-changed': '이번에 바뀜', 'change-removed': '이번에 없어짐' };
  for (const l of items) assert.ok(l.text.includes(meaning[l.item]), `${l.item}: "${l.text}"`);
  const only = await drawn('l2-logical', i => { i.tables[0].change = 'new'; });
  assert.deepEqual(only.d.legend.filter(l => l.item.startsWith('change-')).map(l => l.item), ['change-new']);
  const none = await drawn('l2-logical');
  assert.equal(none.d.legend.filter(l => l.item.startsWith('change-')).length, 0);
});

test('readable and contained: every text 13px or more, nothing outside the drawing, tables apart', async () => {
  const { d } = await drawn('l4-change');
  for (const t of d.tables) for (const x of t.texts) {
    assert.ok(x.size >= 13, `${t.id} "${x.s}" ${x.size}px`);
    // a table's own change badge straddles its top edge, so its words reach 12px above the table
    assert.ok(within(x.box, {x: t.box.x, y: t.box.y - 12, w: t.box.w, h: t.box.h + 12}) && (['새로', '바뀜', '없어짐'].includes(x.s.trim()) || within(x.box, t.box)), `${t.id}: "${x.s}" sticks out`);
  }
  for (const b of d.badges) assert.ok(b.box.x >= 0 && b.box.y >= 0 && b.box.x + b.box.w <= d.vb.w && b.box.y + b.box.h <= d.vb.h, `${b.target}: badge outside the canvas`);
  for (let i = 0; i < d.tables.length; i++) for (let j = i + 1; j < d.tables.length; j++) assert.ok(apart(d.tables[i].box, d.tables[j].box));
});

test('same input, same bytes', async () => {
  const input = await load('l4-change');
  assert.equal((await draw(input)).svg, (await draw(input)).svg);
});
