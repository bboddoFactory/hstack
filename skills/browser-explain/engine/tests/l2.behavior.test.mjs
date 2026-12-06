import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { sandbox, run, json, clean, inspect, assertDiagram } from './helpers/component.mjs';
import { baseline, countCase, longCards, longRelations, longBoundary, longAll, mixed } from './fixtures/l2-cases.mjs';

function segments(result) {
  return result.edges.flatMap(e => {
    const values = e.d.match(/[A-Za-z]|[-+]?(?:\d*\.)?\d+(?:[eE][-+]?\d+)?/g);
    const points = [];
    let i = 0, x = 0, y = 0;
    while (i < values.length) {
      const c = values[i++];
      if (c === 'M' || c === 'L') { x = Number(values[i++]); y = Number(values[i++]); }
      else if (c === 'm' || c === 'l') { x += Number(values[i++]); y += Number(values[i++]); }
      else if (c === 'H') x = Number(values[i++]);
      else if (c === 'h') x += Number(values[i++]);
      else if (c === 'V') y = Number(values[i++]);
      else if (c === 'v') y += Number(values[i++]);
      else assert.fail(`Non-orthogonal path ${e.d}`);
      points.push({ x, y });
    }
    return points.slice(1).flatMap((b, i) => {
      const a = points[i];
      return a.x === b.x && a.y === b.y ? [] : [{ a, b, edge: e.index }];
    });
  });
}

function assertClearConnections(result) {
  const all = segments(result);
  const between = (v, a, b) => v >= Math.min(a, b) - .1 && v <= Math.max(a, b) + .1;
  for (let i = 0; i < all.length; i++) for (const t of all.slice(i + 1)) {
    const s = all[i];
    if (s.edge === t.edge) continue;
    const sh = s.a.y === s.b.y, th = t.a.y === t.b.y;
    let collision = false;
    if (sh !== th) {
      const h = sh ? s : t, v = sh ? t : s;
      collision = between(v.a.x, h.a.x, h.b.x) && between(h.a.y, v.a.y, v.b.y);
    } else if (sh && s.a.y === t.a.y) {
      collision = Math.min(Math.max(s.a.x, s.b.x), Math.max(t.a.x, t.b.x)) > Math.max(Math.min(s.a.x, s.b.x), Math.min(t.a.x, t.b.x)) + .1;
    } else if (!sh && s.a.x === t.a.x) {
      collision = Math.min(Math.max(s.a.y, s.b.y), Math.max(t.a.y, t.b.y)) > Math.max(Math.min(s.a.y, s.b.y), Math.min(t.a.y, t.b.y)) + .1;
    }
    assert.ok(!collision, `Unnecessary wire crossing between relationships ${s.edge} and ${t.edge}`);
  }
}

async function generate(input, dir, temp, suffix) {
  const source = join(dir, `${suffix}.json`), output = join(dir, `${suffix}.svg`);
  await writeFile(source, JSON.stringify(input));
  const result = await run(source, output, temp);
  assert.equal(result.code, 0, `${input.title}: ${result.stderr}`);
  assert.equal(json(result).ok, true);
  await clean(temp);
  const drawing = await inspect(output, dir);
  assertDiagram(drawing, input);
  assertClearConnections(drawing);
  return { drawing, output };
}

test('executor counts 1 through 8 retain all relationships with clear independent routes', async () => {
  await sandbox(async (dir, temp) => {
    for (let count = 1; count <= 8; count++) await generate(countCase(count), dir, temp, `count-${count}`);
    await generate(countCase(1, false), dir, temp, 'no-external');
  });
});

test('long node names, descriptions and unbroken implementation names grow cards without shrinking type', async () => {
  await sandbox(async (dir, temp) => {
    const base = await generate(baseline, dir, temp, 'baseline');
    const result = await generate(longCards(), dir, temp, 'long-cards');
    for (const n of result.drawing.nodes) {
      assert.ok(n.box.height > base.drawing.nodes.find(x => x.id === n.id).box.height);
      assert.deepEqual(n.fontSizes, ['14px', '21px', '17px', '14px']);
    }
  });
});

test('multiline relationship labels remain complete and do not obscure cards or wires', async () => {
  await sandbox(async (dir, temp) => {
    const result = await generate(longRelations(), dir, temp, 'long-relations');
    assert.ok(result.drawing.labels.every(e => e.box.height > 22));
  });
});

test('long boundary name stays inside its boundary without capturing external nodes', async () => {
  await sandbox(async (dir, temp) => {
    const result = await generate(longBoundary(), dir, temp, 'long-boundary');
    const label = result.drawing.boundaryLabel;
    assert.equal(label.text, longBoundary().boundary.name);
    const b = result.drawing.boundary;
    assert.ok(label.box.x >= b.x && label.box.y >= b.y &&
      label.box.x + label.box.width <= b.x + b.width && label.box.y + label.box.height <= b.y + b.height);
    for (const n of result.drawing.nodes) {
      const overlap = Math.min(n.box.x+n.box.width,label.box.x+label.box.width)>Math.max(n.box.x,label.box.x) &&
        Math.min(n.box.y+n.box.height,label.box.y+label.box.height)>Math.max(n.box.y,label.box.y);
      assert.ok(!overlap, 'Boundary title obscures a card');
    }
  });
});

test('long content together and varied-height five-executor graph produce repeatable checked SVG', async () => {
  await sandbox(async (dir, temp) => {
    for (const [i, input] of [longAll, mixed].entries()) {
      const result = await generate(input, dir, temp, `combined-${i}`);
      const bytes = await readFile(result.output);
      const rerun = await run(join(dir, `combined-${i}.json`), result.output, temp);
      assert.equal(rerun.code, 0, rerun.stderr);
      assert.deepEqual(await readFile(result.output), bytes);
      await clean(temp);
    }
  });
});
