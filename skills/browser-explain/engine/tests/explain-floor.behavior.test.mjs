// Pictures from this engine are placed inside explanation pages (hstack browser-explain skill). Those pages have a
// reading floor: no text under 14px, no middle dots (·) the writer did not type, no second visible title under the
// page's own heading, and an agent must be able to learn every diagram kind's input from --help alone.
// Inputs under fixtures/explain/ are the ones agents wrote when the skill first used the engine on real pages.
import { help, example } from './helpers/help.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { sandbox, run } from './helpers/component.mjs';
import { settings as dataFlow } from './fixtures/l4-cases.mjs';

const root = resolve(import.meta.dirname, '..');
const fixtures = resolve(import.meta.dirname, 'fixtures');
const json = async path => JSON.parse(await readFile(join(fixtures, path), 'utf8'));
const noDots = value => JSON.parse(JSON.stringify(value).replaceAll('·', ','));

const CASES = {
  sequence: () => json('explain/sequence.json'),
  'sequence with opt, loop and alt': () => json('explain/sequence-long.json'),
  container: () => json('explain/container.json'),
  erd: () => json('explain/erd.json'),
  flowchart: () => json('explain/flowchart.json'),
  'state-machine': () => json('explain/state-machine.json'),
  component: async () => noDots(await json('macmic.json')),
  'data-flow': () => noDots(dataFlow),
};

async function draw(input) {
  let svg;
  await sandbox(async (dir, temp) => {
    const inPath = join(dir, 'in.json'), outPath = join(dir, 'out.svg');
    await writeFile(inPath, JSON.stringify(input));
    const r = await run(inPath, outPath, temp);
    assert.equal(r.code, 0, `engine failed: ${r.stdout}${r.stderr}`);
    svg = await readFile(outPath, 'utf8');
  });
  return svg;
}
// Text a reader can see: everything inside <text>, including legend symbols the viewer lifts out of <defs>.
const visibleText = svg => [...svg.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map(m => m[1].replace(/<[^>]+>/g, '')).join('\n');
const inputText = input => JSON.stringify(input);

for (const [name, make] of Object.entries(CASES)) {
  test(`${name}: no text under 14px`, async () => {
    const svg = await draw(await make());
    const sizes = [...svg.matchAll(/font-size\s*[:=]\s*"?\s*([\d.]+)/g)].map(m => Number(m[1]));
    assert.ok(sizes.length, 'no font sizes found');
    assert.deepEqual(sizes.filter(s => s < 14), [], 'font sizes under 14px');
  });

  test(`${name}: no middle dot the input did not contain`, async () => {
    const input = await make();
    assert.ok(!inputText(input).includes('·'), 'fixture must be dot-free');
    const text = visibleText(await draw(input));
    assert.deepEqual(text.split('\n').filter(l => l.includes('·')), []);
  });

  test(`${name}: the title is not drawn as visible text`, async () => {
    const input = await make();
    const svg = await draw(input);
    assert.ok(svg.includes(`<title>${input.title}</title>`), 'title kept as the SVG accessible name');
    assert.ok(!visibleText(svg).split('\n').some(l => l.trim() === input.title), 'title drawn inside the picture');
  });
}

test('flowchart without lanes draws one unnamed lane', async () => {
  const input = await json('explain/flowchart.json');
  const laneName = input.lanes[0].name;
  delete input.lanes;
  for (const s of input.steps) delete s.lane;
  const svg = await draw(input);
  assert.ok(!visibleText(svg).includes(laneName));
});

test('--help <kind> explains the input of every diagram kind', () => {
  // component: fields the validator requires (responsibility is named as the old name not to use)
  const component = help('component').stdout;
  for (const word of ['component', 'coordinator', 'implementation', 'inside', 'responsibility'])
    assert.ok(component.includes(word), `--help component does not mention ${word}`);
  // data-flow: roles and fields the validator accepts
  const dataFlow = help('data-flow').stdout;
  for (const word of ['data-flow', 'subject', 'process', 'focus', 'number'])
    assert.ok(dataFlow.includes(word), `--help data-flow does not mention ${word}`);
  // each kind has a runnable example (one JSON object per kind)
  for (const kind of ['component', 'data-flow', 'sequence', 'system-context', 'container', 'erd', 'flowchart', 'state-machine'])
    assert.equal(example(help(kind).stdout).diagram, kind, `--help ${kind} has no example for ${kind}`);
});

test('viewer page-flow picture name is at least 14px', async () => {
  const css = await readFile(join(root, 'viewer/diagram-viewer.css'), 'utf8');
  const rules = [...css.matchAll(/data-viewer-name\][^{]*\{([^}]*)\}/g)].map(m => m[1]);
  const sizes = rules.flatMap(r => [...r.matchAll(/font-size:\s*([\d.]+)px/g)].map(m => Number(m[1])));
  assert.ok(sizes.length, 'no font-size for the picture name');
  assert.deepEqual(sizes.filter(s => s < 14), []);
});
