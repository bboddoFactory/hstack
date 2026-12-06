// ERD review layer 2 (task ERD-엔진, final review): one router owns every vertical run in a gutter, merged entries
// included, and each end has one place. Common small schemas (three levels, mutual references, concept 1:N with N:M,
// shared primary keys) and named relations draw. Lines stay 8px apart (GAP in helpers/erd.mjs), every relation's line
// reaches both end marks, the title stays clear, and the final check refuses a broken line or a missing trunk.
// Inputs are the reviewers' minimal reproductions (리뷰-최종-1.md, 리뷰-최종-2.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { json } from './helpers/component.mjs';
import { load, draw, drawn, checkLines, checkLabels } from './helpers/erd.mjs';

const CASES = [
  ['r2-small4', 'categories ← products ← product_tags, order_items'],
  ['r2-m1-three-levels', 'orgs ← users ← posts, comments'],
  ['r2-m1b-blog', 'blog with comments → posts'],
  ['r2-m3-company', 'departments ↔ employees, projects'],
  ['r2-e18-x-min', 'a ↔ b, c → a'],
  ['r2-e5-wide-sibling-min', 'users → orgs, two more → users'],
  ['r2-m2-concept-nm', 'concept 1:N with N:M'],
  ['r2-e1b-shared-pk-same-count', 'shared primary key 1:1 pointed at again'],
  ['r2-e19-mutual', 'mutual references with names'],
  ['r2-e16-l5-tangle-named', 'twenty tables, every relation named'],
  ['r2-e16-l5-tenant-named', 'multi-tenant, every relation named'],
  ['r2-e17-tangle-changes', 'twenty tables, mixed change marks'],
  ['r2-e7-label-600', 'a 600-character relation name'],
  ['r2-self-label-300', 'a 300-character self reference name'],
  ['r2-self-title', 'a tall concept table under a long title'],
  ['r2-self-concept-4', 'four named self references on a concept table'],
  ['r2-t60-self2x30', '30 tables with two named self references each'],
  ['r2-concept-roles', 'one concept pair, two named roles'],
];

for (const [name, what] of CASES) {
  test(`${name} (${what}): draws, ends on their rows, lines joined end to end and 8px apart, title clear`, async () => {
    const { input, d } = await drawn(name);
    checkLines(name, d, input);
    checkLabels(name, d, input);
  });
}

// The earlier layers' tests call the same checkLines, so they hold the stricter checks too.

const hook = pathToFileURL(resolve(import.meta.dirname, 'helpers/corrupt-erd.mjs')).href;
for (const [fault, fixture] of [['disconnect', 'l2-logical'], ['drop-trunks', 'l2-hub']]) {
  test(`the final check refuses a drawing whose lines no longer join their ends (${fault})`, async () => {
    const { result, svg } = await draw(await load(fixture), [], { NODE_OPTIONS: `--import=${hook}`, DIAGRAM_ERD_FAULT: fault }, 'OLD');
    assert.equal(json(result).error?.code, 'ENGINE_FAILED', `${fault}: ${result.stdout}${result.stderr}`);
    assert.equal(svg, 'OLD');
  });
}

test('many change marks: thirty tables with 25 new columns each still draw in under 10 seconds', async () => {
  const input = await load('l5-tangle30');
  for (const t of input.tables) for (let k = 0; k < 25; k++) t.columns.push({ name: `extra_${k}`, type: 'text', change: 'new' });
  const t0 = Date.now();
  const { result } = await draw(input);
  assert.equal(result.code, 0, `${result.stdout}${result.stderr}`);
  assert.ok(Date.now() - t0 < 10000, `${Date.now() - t0}ms`);
});
