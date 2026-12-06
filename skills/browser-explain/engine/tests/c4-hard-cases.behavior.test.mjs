// Layer 8c-A: realistic, independently authored architectures (18-20 boxes, 30-35 relations, busy contexts)
// are drawn instead of failing. Only wrong pictures may fail. Reading rules a drawing misses are not sent to the
// calling agent (it cannot move boxes, so it could not act on them); they go to the engine's diagnostic record.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile, readdir} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {sandbox, run, json, clean} from './helpers/component.mjs';
import {checkC4Rules} from '../scripts/c4-rules.mjs';

const hard = resolve(import.meta.dirname, 'fixtures/c4-hard');
const layout = resolve(import.meta.dirname, 'fixtures/c4-layout');
const names = (await readdir(hard)).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)).sort();

async function draw(dir, temp, src, name) {
  const input = join(dir, `${name}.json`), out = join(dir, `${name}.svg`);
  await writeFile(input, await readFile(src));
  const result = await run(input, out, temp);
  return {result, out};
}

for (const name of names) test(`${name}: a realistic architecture is drawn, not refused`, async () => {
  await sandbox(async (dir, temp) => {
    const src = join(hard, `${name}.json`);
    const {result, out} = await draw(dir, temp, src, name);
    assert.equal(result.code, 0, `${name}: ${result.stderr}`);
    const body = json(result);
    assert.equal(body.ok, true);
    // Wrong pictures are never returned: no wire through a box, inside wires stay inside the boundary.
    const report = await checkC4Rules(out, src);
    assert.deepEqual(report.details.R9, [], `${name} R9`);
    assert.deepEqual(report.details.R3.filter(v => v.why.includes('관계없는 상자') && v.why.endsWith('를 지나감') && !v.why.includes('옆')), [], `${name} wire through a box`);
    // The agent only hears what it can fix: no reading-rule notices.
    assert.deepEqual((body.notices || []).filter(n => n.code === 'READING_RULE'), [], `${name} READING_RULE`);
    await clean(temp);
  });
});
