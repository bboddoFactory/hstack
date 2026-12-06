// Layer 7: the new C4 layout keeps the reading rules that the layout design guarantees by construction.
// Measured on the saved SVG by the independent checker (scripts/c4-rules.mjs), never by the engine's own score.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {sandbox, run, json, clean} from './helpers/component.mjs';
import {checkC4Rules} from '../scripts/c4-rules.mjs';

const fixtures = resolve(import.meta.dirname, 'fixtures/c4-layout');
const trees = ['base', 'long', 'clients', 'context'];
const all = [...trees, 'branches', 'cycle', 'large', 'two-hubs'];
// Rules the layout guarantees by construction (layout design, Fable 4절; 레이어 7 완료 기준).
const guaranteed = ['R1', 'R2', 'R5', 'R9', 'R10', 'R11'];

async function draw(name, dir, temp) {
  const src = join(fixtures, `${name}.json`), input = join(dir, `${name}.json`), out = join(dir, `${name}.svg`);
  await writeFile(input, await readFile(src));
  const result = await run(input, out, temp);
  assert.equal(result.code, 0, `${name}: ${result.stderr}`);
  assert.equal(json(result).ok, true);
  return {svg: await readFile(out, 'utf8'), report: await checkC4Rules(out, src)};
}

for (const name of all) test(`${name}: guaranteed reading rules hold and no wire runs through an unrelated box`, async () => {
  await sandbox(async (dir, temp) => {
    const {report} = await draw(name, dir, temp);
    for (const rule of guaranteed) assert.deepEqual(report.details[rule], [], `${name} ${rule}`);
    assert.deepEqual(report.details.R3.filter(v => v.why.startsWith('관계없는 상자') && v.why.endsWith('를 지나감')), [], `${name} wire through a box`);
    await clean(temp);
  });
});

for (const name of trees) test(`${name}: a tree of relations is drawn with every wire straight`, async () => {
  await sandbox(async (dir, temp) => {
    const {svg} = await draw(name, dir, temp);
    const bent = [...svg.matchAll(/<path\b[^>]*data-edge-index="(\d+)"[^>]*\sd="([^"]+)"/g)]
      .filter(m => (m[2].match(/[ML]/g) || []).length !== 2).map(m => m[1]);
    assert.deepEqual(bent, [], `${name} bent wires`);
    await clean(temp);
  });
});

test('two-hubs: a busy box that is not the hub grows for its wires without any wire crossing a box', async () => {
  await sandbox(async (dir, temp) => {
    const {report} = await draw('two-hubs', dir, temp);
    assert.deepEqual(report.details.R3.filter(v => v.why.endsWith('를 지나감') && v.why.includes('관계없는 상자') && !v.why.includes('옆')), []);
    assert.deepEqual(report.details.R1, []);
    await clean(temp);
  });
});
