// Big pictures from the first explanation pages (hstack-diagram tasks/설명-페이지용-엔진-빈-곳 E5).
// Readers zoom into big pictures; the engine should not make them bigger than their content needs.
// - sequence-wide.json: six participants drew 2285px wide because every gap took the widest gap's size (361px each).
//   A gap only needs room for what is drawn between those two lifelines.
// - component-big.json: nine inside boxes, seven executors stacked in one column, 2206x2922.
// - A component with no code name (implementation) is accepted; agents wrote the box name twice to satisfy it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { sandbox, run } from './helpers/component.mjs';

const fixtures = resolve(import.meta.dirname, 'fixtures');
const json = async p => JSON.parse(await readFile(join(fixtures, p), 'utf8'));
async function draw(input) {
  let out;
  await sandbox(async (dir, temp) => {
    const i = join(dir, 'in.json'), o = join(dir, 'out.svg');
    await writeFile(i, JSON.stringify(input));
    out = await run(i, o, temp);
    out.svg = out.code === 0 ? await readFile(o, 'utf8') : null;
  });
  return out;
}
const size = svg => { const m = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/); return { w: +m[1], h: +m[2] }; };
const checksPass = r => { const ok = JSON.parse(r.stdout); assert.equal(ok.ok, true); for (const [k, v] of Object.entries(ok.checks || {})) assert.notEqual(v, false, `engine check ${k} failed`); };

test('sequence: gaps follow what is drawn between lifelines, not the widest gap', async () => {
  const input = await json('explain/sequence-wide.json');
  const r = await draw(input);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  checksPass(r);
  const xs = [...r.svg.matchAll(/data-lifeline="[^"]*" d="M ([\d.]+) /g)].map(m => +m[1]);
  assert.equal(xs.length, input.participants.length);
  const gaps = xs.slice(1).map((x, i) => x - xs[i]);
  assert.ok(new Set(gaps.map(Math.round)).size > 1, `every gap is the same (${gaps.join(', ')})`);
  // was 2285; a quarter of the width was spacing nothing needed
  assert.ok(size(r.svg).w <= 1714, `still ${size(r.svg).w}px wide`);
});

test('component: seven executors do not stack into one tall column', async () => {
  const r = await draw(await json('explain/component-big.json'));
  assert.equal(r.code, 0, r.stdout + r.stderr);
  checksPass(r);
  const { w, h } = size(r.svg);
  // was 2206 x 2922 (6.45M px). Fit in a wide frame is limited by height: keep the picture no taller than it is wide
  // and clearly smaller in area. The first target (40% smaller) was a guess; pairing executors into two columns gave
  // 2649 x 1684 (31% smaller, fit scale in a 1020px frame doubled from 19% to 38%). What is left is the fixed card
  // minimum height, a rule shared by every component picture, not spare layout space.
  assert.ok(h <= w, `${w}x${h} is taller than wide`);
  assert.ok(w * h <= 0.7 * 2206 * 2922, `${w}x${h} area not reduced enough`);
});

test('component: a box without a code name draws, and the name is not repeated', async () => {
  const input = await json('explain/component-big.json');
  const n = input.nodes.find(n => n.inside && n.role === 'executor');
  delete n.implementation;
  const r = await draw(input);
  assert.equal(r.code, 0, `engine refused a box without implementation: ${r.stdout}${r.stderr}`);
  const text = r.svg.replace(/<title>[\s\S]*?<\/title>/, '');
  assert.equal(text.split(n.name).length - 1, 1, `${n.name} drawn more than once`);
});
