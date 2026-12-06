// ERD review layer 4, second part (task ERD-엔진, user decision 2026-11-16): folding is only for drawings that would
// otherwise exceed 2.5 times. A small drawing that already fits keeps the layered layout the user confirmed before
// review layer 4 (one column per BFS layer), instead of collapsing into one tall column. Tables placed side by side
// never crowd each other.
// Column counts below are those of the confirmed drawings (engine 68e8fba); columns are distinct left edges of tables.
// Keeping the columns is what keeps the shape; the ratio only has to stay within the 2.5 rule, because the confirmed
// widths included an old channel floor (the widest relation name in the whole drawing) that was removed on purpose.
import test from 'node:test';
import assert from 'node:assert/strict';
import { load, draw, read, checkLines, checkLabels } from './helpers/erd.mjs';

const SIDE_GAP = 60;

async function drawn(name) {
  const input = await load(name);
  const { result, svg } = await draw(input);
  assert.equal(result.code, 0, `${name}: ${result.stdout}${result.stderr}`);
  const d = await read(svg);
  checkLines(name, d, input);
  checkLabels(name, d, input);
  return d;
}

const columnsOf = d => new Set(d.tables.map(t => Math.round(t.box.x))).size;

const CONFIRMED = [
  ['l1-logical', 2, 1.56],
  ['l1-physical', 2, 1.13],
  ['l2-concept', 2, 2.12],
  ['l2-dogleg', 2, 2.48],
  ['l2-hub', 2, 1.36],
  ['l2-logical', 3, 2.12],
  ['l2-mixed', 2, 1.72],
  ['l2-twofk', 2, 2.22],
  ['l3-self', 2, 2.44],
  ['l4-change', 3, 2.0],
  ['r2-concept-roles', 2, 2.41],
  ['r2-e18-x-min', 2, 1.81],
  ['r2-e19-mutual', 2, 2.35],
  ['r2-e1b-shared-pk-same-count', 2, 1.82],
  ['r2-e5-wide-sibling-min', 2, 1.4],
  ['r2-e7-label-600', 2, 1.81],
  ['r2-m1-three-levels', 2, 1.33],
  ['r2-m1b-blog', 2, 1.22],
  ['r2-m2-concept-nm', 2, 2.29],
  ['r2-m3-company', 2, 1.55],
  ['r2-small4', 2, 1.08],
];

const ratioOf = d => Math.max(d.vb.w / d.vb.h, d.vb.h / d.vb.w);

for (const [name, columns, ratio] of CONFIRMED) {
  test(`${name}: a drawing that already fits keeps its confirmed ${columns} columns (within 2.5 times from five tables)`, async () => {
    const d = await drawn(name);
    assert.equal(columnsOf(d), columns, `${name}: ${columnsOf(d)} columns, ${d.vb.w}×${d.vb.h}`);
    // The 2.5 rule is for drawings of five tables or more; two to four tables side by side are naturally wide
    // (and since the legend left the picture, a two-table row is wider than 2.5 on its own).
    if (d.tables.length >= 5) assert.ok(ratioOf(d) <= 2.5, `${name}: ratio ${ratioOf(d).toFixed(2)}, confirmed ${ratio} (${d.vb.w}×${d.vb.h})`);
  });
}

const CROWD = ['l1-physical', 'l1-logical', 'r2-small4', 'l2-hub', 'r3-e4-standalone', 'r4-mixed11', 'r4-concept-stacking'];

for (const name of CROWD) {
  test(`${name}: tables side by side are at least ${SIDE_GAP}px apart`, async () => {
    const d = await drawn(name);
    for (const a of d.tables) for (const b of d.tables) {
      if (a === b) continue;
      const A = a.box, B = b.box;
      const sameRows = A.y < B.y + B.h && B.y < A.y + A.h;
      if (!sameRows || B.x < A.x + A.w) continue;
      assert.ok(B.x - (A.x + A.w) >= SIDE_GAP, `${name}: ${a.id} and ${b.id} are ${B.x - (A.x + A.w)}px apart`);
    }
  });
}
