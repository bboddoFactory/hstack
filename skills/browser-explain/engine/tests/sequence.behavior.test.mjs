import { help, example } from './helpers/help.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import puppeteer from 'puppeteer-core';
import { clean, json, run, sandbox } from './helpers/component.mjs';

const root = resolve(import.meta.dirname, '..');
const fixture = join(import.meta.dirname, 'fixtures/sequence-macmic.json');
const exec = promisify(execFile);

async function inspect(svgFile, directory) {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true, userDataDir: join(directory, 'sequence-audit'),
  });
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(svgFile).href);
    return await page.evaluate(async () => {
      await document.fonts.ready;
      const svg = document.documentElement;
      const view = svg.viewBox.baseVal;
      const box = el => {
        const { x, y, width, height } = el.getBBox();
        return { x, y, width, height };
      };
      const participants = [...svg.querySelectorAll('[data-participant-id]')].map(el => ({
        id: el.getAttribute('data-participant-id'), text: el.textContent.trim(), box: box(el),
      }));
      const messages = [...svg.querySelectorAll('path[data-message-path]')].map(el => ({
        path: el.getAttribute('data-message-path'),
        from: el.getAttribute('data-from'), to: el.getAttribute('data-to'), box: box(el),
        dash: getComputedStyle(el).strokeDasharray,
        arrow: /#[^)'"]+/.test(el.getAttribute('marker-end') || ''),
      }));
      const labels = [...svg.querySelectorAll('[data-message-label]')].map(el => ({
        path: el.getAttribute('data-message-label'),
        text: el.textContent.replace(/\s+/g, ''), box: box(el),
      }));
      const branches = [...svg.querySelectorAll('[data-branch-condition]')].map(el => ({
        condition: el.getAttribute('data-branch-condition'), box: box(el),
      }));
      const frames = [...svg.querySelectorAll('rect[data-fragment-path]')].map(el => ({
        path: el.getAttribute('data-fragment-path'), box: box(el),
      }));
      return { title: svg.querySelector('title')?.textContent, participants, messages, labels, branches, frames, width: view.width, height: view.height };
    });
  } finally { await browser.close(); }
}

test('sequence renders the MacMic calls, both alternatives and one shared cleanup in input order', async () => {
  await sandbox(async (directory, temp) => {
    const output = join(directory, 'macmic.svg');
    const result = await run(fixture, output, temp);
    assert.equal(result.code, 0, result.stderr);
    assert.equal(json(result).ok, true);
    const drawing = await inspect(output, directory);
    const input = JSON.parse(await readFile(fixture, 'utf8'));
    assert.equal(drawing.title, input.title);
    // Each head shows its kind word (C4 rule) and then the name.
    assert.deepEqual(drawing.participants.map(({ id }) => id), input.participants.map(({ id }) => id));
    for (const [i, p] of drawing.participants.entries()) assert.ok(p.text.endsWith(input.participants[i].name), p.text);
    assert.ok(drawing.participants.every((p, i) => !i || p.box.x > drawing.participants[i - 1].box.x));
    const expected = input.messages.flatMap((message, i) => message.kind === 'alt'
      ? message.branches.flatMap((branch, j) => branch.messages.map((item, k) => [`messages[${i}].branches[${j}].messages[${k}]`, item]))
      : [[`messages[${i}]`, message]]);
    assert.equal(drawing.messages.length, expected.length);
    assert.equal(drawing.labels.length, expected.length);
    for (const [i, [path, expectedMessage]] of expected.entries()) {
      const message = drawing.messages[i];
      assert.deepEqual([message.path, message.from, message.to], [path, expectedMessage.from, expectedMessage.to]);
      assert.equal(drawing.labels.find(label => label.path === path)?.text, expectedMessage.label.replace(/\s+/g, ''));
      assert.equal(message.dash !== 'none', expectedMessage.kind === 'return');
      assert.ok(message.arrow);
      if (i) assert.ok(message.box.y > drawing.messages[i - 1].box.y);
      if (message.from === message.to) assert.ok(message.box.width > 0 && message.box.height > 0);
    }
    assert.deepEqual(drawing.branches.map(b => b.condition), ['전사 성공', '전사 오류']);
    assert.equal(drawing.frames.length, 1);
    const frame = drawing.frames[0].box;
    for (const message of drawing.messages.filter(m => m.path.includes('.branches'))) {
      assert.ok(message.box.y > frame.y && message.box.y + message.box.height < frame.y + frame.height);
    }
    assert.ok(drawing.messages.at(-2).box.y > frame.y + frame.height, 'Cleanup is outside the alt frame');
    for (const { box } of [...drawing.participants, ...drawing.labels, ...drawing.frames]) {
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= drawing.width && box.y + box.height <= drawing.height);
    }
    await clean(temp);
  });
});

test('sequence handles renamed participants, long Korean messages and deterministic output', async () => {
  await sandbox(async (directory, temp) => {
    const input = {
      diagram: 'sequence', title: '글자 배치 검증',
      participants: [{ id: 'user', name: '사용자 입력을 받는 곳' }, { id: 'worker', name: '결과를 만드는 실행 담당자' }],
      messages: [{ from: 'user', to: 'worker', label: '긴 한글 메시지와 각 참여자 사이의 화살표가 화면 밖으로 잘리지 않아야 합니다. '.repeat(5).trim() }],
    };
    const source = join(directory, 'input.json'), output = join(directory, 'out.svg');
    await writeFile(source, JSON.stringify(input));
    const first = await run(source, output, temp);
    assert.equal(first.code, 0, first.stderr);
    const bytes = await readFile(output);
    const drawing = await inspect(output, directory);
    const [label] = drawing.labels;
    assert.equal(label.text, input.messages[0].label.replace(/\s+/g, ''));
    assert.ok(label.box.x >= 0 && label.box.x + label.box.width <= drawing.width && label.box.y >= 0);
    assert.equal((await run(source, output, temp)).code, 0);
    assert.deepEqual(await readFile(output), bytes);
    await clean(temp);
  });
});

test('sequence reports a missing branch participant and preserves previous output on failure', async () => {
  await sandbox(async (directory, temp) => {
    const input = JSON.parse(await readFile(fixture, 'utf8'));
    input.messages[4].branches[1].messages[1].to = 'missing';
    const source = join(directory, 'input.json'), output = join(directory, 'out.svg');
    await writeFile(source, JSON.stringify(input));
    await writeFile(output, 'previous success');
    const failure = await run(source, output, temp);
    assert.notEqual(failure.code, 0);
    assert.equal(json(failure).error.code, 'INVALID_INPUT');
    assert.equal(json(failure).error.target, 'messages[4].branches[1].messages[1].to');
    assert.equal(await readFile(output, 'utf8'), 'previous success');
    const noChrome = await run(fixture, output, temp, [], { CHROME_PATH: join(directory, 'missing-chrome') });
    assert.notEqual(noChrome.code, 0);
    assert.equal(json(noChrome).error.code, 'BROWSER_FAILED');
    assert.equal(await readFile(output, 'utf8'), 'previous success');
    await clean(temp);
  });
});

test('--help documents sequence input without requiring Chrome or an input file', async () => {
  const general = help();
  assert.equal(general.stderr, '');
  for (const term of ['--input', '--output', 'component', 'data-flow', 'sequence'])
    assert.ok(general.stdout.includes(term), `Missing help for ${term}`);
  const sequence = help('sequence');
  assert.equal(sequence.stderr, '');
  for (const term of ['participants', 'messages', 'alt', 'branches'])
    assert.ok(sequence.stdout.includes(term), `Missing help for ${term}`);
});
