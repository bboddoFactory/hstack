// Layer 8: placement and side candidates scored lexicographically remove avoidable crossings and over-long chains.
// Crossings are counted on the saved SVG like the earlier experiments (interior orthogonal crossings between different wires).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {sandbox, run, json, clean} from './helpers/component.mjs';
import {checkC4Rules} from '../scripts/c4-rules.mjs';

const fixtures = resolve(import.meta.dirname, 'fixtures/c4-layout');
const all = ['base', 'long', 'clients', 'context', 'branches', 'cycle', 'large', 'two-hubs'];
// Provisional reading-distance limit for R6 until the user fixes it on screen (layer 8 decision).
const MAX_RATIO = 2.5;

const wiresOf = svg => [...svg.matchAll(/<path\b[^>]*data-edge-index="(\d+)"[^>]*\sd="([^"]+)"/g)]
  .map(m => [...m[2].matchAll(/[ML]\s*(-?[\d.]+)[ ,]+(-?[\d.]+)/g)].map(p => [+p[1], +p[2]]));
function crossings(svg) {
  const ws = wiresOf(svg); let n = 0;
  for (let i = 0; i < ws.length; i++) for (let j = i + 1; j < ws.length; j++) {
    const hits = new Set();
    for (let a = 1; a < ws[i].length; a++) for (let b = 1; b < ws[j].length; b++) {
      let [p, q] = [ws[i][a - 1], ws[i][a]], [r, s] = [ws[j][b - 1], ws[j][b]];
      if (p[1] === q[1] && r[0] === s[0]) {} else if (p[0] === q[0] && r[1] === s[1]) { [p, q, r, s] = [r, s, p, q]; } else continue;
      const x = r[0], y = p[1];
      if (Math.min(p[0], q[0]) < x && x < Math.max(p[0], q[0]) && Math.min(r[1], s[1]) < y && y < Math.max(r[1], s[1])) hits.add(`${x},${y}`);
    }
    n += hits.size;
  }
  return n;
}
async function draw(name, dir, temp) {
  const src = join(fixtures, `${name}.json`), input = join(dir, `${name}.json`), out = join(dir, `${name}.svg`);
  await writeFile(input, await readFile(src));
  const result = await run(input, out, temp);
  assert.equal(result.code, 0, `${name}: ${result.stderr}`);
  assert.equal(json(result).ok, true);
  return {svg: await readFile(out, 'utf8'), report: await checkC4Rules(out, src)};
}

for (const name of all) test(`${name}: no avoidable crossing, no wire around the outside, readable proportions`, async () => {
  await sandbox(async (dir, temp) => {
    const {svg, report} = await draw(name, dir, temp);
    assert.equal(crossings(svg), 0, `${name} crossings`);
    assert.deepEqual(report.details.R3.filter(v => v.why.includes('둘레')), [], `${name} wire around the outside`);
    assert.ok(report.R6.ratio <= MAX_RATIO && 1 / report.R6.ratio <= MAX_RATIO, `${name} ratio ${report.R6.ratio}`);
    await clean(temp);
  });
});

test('two-hubs: a tree with two busy boxes is drawn with every wire straight', async () => {
  await sandbox(async (dir, temp) => {
    const {svg} = await draw('two-hubs', dir, temp);
    assert.deepEqual(wiresOf(svg).map((w, i) => [i, w.length]).filter(([, n]) => n !== 2), []);
    await clean(temp);
  });
});

test('branches: a wire may leave the top or bottom side of a box when that avoids a detour', async () => {
  await sandbox(async (dir, temp) => {
    const {svg} = await draw('branches', dir, temp);
    const sides = [...svg.matchAll(/<path\b[^>]*data-from="server"[^>]*\sd="M\s*(-?[\d.]+)[ ,]+(-?[\d.]+)/g)].map(m => +m[2]);
    const box = svg.match(/<g data-node-id="server">\s*<rect[^>]*\sy="(-?[\d.]+)"[^>]*height="([\d.]+)"/);
    const top = +box[1], bottom = top + +box[2];
    assert.ok(sides.some(y => Math.abs(y - top) < 1 || Math.abs(y - bottom) < 1), 'some server wire uses its top or bottom side');
    await clean(temp);
  });
});

// Layer 8c-C: directly connected boxes sit near each other.
for (const name of all) test(`${name}: connected boxes are not placed far apart`, async () => {
  await sandbox(async (dir, temp) => {
    const {report} = await draw(name, dir, temp);
    assert.deepEqual(report.details.R3.filter(v => v.why.includes('떨어짐')), [], `${name} connected boxes placed far apart`);
    await clean(temp);
  });
});
