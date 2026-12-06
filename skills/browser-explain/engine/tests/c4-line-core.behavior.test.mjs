// Layer 10: result wires look different from request wires, and core boxes (core: true) are marked.
// Chosen by the user on the comparison board (DESIGN.md, "C4 요청·결과 선과 핵심 표시"): result wires are a
// lighter grey dashed line; a core box gets a blue border and a "핵심" badge; blue means core and nothing else.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {sandbox, run, json, clean} from './helpers/component.mjs';
import {lightSvg} from './helpers/roles.mjs';

const fixtures = resolve(import.meta.dirname, 'fixtures/c4-layout');
const load = async name => JSON.parse(await readFile(join(fixtures, `${name}.json`), 'utf8'));
const REQUEST = '#718095', RESULT = '#8b96a5', CORE = '#2f6fb0';

async function draw(input) {
  let out;
  await sandbox(async (dir, temp) => {
    const file = join(dir, 'in.json'), svgFile = join(dir, 'out.svg');
    await writeFile(file, JSON.stringify(input));
    const result = await run(file, svgFile, temp);
    out = {result, svg: result.code === 0 ? lightSvg(await readFile(svgFile, 'utf8')) : null};   // colour roles read as their light values
    await clean(temp);
  });
  return out;
}
const wires = svg => [...svg.matchAll(/<path\b[^>]*data-edge-index="[^"]*"[^>]*>/g)].map(m => m[0]);
const attr = (tag, k) => tag.match(new RegExp(`\\s${k}="([^"]*)"`))?.[1];
// The legend lives in <defs> (the shared viewer shows it from its legend button): from data-legend to the end of that <defs>.
const legendSpan = svg => { const i = svg.indexOf('data-legend'); return i < 0 ? [0, 0] : [i, svg.indexOf('</defs>', i)]; };
const legendOf = svg => { const [i, j] = legendSpan(svg); return svg.slice(i, j); };
const withoutLegend = svg => { const [i, j] = legendSpan(svg); return svg.slice(0, i) + svg.slice(j); };
const textOf = s => s.replace(/<[^>]+>/g, '');
const boxOf = (svg, id) => {
  const g = svg.match(new RegExp(`<g data-node-id="${id}"[^>]*>([\\s\\S]*?)</g>`))[1];
  const r = g.match(/<rect\b[^>]*>/)[0];
  return {stroke: attr(r, 'stroke'), width: +attr(r, 'width'), height: +attr(r, 'height')};
};

test('result wires are lighter grey dashed lines, request wires stay solid, and the legend shows both', async () => {
  const {result, svg} = await draw(await load('cycle'));
  assert.equal(result.code, 0, result.stderr);
  const ws = wires(svg), req = ws.filter(w => attr(w, 'data-kind') === 'request'), res = ws.filter(w => attr(w, 'data-kind') === 'result');
  assert.ok(req.length && res.length);
  for (const w of res) {
    assert.equal(attr(w, 'stroke'), RESULT, w);
    assert.ok(attr(w, 'stroke-dasharray'), `result wire is dashed: ${w}`);
  }
  for (const w of req) {
    assert.equal(attr(w, 'stroke'), REQUEST, w);
    assert.equal(attr(w, 'stroke-dasharray'), undefined, `request wire is solid: ${w}`);
  }
  const legend = legendOf(svg);
  assert.match(textOf(legend), /요청/);
  assert.match(textOf(legend), /결과/);
  assert.ok([...legend.matchAll(/<path\b[^>]*>/g)].some(m => attr(m[0], 'stroke') === RESULT && attr(m[0], 'stroke-dasharray')), 'legend draws the result line as in the drawing');
  assert.ok(!svg.includes(CORE), 'no blue without a core box');
});

test('a small core box next to a big ordinary box: blue border and a 핵심 badge, same size as without core', async () => {
  const plain = await load('large'), marked = structuredClone(plain);
  marked.nodes.find(n => n.id === 'worker').core = true;
  const a = await draw(plain), b = await draw(marked);
  assert.equal(b.result.code, 0, b.result.stderr);
  assert.equal(json(b.result).ok, true);
  const worker = boxOf(b.svg, 'worker'), server = boxOf(b.svg, 'server');
  assert.equal(worker.stroke, CORE);
  assert.notEqual(server.stroke, CORE);
  const before = boxOf(a.svg, 'worker');
  assert.deepEqual([worker.width, worker.height], [before.width, before.height], 'being core does not change the box size');
  assert.ok(server.width * server.height > worker.width * worker.height, 'the ordinary box stays the bigger one');
  // Not colour alone: the word 핵심 is drawn for the core box, and the legend explains it.
  assert.equal((textOf(withoutLegend(b.svg)).match(/핵심/g) || []).length, 1, 'one 핵심 badge outside the legend');
  assert.match(textOf(legendOf(b.svg)), /핵심/);
  // Blue is used for core marks only: every element painted blue is the core box or its badge/legend sample.
  for (const m of b.svg.matchAll(/<path\b[^>]*data-edge-index[^>]*>/g)) assert.ok(!m[0].includes(CORE), 'no wire is blue');
  assert.ok(!a.svg.includes(CORE), 'no blue when no box is core');
  assert.ok(!/핵심/.test(textOf(a.svg)), 'no 핵심 text when no box is core');
});

test('core: false draws like no core', async () => {
  const input = await load('large');
  input.nodes.find(n => n.id === 'worker').core = false;
  const {result, svg} = await draw(input);
  assert.equal(result.code, 0, result.stderr);
  assert.ok(!svg.includes(CORE) && !/핵심/.test(textOf(svg)));
});

test('core is only for container apps and stores; anything else fails as invalid input naming the field', async () => {
  const large = await load('large'), context = await load('context');
  const cases = [
    [large, n => n.role === 'external', true],
    [large, n => n.id === 'worker', 'yes'],
    [context, n => n.role === 'system', true],
    [context, n => n.role === 'person', true],
  ];
  for (const [base, pick, value] of cases) {
    const input = structuredClone(base), i = input.nodes.findIndex(pick);
    input.nodes[i].core = value;
    const {result} = await draw(input);
    assert.notEqual(result.code, 0, `${input.diagram} ${input.nodes[i].role} core=${value} must fail`);
    const error = json(result).error;
    assert.equal(error.code, 'INVALID_INPUT');
    assert.equal(error.target, `nodes[${i}].core`);
  }
});

// The legend explains each mark once. With result wires the request/result samples explain the arrows,
// so the general "화살표는 요청과 사용 방향" row would say the same thing twice; without result wires it stays.
test('the legend explains arrows once: request/result samples replace the general arrow row', async () => {
  const withResult = await draw(await load('cycle'));
  assert.equal(withResult.result.code, 0, withResult.result.stderr);
  const a = textOf(legendOf(withResult.svg));
  assert.doesNotMatch(a, /화살표는 요청과 사용 방향/);
  assert.match(a, /요청/);
  assert.match(a, /결과/);

  const plain = await load('base');
  for (const e of plain.edges) delete e.result;
  const without = await draw(plain);
  assert.equal(without.result.code, 0, without.result.stderr);
  const b = textOf(legendOf(without.svg));
  assert.match(b, /화살표는 요청과 사용 방향/);
  assert.doesNotMatch(b, /결과/);
});

// Review-1: marking a box as core must not make the drawing fail. In subtitle-studio, project-api has wires
// entering its top edge where the badge sits; the engine must pick a placement whose wires miss the badge
// instead of trying only placements that collide and then refusing (found in the final review).
test('core on a box whose top edge takes wires still draws: the badge is kept clear of every wire', async () => {
  const input = JSON.parse(await readFile(resolve(import.meta.dirname, 'fixtures/c4-hard/astra-subtitle-studio.json'), 'utf8'));
  input.nodes.find(n => n.id === 'project-api').core = true;
  const {result, svg} = await draw(input);
  assert.equal(result.code, 0, result.stdout + result.stderr);
  assert.equal(json(result).ok, true);
  const body = withoutLegend(svg);
  assert.equal((textOf(body).match(/핵심/g) || []).length, 1, 'one 핵심 badge');
  assert.equal(boxOf(svg, 'project-api').stroke, CORE);
});
