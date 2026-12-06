// Review-2: the engine reports what happened as a diagnostic record for whoever improves it later; it does not
// decide where records are kept (the future MCP server will). The CLI, used for now, appends one JSON line per
// call to the file given with --log. The calling agent's output carries only what it can fix.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile, readdir} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {sandbox, run, json, clean} from './helpers/component.mjs';

const src = resolve(import.meta.dirname, 'fixtures/c4-hard/astra-coldchain.json');
const lines = async file => (await readFile(file, 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l));

test('with --log each call appends one JSON line: when, which engine, the input, and how the drawing was chosen', async () => {
  await sandbox(async (dir, temp) => {
    const input = join(dir, 'in.json'), log = join(dir, 'engine.log');
    const original = JSON.parse(await readFile(src, 'utf8'));
    await writeFile(input, JSON.stringify(original));
    const first = await run(input, join(dir, 'a.svg'), temp, ['--log', log]);
    assert.equal(first.code, 0, first.stderr);
    assert.deepEqual((json(first).notices || []).filter(n => n.code === 'READING_RULE'), [], 'reading rules are not sent to the agent');
    const second = await run(input, join(dir, 'b.svg'), temp, ['--log', log]);
    assert.equal(second.code, 0, second.stderr);

    const records = await lines(log);
    assert.equal(records.length, 2, 'one line per call, appended');
    const r = records[0];
    assert.equal(r.ok, true);
    assert.ok(!Number.isNaN(Date.parse(r.time)), `time: ${r.time}`);
    assert.ok(r.engine === null || /^[0-9a-f]{7,40}$/.test(r.engine), `engine version: ${r.engine}`);
    assert.equal(r.diagram, 'container');
    assert.deepEqual(r.input, original, 'the whole input, so the call can be reproduced');
    assert.ok(Number.isFinite(r.durationMs) && r.durationMs > 0);
    // How the layout was chosen: candidates, work spent, the chosen score, and the reading rules it still misses.
    assert.ok(r.layout.candidates >= 1);
    assert.ok(r.layout.work.used > 0 && r.layout.work.used <= r.layout.work.limit);
    assert.ok(Array.isArray(r.layout.score) && r.layout.score.length > 0);
    assert.ok(Array.isArray(r.layout.reading));
    for (const v of r.layout.reading) assert.ok(/^R\d+$/.test(v.rule) && typeof v.target === 'string', JSON.stringify(v));
    await clean(temp);
  });
});

test('a failed call is logged too, with the error the agent got', async () => {
  await sandbox(async (dir, temp) => {
    const input = join(dir, 'in.json'), log = join(dir, 'engine.log');
    const bad = JSON.parse(await readFile(src, 'utf8'));
    bad.nodes.find(n => n.role === 'app').core = 'yes';
    await writeFile(input, JSON.stringify(bad));
    const result = await run(input, join(dir, 'out.svg'), temp, ['--log', log]);
    assert.notEqual(result.code, 0);
    const [r] = await lines(log);
    assert.equal(r.ok, false);
    assert.deepEqual(r.error, json(result).error, 'the same error the agent saw');
    assert.deepEqual(r.input, bad);
    await clean(temp);
  });
});

test('without --log nothing is written next to the drawing', async () => {
  await sandbox(async (dir, temp) => {
    const input = join(dir, 'in.json');
    await writeFile(input, await readFile(src));
    const result = await run(input, join(dir, 'out.svg'), temp);
    assert.equal(result.code, 0, result.stderr);
    assert.deepEqual((await readdir(dir)).sort(), ['in.json', 'out.svg', 'runtime']);
    await clean(temp);
  });
});
