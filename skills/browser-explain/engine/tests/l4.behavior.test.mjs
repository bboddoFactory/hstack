import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';
import { clean, json, run, sandbox } from './helpers/component.mjs';
import { engine, mixed, settings, ui } from './fixtures/l4-cases.mjs';

async function inspect(file, directory) {
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: ['--force-device-scale-factor=2'],
    userDataDir: join(directory, 'dfd-audit'),
  });
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(file).href);
    return await page.evaluate(async () => {
      await document.fonts.ready;
      const svg = document.querySelector('svg');
      if (!svg) throw Error('No standalone SVG');
      const bounds = svg.viewBox.baseVal;
      const box = element => {
        const { x, y, width, height } = element.getBBox();
        return { x, y, width, height };
      };
      const nodes = [...svg.querySelectorAll('[data-node-id]')].map(element => ({
        id: element.getAttribute('data-node-id'),
        text: element.textContent,
        box: box(element),
        cylinder: Boolean(element.querySelector('ellipse') && element.querySelector('path')),
      }));
      const edges = [...svg.querySelectorAll('path[data-edge-index]')].map(element => {
        const endMarker = element.getAttribute('marker-end');
        const markerId = endMarker?.match(/#([^)'"\s]+)/)?.[1];
        const marker = markerId && document.getElementById(markerId);
        const endpoints = [0, element.getTotalLength()].map(distance => {
          const point = element.getPointAtLength(distance);
          const transformed = point.matrixTransform(element.getCTM());
          const local = transformed.matrixTransform(svg.getCTM().inverse());
          return { x: local.x, y: local.y };
        });
        return {
          index: Number(element.getAttribute('data-edge-index')),
          from: element.getAttribute('data-from'),
          to: element.getAttribute('data-to'),
          endpoints,
          box: box(element),
          arrow: marker?.localName === 'marker' && !!marker.querySelector('path, polygon, polyline'),
          startMarker: element.getAttribute('marker-start'),
        };
      });
      const labels = [...svg.querySelectorAll('[data-edge-label-index]')].map(element => ({
        index: Number(element.getAttribute('data-edge-label-index')),
        text: element.textContent.trim(),
        box: box(element),
      }));
      return {
        title: svg.querySelector('title')?.textContent,
        text: svg.textContent,
        width: bounds.width,
        height: bounds.height,
        nodes, edges, labels,
      };
    });
  } finally {
    await browser.close();
  }
}

function assertDataFlow(result, input) {
  assert.equal(result.title, input.title);
  if (input.focus) assert.ok(result.text.includes(input.focus));
  assert.equal(result.nodes.length, input.nodes.length);
  assert.equal(result.edges.length, input.edges.length);
  assert.equal(result.labels.length, input.edges.length);
  const nodes = new Map(result.nodes.map(node => [node.id, node]));
  for (const node of input.nodes) {
    const rendered = nodes.get(node.id);
    assert.ok(rendered?.text.includes(node.name), `Missing node text for ${node.id}`);
    if (node.number) assert.ok(rendered.text.includes(node.number));
    if (node.role === 'store') assert.ok(rendered.cylinder, 'Storage is displayed as a cylinder');
  }
  for (const [index, relation] of input.edges.entries()) {
    const line = result.edges.find(edge => edge.index === index);
    const label = result.labels.find(item => item.index === index);
    assert.equal(line?.from, relation.from);
    assert.equal(line?.to, relation.to);
    assert.equal(label?.text.replace(/\s+/g, ''), relation.label.replace(/\s+/g, ''));
    assert.ok(line.arrow);
    assert.ok(!line.startMarker || line.startMarker === 'none', 'One directed relation has one arrowhead');
    assert.notDeepEqual(line.endpoints[0], line.endpoints[1]);
    for (const [id, point] of [[relation.from, line.endpoints[0]], [relation.to, line.endpoints[1]]]) {
      const { x, y, width, height } = nodes.get(id).box;
      assert.ok(point.x >= x - 2 && point.x <= x + width + 2 &&
        point.y >= y - 2 && point.y <= y + height + 2, `Edge ${index} misses ${id}`);
    }
  }
  for (const { box } of [...result.nodes, ...result.edges, ...result.labels]) {
    assert.ok(box.x >= -1 && box.y >= -1 &&
      box.x + box.width <= result.width + 1 && box.y + box.height <= result.height + 1,
    'Visible diagram content stays inside the SVG');
  }
}

async function generate(input, directory, temp) {
  const source = join(directory, 'input.json');
  const output = join(directory, 'result.svg');
  await writeFile(source, JSON.stringify(input));
  const result = await run(source, output, temp);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(json(result).ok, true);
  await clean(temp);
  const drawing = await inspect(output, directory);
  assertDataFlow(drawing, input);
  return { source, output, drawing };
}

for (const [name, input] of [['MacMic UI', ui], ['settings storage', settings],
  ['engine branch and join', engine], ['process cycle mixed with storage', mixed]]) {
  test(`data-flow renders ${name} with all original directed data`, async () => {
    await sandbox(async (directory, temp) => {
      const { drawing } = await generate(input, directory, temp);
      const bottom = Math.max(...drawing.nodes.map(({ box }) => box.y + box.height));
      const top = Math.min(...drawing.nodes.map(({ box }) => box.y));
      if (input === engine) {
        const forward = drawing.edges.find(edge => edge.from === 'cli' && edge.to === 'draw');
        const returning = drawing.edges.find(edge => edge.from === 'draw' && edge.to === 'cli');
        assert.ok(forward.box.y < top, 'A forward bypass is routed above the nodes');
        assert.ok(returning.box.y + returning.box.height > bottom, 'The return is routed below the nodes');
      }
      if (input === mixed) {
        const returning = drawing.edges.find(edge => edge.from === 'organize' && edge.to === 'collect');
        assert.ok(returning.box.y + returning.box.height > bottom, 'The cycle returns below the nodes');
      }
    });
  });
}

test('data-flow fits renamed nodes and long labels with reproducible SVG', async () => {
  await sandbox(async (directory, temp) => {
    const input = structuredClone(settings);
    const names = new Map(input.nodes.map((node, index) => [node.id, `item-${index}`]));
    for (const node of input.nodes) {
      node.id = names.get(node.id);
      node.name = `${node.name}의 이름과 설명을 길게 바꾼 확인 사례`;
    }
    for (const edge of input.edges) {
      edge.from = names.get(edge.from);
      edge.to = names.get(edge.to);
      edge.label = `${edge.label} · 글자가 잘리지 않도록 실제 크기를 계산하는 자료 이름`;
    }
    const { source, output } = await generate(input, directory, temp);
    const first = await readFile(output);
    const again = await run(source, output, temp);
    assert.equal(again.code, 0, again.stderr);
    assert.deepEqual(await readFile(output), first);
    await clean(temp);
  });
});

test('data-flow invalid references and Chrome failure preserve existing output', async () => {
  await sandbox(async (directory, temp) => {
    const source = join(directory, 'input.json');
    const output = join(directory, 'existing.svg');
    const invalid = structuredClone(settings);
    invalid.edges[0].to = 'missing';
    await writeFile(output, 'previous success');
    await writeFile(source, JSON.stringify(invalid));
    const badReference = await run(source, output, temp);
    assert.notEqual(badReference.code, 0);
    assert.equal(json(badReference).error.code, 'INVALID_INPUT');
    assert.equal(json(badReference).error.target, 'edges[0].to');
    assert.equal(await readFile(output, 'utf8'), 'previous success');
    await clean(temp);
    await writeFile(source, JSON.stringify(settings));
    const noChrome = await run(source, output, temp, [], { CHROME_PATH: join(directory, 'missing-chrome') });
    assert.notEqual(noChrome.code, 0);
    assert.equal(json(noChrome).error.code, 'BROWSER_FAILED');
    assert.equal(json(noChrome).error.target, 'CHROME_PATH');
    assert.equal(await readFile(output, 'utf8'), 'previous success');
    await clean(temp);
  });
});
