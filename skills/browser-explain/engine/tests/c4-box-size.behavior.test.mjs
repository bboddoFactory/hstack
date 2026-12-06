// Layer 9: boxes grow only as much as their content, wires and row alignment need (R4).
// Baseline is layer 8c-C (commit 7cd9f39): 56 oversize findings over the eight everyday drawings.
// Shrinking boxes also narrows gutters, so wires must still not crowd each other (R7) and every label must
// stay nearest its own wire without another wire running through it (R8).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {sandbox, run, clean} from './helpers/component.mjs';
import {checkC4Rules} from '../scripts/c4-rules.mjs';

const layout = resolve(import.meta.dirname, 'fixtures/c4-layout');
const before = {base: 3, branches: 6, clients: 7, context: 6, cycle: 5, large: 13, long: 5, 'two-hubs': 11};

async function check(name) {
  let report;
  await sandbox(async (dir, temp) => {
    const input = join(dir, `${name}.json`), out = join(dir, `${name}.svg`);
    await writeFile(input, await readFile(join(layout, `${name}.json`)));
    const result = await run(input, out, temp);
    assert.equal(result.code, 0, `${name}: ${result.stderr}`);
    report = await checkC4Rules(out, input);
    await clean(temp);
  });
  return report.details;
}

test('everyday drawings: oversize boxes at least halve in total, none gets worse, wires and labels stay clear', async () => {
  const now = {};
  for (const name of Object.keys(before)) {
    const d = await check(name);
    now[name] = d.R4.length;
    assert.deepEqual(d.R7, [], `${name} R7`);
    assert.deepEqual(d.R8, [], `${name} R8`);
  }
  for (const name of Object.keys(before)) assert.ok(now[name] <= before[name], `${name}: ${now[name]} oversize, was ${before[name]}`);
  const total = Object.values(now).reduce((a, b) => a + b, 0);
  assert.ok(total <= 28, `total ${total} oversize, was 56 (${JSON.stringify(now)})`);
});
