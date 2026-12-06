// ERD review layer 5 (task ERD-엔진, second final review): wiring and ends checked against the input.
// - Two relations merging into one key row never enter the shared trunk from its two banks at the same height: the two
//   foreign-key tables would read as joined to each other by one straight line (리뷰-최종2-2.md N1). The inputs are every
//   case of it among the reviewers' 316 generated inputs, plus the reviewer's small reproduction (confirm-4).
// - The engine's final check compares each drawn end with the input (table, column and count). A drawing that is whole
//   and tidy but joins another column, or has "one" and "many" swapped, is refused (리뷰-최종2-1.md R3).
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { load, draw, read, checkLines, checkLabels } from './helpers/erd.mjs';
import { json } from './helpers/component.mjs';

const LINEUP = ['fc-011', 'fn-001', 'fp-001', 'fp-006', 'fp-029', 'fq-017-min', 'fq-017', 'fx-029', 'confirm-4'];

for (const n of LINEUP) {
  const name = `r5-lineup-${n}`;
  test(`${name}: relations merging into one key row never line up across the trunk`, async () => {
    const input = await load(name);
    const { result, svg } = await draw(input);
    assert.equal(result.code, 0, `${name}: ${result.stdout}${result.stderr}`);
    const d = await read(svg);
    checkLines(name, d, input);
    checkLabels(name, d, input);
  });
}

const hook = pathToFileURL(resolve(import.meta.dirname, 'helpers/corrupt-erd.mjs')).href;
const ordersUsers = {
  diagram: 'erd', title: '주문은 사용자 ID를 참조한다',
  tables: [
    { id: 'users', name: '사용자', columns: [{ name: 'id', keys: ['PK'] }, { name: 'email' }] },
    { id: 'orders', name: '주문', columns: [{ name: 'id', keys: ['PK'] }, { name: 'user_id', keys: ['FK'] }] },
  ],
  relations: [{ from: { table: 'orders', column: 'user_id', count: '0..*' }, to: { table: 'users', column: 'id', count: '1' } }],
};

for (const [fault, what] of [['wrong-column', 'joins the next column of the right table'], ['wrong-count', 'has "one" and "many" swapped']]) {
  test(`the final check refuses a tidy drawing whose end ${what}: ENGINE_FAILED, old file kept`, async () => {
    const { result, svg } = await draw(ordersUsers, [], { NODE_OPTIONS: `--import=${hook}`, DIAGRAM_ERD_FAULT: fault }, 'OLD');
    assert.equal(json(result).error?.code, 'ENGINE_FAILED', `${fault}: ${result.stdout}${result.stderr}`);
    assert.equal(svg, 'OLD');
  });
}

test('the same input without damage draws (the refusals above come from the damage alone)', async () => {
  const { result, svg } = await draw(ordersUsers);
  assert.equal(result.code, 0, `${result.stdout}${result.stderr}`);
  const d = await read(svg);
  checkLines('orders-users', d, ordersUsers);
});
