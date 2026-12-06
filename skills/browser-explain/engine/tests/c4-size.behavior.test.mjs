// Layer 8c-B: gutters reserve room only where a wire actually runs along them, so big drawings shrink.
// Baselines are the sizes layer 8c-A produced (commit ecb6d4d); the design experiment shrank them 19-49%.
// The fleet context is not held to its old area: the user-confirmed order puts aspect ratio before area,
// so turning its tall strip into a wider drawing may grow it (layer 8c-C).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {sandbox, run, clean} from './helpers/component.mjs';

const hard = resolve(import.meta.dirname, 'fixtures/c4-hard');
const before = {
  'astra-coldchain': [9963, 7227],
  'astra-port-call': [3463, 9301],
  'astra-subtitle-studio': [9043, 14063],
  'fable-collab-editor': [7102, 8571],
  'fable-commerce-checkout': [8327, 8331],
};

async function size(name) {
  let wh;
  await sandbox(async (dir, temp) => {
    const input = join(dir, `${name}.json`), out = join(dir, `${name}.svg`);
    await writeFile(input, await readFile(join(hard, `${name}.json`)));
    const result = await run(input, out, temp);
    assert.equal(result.code, 0, `${name}: ${result.stderr}`);
    const m = (await readFile(out, 'utf8')).match(/<svg[^>]*\swidth="(\d+(?:\.\d+)?)"[^>]*\sheight="(\d+(?:\.\d+)?)"/);
    wh = [+m[1], +m[2]];
    await clean(temp);
  });
  return wh;
}

for (const name of Object.keys(before))
  test(`${name}: the drawing takes at least 15% less area than before`, async () => {
    const [w, h] = await size(name), [w0, h0] = before[name];
    assert.ok(w * h <= 0.85 * w0 * h0, `${name}: ${w}x${h} vs ${w0}x${h0} (${Math.round(100 * w * h / (w0 * h0))}%)`);
  });
