// Flowchart final review (task 흐름도-엔진, 2026-11-18): two independent reviewers drew valid inputs the engine could
// not draw or drew so that a word reads as another line's. Each input here came from their reports.
//
// 리뷰-1, the engine draws them: a note on a branch standing in a cell beside another step; two branches on one row
// handing over to each other's lane on the next row; a parallel diamond that both receives and sends a loop. The --help
// text tells the agent what the engine does now (branches of a decision share a row; lines share a stem whatever their
// change state).
// 리뷰-2, words read as their own line's: several loops into one small shape each arrive on a level piece of their own
// before they merge, with the arrival label (and 새로) on that piece; a loop that comes down into a top vertex keeps
// its label on its own arrival piece too; a change badge on a way out sits after the split; a label is not nearer to an
// unrelated line than to its own. Seeded random flows hold all of it beyond the hand-made inputs.
import { help, example } from './helpers/help.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { checkDrawing, checkLoops, drawn, load, withReader } from './helpers/flowchart.mjs';
import { gen } from './helpers/flowchart-gen.mjs';
import { validate } from '../src/validate.mjs';
import { renderFlowchart } from '../src/flowchart.mjs';

const full = async name => {
  const input = await load(name);
  const { d } = await drawn(input);
  checkDrawing(input, d);
  checkLoops(input, d);
  return { input, d };
};

// ---- 리뷰-1: drawn, not ENGINE_FAILED ----

for (const name of ['r1-note-cells-decision', 'r1-note-cells-parallel']) {
  test(`flowchart ${name}: a note on a branch in a cell pushes the next cell aside, nothing covered`, async () => {
    const { input, d } = await full(name);
    const notes = input.steps.filter(s => s.note);
    assert.equal(d.notes.length, notes.length, 'every note drawn');
    for (const n of d.notes) for (const s of d.steps) assert.ok(n.box.x >= s.shape.x + s.shape.w || n.box.x + n.box.w <= s.shape.x || n.box.y >= s.shape.y + s.shape.h || n.box.y + n.box.h <= s.shape.y, `note of ${n.step} on step ${s.id}`);
  });
}

for (const name of ['r1-cross-adjacent', 'r1-cross-handoff']) {
  test(`flowchart ${name}: two branches on one row hand over to each other's lane on the next row`, async () => {
    await full(name);
  });
}

test('flowchart r1-parallel-loop: a parallel that both receives and sends a loop takes the incoming one at its top', async () => {
  const { d } = await full('r1-parallel-loop');
  assert.equal(d.edges.filter(e => e.kind === 'loop').length, 2);
});

test('flowchart: --help flowchart says what the engine does now', async () => {
  const { stdout } = help('flowchart');
  assert.ok(!stdout.includes('한 단계가 한 행'), '--help no longer says one step per row');
  assert.ok(!stdout.includes('줄기를 함께 쓰지 않습니다'), '--help no longer says lines with different change states keep apart');
  assert.match(stdout, /(판단|decision)[^.\n]*(같은 행|나란히)/, '--help says the ways out of a decision stand side by side');
});

// ---- 리뷰-2: words read as their own line's ----

for (const name of ['r2-loops-new-into-decision', 'r2-loops-removed-into-decision', 'l2-into-decision']) {
  test(`flowchart ${name}: loops into one decision each arrive on a piece of their own, label and badge there`, async () => {
    const { input, d } = await full(name);
    const q = input.edges.find(e => e.change && input.steps.findIndex(s => s.id === e.to) < input.steps.findIndex(s => s.id === e.from));
    if (q) assert.ok(d.badges.some(b => b.target.startsWith('edge:')), 'the changed loop has its badge');
  });
}

test('flowchart r2-top-loop-new: a loop down into a top vertex keeps its label and 새로 on its own arrival piece', async () => {
  const { input, d } = await full('r2-top-loop-new');
  const i = input.edges.findIndex(e => e.change === 'new');
  const label = d.labels.find(l => l.i === i), badge = d.badges.find(b => b.target === `edge:${i}`);
  assert.ok(badge, '새로 drawn');
  const near = Math.max(0, badge.box.x - (label.box.x + label.box.w), label.box.x - (badge.box.x + badge.box.w)) + Math.max(0, badge.box.y - (label.box.y + label.box.h), label.box.y - (badge.box.y + badge.box.h));
  assert.ok(near <= 12, `새로 beside the arrival label (${JSON.stringify(badge.box)} vs ${JSON.stringify(label.box)})`);
});

test('flowchart r2-branch-badge: a change badge on one way out of a parallel sits after the split', async () => {
  await full('r2-branch-badge');
});

// Seeded random flows: every valid one is drawn and passes the same checks. In-process (one browser) rather than one
// CLI call per input, so the engine's render entry is called directly; the CLI around it is covered above.
for (const [profile, seeds] of [['mixed', 30], ['change', 30]]) {
  test(`flowchart fuzz ${profile}: ${seeds} seeded random flows are drawn and read right`, { timeout: 180000 }, async () => {
    const failed = [];
    await withReader(async (read, browser) => {
      for (let seed = 1; seed <= seeds; seed++) {
        const input = gen(seed, profile);
        try { validate(structuredClone(input)); } catch { continue; }   // the generator may repeat an edge; refused as promised
        // A fresh page per drawing: render leaves its page on the finished SVG, and a second render on that page hangs.
        const page = await browser.newPage();
        try {
          const { svg } = await renderFlowchart(page, input, 'Apple SD Gothic Neo');
          const d = await read(svg);
          checkDrawing(input, d);
          checkLoops(input, d);
        } catch (error) {
          failed.push(`seed ${seed}: ${error.code ?? ''} ${error.detail ? JSON.stringify(error.detail).slice(0, 200) : error.message.split('\n')[0].slice(0, 200)}`);
        } finally { await page.close(); }
      }
    });
    assert.deepEqual(failed, [], `node -e "import('./tests/helpers/flowchart-gen.mjs').then(m => console.log(JSON.stringify(m.gen(SEED, '${profile}'))))" rebuilds an input`);
  });
}
