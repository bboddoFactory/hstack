// Layer 8c-C: after the first placement, moving and swapping boxes untangles big drawings.
// Baselines are layer 8c-B (commit 0eb9147); the design experiment roughly halved crossings.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {sandbox, run, clean} from './helpers/component.mjs';
import {crossings} from './helpers/crossings.mjs';

const hard = resolve(import.meta.dirname, 'fixtures/c4-hard');
const layout = resolve(import.meta.dirname, 'fixtures/c4-layout');
const before = {
  'astra-coldchain': 33,
  'astra-port-call': 4,
  'astra-subtitle-studio': 54,
  'fable-collab-editor': 16,
  'fable-commerce-checkout': 26,
};

async function draw(dir, name) {
  let svg;
  await sandbox(async (tmp, temp) => {
    const input = join(tmp, `${name}.json`), out = join(tmp, `${name}.svg`);
    await writeFile(input, await readFile(join(dir, `${name}.json`)));
    const result = await run(input, out, temp);
    assert.equal(result.code, 0, `${name}: ${result.stderr}`);
    svg = await readFile(out, 'utf8');
    await clean(temp);
  });
  return svg;
}

test('big container drawings: wires cross at least 30% less in total, and no drawing gets worse', async () => {
  const now = {};
  for (const name of Object.keys(before)) now[name] = crossings(await draw(hard, name));
  for (const name of Object.keys(before)) assert.ok(now[name] <= before[name], `${name}: ${now[name]} crossings, was ${before[name]}`);
  const total = Object.values(now).reduce((a, b) => a + b, 0), was = Object.values(before).reduce((a, b) => a + b, 0);
  assert.ok(total <= 0.7 * was, `total ${total} crossings, was ${was} (${JSON.stringify(now)})`);
});

test('fable-fleet-telematics-context: the context drawing is not a tall strip (height at most 2.5x width)', async () => {
  const svg = await draw(hard, 'fable-fleet-telematics-context');
  const m = svg.match(/<svg[^>]*\swidth="([\d.]+)"[^>]*\sheight="([\d.]+)"/);
  assert.ok(+m[2] <= 2.5 * +m[1], `${m[1]}x${m[2]}`);
});

test('the existing eight drawings still have no crossing wires', async () => {
  for (const name of ['base', 'long', 'clients', 'context', 'branches', 'cycle', 'large', 'two-hubs'])
    assert.equal(crossings(await draw(layout, name)), 0, name);
});
