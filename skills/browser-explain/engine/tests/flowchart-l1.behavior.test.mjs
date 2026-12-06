// Flowchart layer 1 (task 흐름도-엔진): input and forward flow. The agent gives lanes, steps (start, end, task,
// decision) and edges; the engine draws a vertical-lane swimlane: lanes side by side in input order, steps top to
// bottom in list order (the ways out of one decision or parallel share a row side by side), right-angle lines with labels. Loops are layer 2 (flowchart-l2),
// parallel layer 3 (flowchart-l3), notes and change marks layer 4 (flowchart-l4).
// An engine-side failure is not the agent's to fix: it gets ENGINE_FAILED, details go only to the --log record.
import { help, example } from './helpers/help.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { json } from './helpers/component.mjs';
import { checkDrawing, draw, drawn, load, refused } from './helpers/flowchart.mjs';

for (const name of ['l1-one-lane', 'l1-lanes', 'l1-ends', 'l1-passing']) {
  test(`flowchart ${name}: lanes, steps in order, lines from step to step, nothing through a step or a word`, async () => {
    const input = await load(name);
    const { d } = await drawn(input);
    checkDrawing(input, d);
  });
}

test('flowchart: one lane still gets its lane head', async () => {
  const input = await load('l1-one-lane');
  const { d } = await drawn(input);
  assert.equal(d.lanes.length, 1);
  assert.equal(d.lanes[0].name, '개발자');
  assert.ok(d.lanes[0].nameBox.y + d.lanes[0].nameBox.h <= Math.min(...d.steps.map(s => s.shape.y)), 'the lane name is above every step');
});

test('flowchart: start and end are circles, a decision a diamond, a task a box (BPMN shapes)', async () => {
  const input = await load('l1-one-lane');
  const { d } = await drawn(input);
  const tag = id => d.steps.find(s => s.id === id).tag;
  assert.equal(tag('s'), 'circle'); assert.equal(tag('e'), 'circle');
  assert.equal(tag('d1'), 'polygon'); assert.equal(tag('t1'), 'rect');
  const dia = d.steps.find(s => s.id === 'd1').shape;
  assert.ok(Math.abs(dia.w - 50) <= 1 && Math.abs(dia.h - 50) <= 1, `decision is 50x50, got ${dia.w}x${dia.h}`);
  assert.ok(Math.abs(d.steps.find(s => s.id === 't1').shape.w - 190) <= 1, 'task box 190px wide');
});

test('flowchart: a long question beside a passing line does not sit on the line (the lane makes room)', async () => {
  // l1-passing: q2 -> b2 runs down the 처리자 lane past the row of the long question in 요청자. checkDrawing already
  // refuses any line through a word; this names the case.
  const input = await load('l1-passing');
  const { d } = await drawn(input);
  checkDrawing(input, d);
});

test('flowchart: same input, same bytes', async () => {
  const input = await load('l1-lanes');
  assert.equal((await draw(input)).svg, (await draw(input)).svg);
});

test('flowchart input: wrong input is refused with its path', async () => {
  const base = await load('l1-one-lane');
  const cases = [
    [i => { i.color = 'red'; }, 'input.color'],
    [i => { i.lanes = []; }, 'lanes'],
    [i => { i.lanes[0].color = 'red'; }, 'lanes[0].color'],
    [i => { i.lanes.push({ id: 'me', name: '또' }); }, 'lanes[1].id'],
    [i => { i.steps[1].color = 'red'; }, 'steps[1].color'],
    [i => { i.steps[1].kind = 'io'; }, 'steps[1].kind'],
    [i => { i.steps[1].lane = 'nobody'; }, 'steps[1].lane'],
    [i => { i.steps[2].id = 't1'; }, 'steps[2].id'],
    [i => { delete i.steps[1].name; }, 'steps[1].name'],
    [i => { i.steps[1].name = '  '; }, 'steps[1].name'],
    [i => { i.steps[0].number = '0'; }, 'steps[0].number'],
    [i => { i.edges[0].to = 'nowhere'; }, 'edges[0].to'],
    [i => { i.edges[0].from = 'nowhere'; }, 'edges[0].from'],
    [i => { i.edges[0].color = 'red'; }, 'edges[0].color'],
    [i => { delete i.edges[3].label; }, 'edges[3].label'],                       // a decision with two ways out: every way is labelled
    [i => { i.edges.push({ from: 't1', to: 'd1' }); }, 'edges[6]'],               // the same from and to twice
    [i => { i.edges.push({ from: 't3', to: 's' }); }, 'edges[6].to'],             // nothing goes into a start (BPMN 2.0.2)
    [i => { i.edges.push({ from: 'e', to: 't3' }); }, 'edges[6].from'],           // nothing leaves an end
    [i => { i.edges.push({ from: 't1', to: 't3' }); }, 'edges[6].from'],          // a task has one way out; branches go through a decision
    [i => { i.edges.push({ from: 's', to: 't3' }); }, 'edges[6].from'],           // so does a start
    [i => { i.steps[2].note = '정할 곳'; }, 'steps[2].note'],                     // a note belongs to a task
    [i => { i.steps[1].change = 'gone'; }, 'steps[1].change'],                    // new, changed or removed
    [i => { i.edges[0].change = 'gone'; }, 'edges[0].change'],
  ];
  for (const [mutate, target] of cases) {
    const input = structuredClone(base); mutate(input);
    refused((await draw(input)).result, target);
  }
});

test('flowchart input: an edge back to its own step is not supported', async () => {
  const input = await load('l1-one-lane');
  input.edges.push({ from: 't2', to: 't2', label: '다시' });
  refused((await draw(input)).result, 'edges[6]', 'UNSUPPORTED_LAYOUT');
});

test('flowchart input: limits are lanes 8, steps 60, edges 120', async () => {
  const lanes = await load('l1-one-lane');
  for (let k = 1; k <= 8; k++) lanes.lanes.push({ id: `x${k}`, name: `레인 ${k}` });
  refused((await draw(lanes)).result, 'lanes', 'LIMIT_EXCEEDED');
  const steps = { diagram: 'flowchart', title: '긴 사슬', lanes: [{ id: 'a', name: 'A' }], steps: [], edges: [] };
  for (let k = 0; k < 61; k++) steps.steps.push({ id: `t${k}`, kind: 'task', lane: 'a', name: `일 ${k}` });
  for (let k = 0; k < 60; k++) steps.edges.push({ from: `t${k}`, to: `t${k + 1}` });
  refused((await draw(steps)).result, 'steps', 'LIMIT_EXCEEDED');
});

test('flowchart: --help flowchart names the flowchart and its fields', async () => {
  const { stdout } = help('flowchart');
  for (const word of ['flowchart', 'lanes', 'steps', 'edges', 'start', 'end', 'task', 'decision', 'number'])
    assert.ok(stdout.includes(word), `--help mentions ${word}`);
});

for (const mode of ['tiny-text', 'disconnect', 'wrong-target']) {
  test(`flowchart engine-side failure (${mode}): ENGINE_FAILED without target, the old output stays, details only in --log`, async () => {
    const hook = pathToFileURL(resolve(import.meta.dirname, 'helpers/corrupt-flowchart.mjs')).href;
    const input = await load('l1-lanes');
    const { result, svg, log } = await draw(input, ['--log', '$DIR/engine.log'], { NODE_OPTIONS: `--import=${hook}`, DIAGRAM_FLOW_FAULT: mode }, 'OLD');
    assert.notEqual(result.code, 0);
    const body = json(result);
    assert.equal(body.error.code, 'ENGINE_FAILED');
    assert.deepEqual(Object.keys(body.error).sort(), ['code', 'message'], JSON.stringify(body.error));
    assert.match(body.error.message, /입력 문제가 아니/);
    assert.equal(svg, 'OLD', 'the previous output file is kept');
    const record = JSON.parse(log.trim().split('\n').at(-1));
    assert.equal(record.ok, false); assert.equal(record.diagram, 'flowchart');
    assert.ok(record.error?.detail, `the record says what failed: ${JSON.stringify(record).slice(0, 300)}`);
  });
}
