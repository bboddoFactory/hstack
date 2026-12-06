// Layer 6: request/result pairs in C4 input (edge.result) reach the saved SVG as two wires that know they are a pair.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {sandbox, run, json, clean} from './helpers/component.mjs';

const fixtures = resolve(import.meta.dirname, 'fixtures/c4-layout');
const cases = ['base', 'long', 'clients', 'branches', 'cycle', 'large', 'context'];
const load = async name => JSON.parse(await readFile(join(fixtures, `${name}.json`), 'utf8'));
const wires = svg => [...svg.matchAll(/<path\b[^>]*data-edge-index="[^"]*"[^>]*>/g)].map(m => {
  const at = k => m[0].match(new RegExp(`${k}="([^"]*)"`))?.[1];
  return {index: at('data-edge-index'), from: at('data-from'), to: at('data-to'), kind: at('data-kind'), pair: at('data-pair')};
});

test('paired relation is drawn as a request wire and a result wire that share a pair id', async () => {
  await sandbox(async (dir, temp) => {
    const input = await load('base'), file = join(dir, 'in.json'), out = join(dir, 'out.svg');
    await writeFile(file, JSON.stringify(input));
    const result = await run(file, out, temp);
    assert.equal(result.code, 0, result.stderr);
    assert.equal(json(result).ok, true);
    const svg = await readFile(out, 'utf8'), ws = wires(svg);
    const flat = input.edges.reduce((n, e) => n + (e.result ? 2 : 1), 0);
    assert.equal(ws.length, flat, 'every request and every result is its own wire');
    input.edges.forEach((e, i) => {
      if (e.result) {
        const pair = ws.filter(w => w.pair === String(i));
        assert.equal(pair.length, 2, `edges[${i}] has two wires`);
        const req = pair.find(w => w.kind === 'request'), res = pair.find(w => w.kind === 'result');
        assert.ok(req && res, `edges[${i}] has one request and one result wire`);
        assert.deepEqual([req.from, req.to], [e.from, e.to], 'request keeps the input direction');
        assert.deepEqual([res.from, res.to], [e.to, e.from], 'result goes back to the caller');
        assert.ok(svg.replace(/\s/g, '').includes(e.result.label.replace(/\s/g, '')), 'result label is drawn');
      } else {
        const w = ws.filter(w => w.from === e.from && w.to === e.to && w.pair === undefined);
        assert.equal(w.length, 1, `edges[${i}] without result is one unpaired wire`);
        assert.equal(w[0].kind, 'request');
      }
      assert.ok(svg.replace(/\s/g, '').includes(e.label.replace(/\s/g, '')), 'request label is drawn');
    });
    await clean(temp);
  });
});

test('malformed result fails as invalid input naming the field and keeps the previous output', async () => {
  const bad = [
    [e => ({...e, result: 'x'}), 'edges[0].result'],
    [e => ({...e, result: {}}), 'edges[0].result.label'],
    [e => ({...e, result: {label: '결과', color: 'red'}}), 'edges[0].result.color'],
    [e => ({...e, result: {label: ''}}), 'edges[0].result.label'],
  ];
  for (const [change, target] of bad) await sandbox(async (dir, temp) => {
    const input = await load('base'); input.edges[0] = change(input.edges[0]);
    const file = join(dir, 'in.json'), out = join(dir, 'out.svg');
    await writeFile(file, JSON.stringify(input)); await writeFile(out, 'previous');
    const result = await run(file, out, temp);
    assert.notEqual(result.code, 0);
    const error = json(result).error;
    assert.equal(error.code, 'INVALID_INPUT');
    assert.equal(error.target, target);
    assert.equal(await readFile(out, 'utf8'), 'previous');
    await clean(temp);
  });
});

test('opposite relations without result still draw, and the success output names them as unpaired', async () => {
  await sandbox(async (dir, temp) => {
    const old = JSON.parse(await readFile(resolve(import.meta.dirname, 'fixtures/book-container.json'), 'utf8'));
    const file = join(dir, 'in.json'), out = join(dir, 'out.svg');
    await writeFile(file, JSON.stringify(old));
    const result = await run(file, out, temp);
    assert.equal(result.code, 0, result.stderr);
    const body = json(result);
    assert.equal(body.ok, true);
    const ws = wires(await readFile(out, 'utf8'));
    assert.equal(ws.length, old.edges.length);
    assert.ok(ws.every(w => w.pair === undefined && w.kind === 'request'));
    const notice = (body.notices || []).find(n => n.code === 'UNPAIRED_OPPOSITE');
    assert.ok(notice, 'success output warns about opposite relations that are not paired');
    assert.match(notice.target, /edges\[0\]/);
    assert.match(notice.target, /edges\[1\]/);
    await clean(temp);
  });
});

test('all seven paired scenarios still generate with the current layout', async () => {
  for (const name of cases) await sandbox(async (dir, temp) => {
    const file = join(dir, 'in.json'), out = join(dir, 'out.svg');
    await writeFile(file, JSON.stringify(await load(name)));
    const result = await run(file, out, temp);
    assert.equal(result.code, 0, `${name}: ${result.stderr}`);
    await clean(temp);
  });
});
