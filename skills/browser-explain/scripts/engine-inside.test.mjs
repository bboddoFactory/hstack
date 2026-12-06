// The diagram engine ships inside hstack: a copy of hstack with nothing installed draws and serves the viewer.
// Run: node --test skills/browser-explain/scripts/engine-inside.test.mjs
// The copy is what git would hand a new PC (tracked and new files, no node_modules), run with an empty HOME,
// so neither ~/workspace/hstack-diagram nor an installed package can be what makes it work.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, copyFileSync, readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import http from 'node:http';

const here = import.meta.dirname;
const hstack = resolve(here, '../../..');
const { findChrome } = createRequire(import.meta.url)('./cdp.cjs');

const tmp = mkdtempSync(join(tmpdir(), 'engine-inside-'));
test.after(() => rmSync(tmp, { recursive: true, force: true }));
const copy = join(tmp, 'hstack');
// data/ is not part of what a new PC receives (the public copy has none).
const files = execFileSync('git', ['-C', hstack, 'ls-files', '-co', '--exclude-standard', '--', '.', ':!data'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  .split('\n').filter(f => f && !f.split('/').includes('node_modules'));
for (const f of files) {
  const from = join(hstack, f);
  if (!existsSync(from) || !statSync(from).isFile()) continue;
  mkdirSync(dirname(join(copy, f)), { recursive: true });
  copyFileSync(from, join(copy, f));
}
const home = join(tmp, 'home');
const records = join(tmp, 'records');
mkdirSync(home, { recursive: true });
const env = {
  PATH: process.env.PATH, HOME: home, HSTACK_RECORDS: records,
  HSTACK_DIAGRAM: join(tmp, 'no-such-engine'),
  CHROME_PATH: process.env.CHROME_PATH || findChrome() || '',
};
const skill = join(copy, 'skills/browser-explain');

const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? [join(dir, e.name), ...walk(join(dir, e.name))] : [join(dir, e.name)]);

test('the copy holds the engine and no installed packages', () => {
  assert.ok(existsSync(join(skill, 'engine/src/cli.mjs')), 'engine/src/cli.mjs is inside browser-explain');
  assert.ok(existsSync(join(skill, 'engine/viewer/diagram-viewer.js')), 'the viewer is inside browser-explain');
  assert.deepEqual(walk(copy).filter(p => p.endsWith('/node_modules')), [], 'no node_modules anywhere in the copy');
});

test('nothing browser-explain runs loads puppeteer', () => {
  const runtime = walk(skill).filter(p => /\.(mjs|cjs|js)$/.test(p) && !p.includes('/engine/tests/') && !/\.test\.(mjs|cjs)$/.test(p));
  const loads = /\bfrom\s*['"]puppeteer|require\(\s*['"]puppeteer|import\(\s*['"]puppeteer/;
  assert.deepEqual(runtime.filter(p => loads.test(readFileSync(p, 'utf8'))).map(p => p.slice(copy.length + 1)), []);
});

test('a sequence diagram is drawn through explain with an empty HOME and HSTACK_DIAGRAM pointing nowhere', () => {
  const dir = join(records, 'p', 'tasks', 'w', 'pages', 'm');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(records, 'p', 'tasks', 'w', 'task.md'), '---\nstate: doing\n---\n\n# Test work\n');
  const input = join(dir, 'sequence.json');
  copyFileSync(join(here, 'fixtures', '시퀀스.json'), input);
  const r = spawnSync(process.execPath, [join(skill, 'scripts/explain.mjs'), 'draw', input], { encoding: 'utf8', env, timeout: 180000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  const svg = readFileSync(join(dir, 'sequence.svg'), 'utf8');
  assert.match(svg, /^<svg[\s>]/);
  assert.match(svg, /<title>/);
});

test('the hub of the copy serves the diagram viewer from inside hstack', async () => {
  const hub = spawn(process.execPath, [join(skill, 'scripts/hub.mjs')], {
    env: { ...env, PORT: '0', HSTACK_HUB_STATE: join(tmp, 'hub-state.json') }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  try {
    const port = await new Promise((ok, fail) => {
      let out = '';
      const timer = setTimeout(() => fail(new Error(`hub did not start: ${out}`)), 20000);
      const take = d => { out += d; const m = out.match(/127\.0\.0\.1:(\d+)\//); if (m) { clearTimeout(timer); ok(Number(m[1])); } };
      hub.stdout.on('data', take); hub.stderr.on('data', take);
      hub.once('exit', code => { clearTimeout(timer); fail(new Error(`hub exited ${code}: ${out}`)); });
    });
    const body = await new Promise((ok, fail) => http.get({ host: '127.0.0.1', port, path: '/viewer/diagram-viewer.js' }, res => {
      let b = ''; res.setEncoding('utf8'); res.on('data', d => b += d); res.on('end', () => ok({ status: res.statusCode, b }));
    }).on('error', fail));
    assert.equal(body.status, 200);
    assert.equal(body.b, readFileSync(join(skill, 'engine/viewer/diagram-viewer.js'), 'utf8'));
  } finally {
    hub.kill();
  }
});
