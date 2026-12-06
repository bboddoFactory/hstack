// Flowchart layer 6 (task 흐름도-엔진, user choice 2026-11-17): the ways out of a decision stand side by side on one
// row like parallel branches — only one of them is taken, so stacking them would read as an order. A branch that a
// loop comes into keeps a row of its own (the loop enters from the far left and would cut through a step beside it).
// The parallel legend says the join waits: every branch must finish before the flow goes on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDrawing, draw, drawn, load } from './helpers/flowchart.mjs';

const step = (d, id) => d.steps.find(s => s.id === id);
const sameRow = (a, b) => Math.min(a.shape.y + a.shape.h, b.shape.y + b.shape.h) - Math.max(a.shape.y, b.shape.y) > 0;

test('flowchart: the two ways out of a decision stand on one row', async () => {
  const input = await load('l1-passing');
  const { d } = await drawn(input);
  checkDrawing(input, d);
  assert.ok(sameRow(step(d, 'b2'), step(d, 'a2')), '처리 and 다시 요청 on one row');
});

test('flowchart: three ways out, two in one lane, share the row in cells', async () => {
  const input = await load('l1-ends');
  const { d } = await drawn(input);
  checkDrawing(input, d);
  const [ok, no, late] = ['ok', 'no', 'late'].map(id => step(d, id));
  assert.ok(sameRow(ok, no) && sameRow(no, late), '완료 화면, 취소 안내, 시간 초과 기록 on one row');
  assert.ok(ok.shape.x + ok.shape.w <= no.shape.x, '완료 화면 (first in the list) left of 취소 안내 in the 사용자 lane');
});

test('flowchart: a branch a loop comes into keeps its own row', async () => {
  const input = await load('l6-branch-loop');
  const { d } = await drawn(input);
  checkDrawing(input, d);
  assert.ok(!sameRow(step(d, 'a'), step(d, 'b')), '준비하기 receives a loop, so it does not stand beside 바로 보내기');
});

test('flowchart: the parallel legend says the join waits for every branch', async () => {
  const { result, svg } = await draw(await load('l3-fork-lanes'));
  assert.equal(result.code, 0);
  const defs = svg.slice(svg.indexOf('<defs'));
  assert.match(defs, /모두 끝나야 다음으로/);
});
