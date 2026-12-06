// State-machine final review fixes (task 상태-전이도-엔진, 리뷰-최종-정리.md).
// 리뷰-1: the final check looks at the arrowhead as drawn — a mirrored triangle (pointing back along the line) or a
// zero-size marker is an engine failure, not a saved drawing. Two transitions that differ only in spaces are the same
// transition (they would draw as two identical lines) and are refused like any duplicate.
// 리뷰-2: the slowest shape inside the 30·60 limit (30 states in a row, every other transition from the bottom back
// to the top) draws well inside the CLI's 15-second time limit: under half of it, even with the whole suite's Chrome
// instances running at once (alone it takes about 1 second; before the fix it took about 9).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';
import { json, sandbox } from './helpers/component.mjs';
import { draw, load, refused } from './helpers/state.mjs';

// Chrome picture of an SVG, to tell whether a damage is visible at all.
async function picture(svg) {
  let png;
  await sandbox(async dir => {
    const file = join(dir, 'p.svg');
    await writeFile(file, svg);
    const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: join(dir, 'pic') });
    try { const page = await browser.newPage(); await page.setViewport({ width: 900, height: 900 }); await page.goto(pathToFileURL(file).href); png = Buffer.from(await page.screenshot({ fullPage: true })); }
    finally { await browser.close(); }
  });
  return png;
}

test('an arrowhead mirrored to point back, or drawn at zero size, is an engine failure (and the damage is really visible)', async () => {
  const hook = pathToFileURL(resolve(import.meta.dirname, 'helpers/corrupt-state.mjs')).href;
  const input = await load('task-card');
  const normal = (await draw(input)).svg;
  assert.ok(normal, 'the undamaged drawing is made');
  for (const mode of ['marker-reverse', 'marker-zero']) {
    let dumped;
    await sandbox(async dir => {
      const dump = join(dir, 'damaged.svg');
      const { result, svg, log } = await draw(input, ['--log', '$DIR/engine.log'], { NODE_OPTIONS: `--import=${hook}`, DIAGRAM_STATE_FAULT: mode, DIAGRAM_STATE_FAULT_DUMP: dump }, 'OLD');
      dumped = await readFile(dump, 'utf8');
      assert.notEqual(result.code, 0, `${mode}: should fail`);
      assert.equal(json(result).error.code, 'ENGINE_FAILED', `${mode}: ${result.stdout}${result.stderr}`);
      assert.equal(svg, 'OLD', `${mode}: the previous output is kept`);
      assert.ok(JSON.parse(log.trim().split('\n').at(-1)).error?.detail, `${mode}: the record says what failed`);
    });
    assert.ok(!(await picture(dumped)).equals(await picture(normal)), `${mode}: the damaged drawing looks different (otherwise this test proves nothing)`);
  }
});

test('two transitions that differ only in spaces are a duplicate and are refused', async () => {
  const base = { diagram: 'state-machine', title: '공백', initial: 'a', states: [{ id: 'a', name: '가' }, { id: 'b', name: '나' }] };
  refused((await draw({ ...base, transitions: [{ from: 'a', to: 'b', event: '가자' }, { from: 'a', to: 'b', event: '가자 ' }] })).result, 'transitions[1]');
  refused((await draw({ ...base, transitions: [{ from: 'a', to: 'b', event: '가 자', guard: '준비됨' }, { from: 'a', to: 'b', event: '가  자', guard: ' 준비됨' }] })).result, 'transitions[1]');
  const { result } = await draw({ ...base, transitions: [{ from: 'a', to: 'b', event: '가자' }, { from: 'a', to: 'b', event: '가자2' }] });
  assert.equal(result.code, 0, 'different words still draw');
});

test('the slowest shape inside the limit (30 in a row, 30 lines from the bottom back to the top) draws in under half of the CLI 15-second limit (7.5 seconds of engine time)', async () => {
  const input = await load('size-worst-back');
  assert.equal(input.states.length, 30); assert.equal(input.transitions.length, 60);
  const { result, log } = await draw(input, ['--log', '$DIR/engine.log']);
  assert.equal(result.code, 0, `${result.stdout}${result.stderr}`);
  const ms = JSON.parse(log.trim().split('\n').at(-1)).durationMs;
  assert.ok(ms < 7500, `engine time ${Math.round(ms)}ms (the CLI gives up at 15000ms; before this fix it was about 9000ms)`);
});
