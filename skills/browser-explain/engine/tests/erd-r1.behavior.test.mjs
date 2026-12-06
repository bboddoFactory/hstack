// ERD review layer 1 (task ERD-엔진, final review): problems the agent can fix are input errors with a path, not
// engine failures; the help text teaches the whole ERD input with an example that actually draws; the legend reads
// at one size (15px, like the sequence legend).
import { help, example } from './helpers/help.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { json } from './helpers/component.mjs';
import { load, draw, refused, read } from './helpers/erd.mjs';

const cli = resolve(import.meta.dirname, '../src/cli.mjs');

test('the same relation given twice is an input error on the second one, even with a different name', async () => {
  const twice = await load('l2-logical');
  twice.relations.push(structuredClone(twice.relations[0]));
  refused((await draw(twice)).result, 'relations[3]');
  const named = await load('l2-twofk');
  named.relations.push({ ...structuredClone(named.relations[0]), label: '다른 이름' });
  refused((await draw(named)).result, 'relations[2]');
  // Same FK column to two different tables is not a duplicate, nor are two FK columns to the same key.
  assert.equal((await draw(await load('l2-twofk'))).result.code, 0);
});

test('between two concept tables (no columns) several relations are normal; only one identical in counts and name is a duplicate', async () => {
  assert.equal((await draw(await load('l2-concept-four'))).result.code, 0, 'four relations with different counts');
  const roles = await load('l2-concept');
  roles.relations.push({ ...structuredClone(roles.relations[0]), label: '찜한다' });
  roles.relations[0].label = '주문한다';
  // Accepted as input (drawing two named lines on one concept pair is the router's job: erd-r2, r2-concept-roles).
  assert.notEqual(json((await draw(roles)).result).error?.code, 'INVALID_INPUT', 'same pair and counts, different names is not a duplicate');
  const same = await load('l2-concept');
  same.relations.push(structuredClone(same.relations[0]));
  refused((await draw(same)).result, 'relations[2]');
});

test('an FK declared NOT NULL whose parent end may be absent (minimum 0) is a contradiction; leaving nullable out is not', async () => {
  const input = await load('l2-logical');
  input.tables[1].columns[1].nullable = false;                 // orders.user_id NOT NULL
  input.relations[0].to.count = '0..1';                        // yet an order may have no user
  refused((await draw(input)).result, 'relations[0].to.count');
  const required = await load('l2-logical');
  required.tables[1].columns[1].nullable = false;
  assert.equal((await draw(required)).result.code, 0, 'NOT NULL with exactly one parent is fine');
  const unknown = await load('l2-logical');
  unknown.relations[0].to.count = '0..1';
  assert.equal((await draw(unknown)).result.code, 0, 'nullable left out stays unknown');
});

test('--help erd explains the ERD input and its example draws as given', async () => {
  const stdout = help('erd').stdout;
  assert.ok(!/relations는 빈 목록/.test(stdout), 'the layer-1 text is gone');
  for (const word of ['relations', 'from', 'to', 'count', '0..1', '1..*', 'column', 'nullable', 'label', 'change'])
    assert.ok(stdout.includes(word), `the ERD text mentions ${word}`);
  const sample = example(stdout);
  assert.equal(sample.diagram, 'erd');
  assert.ok(sample.relations.length >= 1 && sample.relations.some(r => r.label) && JSON.stringify(sample).includes('"change"'), 'the example shows a relation, a name and a change mark');
  const { result } = await draw(sample);
  assert.equal(result.code, 0, `the help example draws: ${result.stdout}${result.stderr}`);
});

test('legend text is 15px throughout: end marks, NULL and change marks alike', async () => {
  const { svg } = await draw(await load('l4-change'));
  const d = await read(svg);
  assert.ok(d.legend.length >= 4);
  const sizes = await (async () => {
    const { default: puppeteer } = await import('puppeteer-core');
    const b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
    try { const p = await b.newPage(); await p.setContent(svg); return await p.evaluate(() => [...document.querySelectorAll('[data-legend] text')].filter(t => !t.closest('[data-change-badge]')).map(t => parseFloat(getComputedStyle(t).fontSize))); }
    finally { await b.close(); }
  })();
  assert.ok(sizes.length >= 4);
  assert.deepEqual([...new Set(sizes)], [15], `legend sizes ${[...new Set(sizes)]}`);
});
