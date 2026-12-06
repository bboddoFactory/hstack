import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, readdir, rm, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const fixture = name => join(root, 'tests/fixtures', `${name}.json`);

async function run(input, output, temp, extra = [], env = {}) {
  return await new Promise((done, reject) => {
    const child = spawn(process.execPath, [join(root, 'src/probe.mjs'),
      '--input', input, '--output', output, ...extra], {
      cwd: root, env: { ...process.env, ...env, TMPDIR: temp },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '', stderr = '';
    child.stdout.on('data', value => stdout += value);
    child.stderr.on('data', value => stderr += value);
    child.on('error', reject);
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('CLI exceeded 30 seconds')); }, 30_000);
    child.on('close', code => { clearTimeout(timer); done({ code, stdout, stderr }); });
  });
}

function report(result) {
  const output = result.code === 0 ? result.stdout : result.stderr;
  try { return JSON.parse(output.trim()); }
  catch { assert.fail(`Expected JSON report: ${JSON.stringify(result)}`); }
}

async function assertClean(temp) {
  const processes = execFileSync('ps', ['-axo', 'pid=,args='], { encoding: 'utf8' });
  assert.equal(processes.split('\n').filter(line => line.includes(temp)).length, 0,
    'A browser using this invocation temporary directory is still running');
  assert.deepEqual(await readdir(temp), [], 'Invocation temporary files remain');
}

async function sandbox(work) {
  const dir = await mkdtemp(join(tmpdir(), 'diagram-l0-test-'));
  const temp = join(dir, 'runtime');
  const { mkdir } = await import('node:fs/promises');
  await mkdir(temp);
  try { await work(dir, temp); }
  finally { await rm(dir, { recursive: true, force: true }); }
}

async function inspectSavedSvg(output, dir, name) {
  const { default: puppeteer } = await import('puppeteer-core');
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true,
    args: ['--force-device-scale-factor=2'],
    userDataDir: join(dir, `independent-audit-${name}`),
    defaultViewport: { width: 800, height: 900, deviceScaleFactor: 2 },
  });
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(output).href);
    await page.evaluate(() => document.fonts.ready);
    const result = await page.evaluate(() => {
      const problems = [];
      for (const box of document.querySelectorAll('foreignObject')) {
        const outer = box.getBoundingClientRect();
        for (const element of box.children) {
          if (element.localName === 'style') continue;
          const inner = element.getBoundingClientRect();
          if (inner.top < outer.top - 0.1 || inner.bottom > outer.bottom + 0.1 ||
              inner.left < outer.left - 0.1 || inner.right > outer.right + 0.1) {
            problems.push({ container: box.id, outer: outer.toJSON(), inner: inner.toJSON() });
          }
        }
      }
      return { root: document.documentElement.localName, dpr: devicePixelRatio, problems };
    });
    assert.equal(result.root, 'svg');
    assert.equal(result.dpr, 2);
    assert.deepEqual(result.problems, [], 'Saved SVG clips content on a Retina display');
  } finally { await browser.close(); }
}

test('short and long Korean content becomes independently checked SVG; longer card grows', async () => {
  await sandbox(async (dir, temp) => {
    const heights = [];
    for (const name of ['short', 'long']) {
      const output = join(dir, `${name}.svg`);
      const result = await run(fixture(name), output, temp);
      assert.equal(result.code, 0, result.stderr);
      const value = report(result);
      assert.equal(value.ok, true);
      assert.equal(value.checks.reopenedSvg, true);
      assert.equal(value.checks.contentPreserved, true);
      assert.equal(value.checks.noOverflow, true);
      assert.equal(value.checks.fontVerified, true);
      assert.equal(value.measurements.card.width, 280);
      assert.ok(value.measurements.card.height >= 240);
      assert.ok(value.measurements.relationLabel.width > 0);
      assert.ok(value.measurements.relationLabel.height > 0);
      heights.push(value.measurements.card.height);
      const svg = await readFile(output, 'utf8');
      assert.match(svg, /<svg[\s>]/);
      assert.match(svg, /xmlns="http:\/\/www.w3.org\/2000\/svg"/);
      const data = JSON.parse(await readFile(fixture(name), 'utf8'));
      for (const text of [data.card.kind, data.card.name, ...data.card.description,
        data.card.implementation, data.relationLabel]) {
        assert.ok(svg.includes(text), `Saved SVG lost content: ${text}`);
      }
      await assertClean(temp);
      await inspectSavedSvg(output, dir, name);
    }
    assert.ok(heights[1] > heights[0], 'Long card must grow instead of shrinking or clipping text');
  });
});

test('missing requested font fails honestly, preserves existing SVG and cleans browser', async () => {
  await sandbox(async (dir, temp) => {
    const output = join(dir, 'existing.svg');
    const previous = '<svg xmlns="http://www.w3.org/2000/svg"><text>previous success</text></svg>';
    await writeFile(output, previous);
    const result = await run(fixture('short'), output, temp, ['--font', 'HstackDefinitelyMissingFont987654']);
    assert.notEqual(result.code, 0);
    assert.equal(report(result).error.code, 'FONT_UNAVAILABLE');
    assert.equal(await readFile(output, 'utf8'), previous);
    await assertClean(temp);
  });
});

test('timeout fails without publishing a success artifact and cleans owned resources', async () => {
  await sandbox(async (dir, temp) => {
    const output = join(dir, 'existing.svg');
    const previous = 'previous success artifact';
    await writeFile(output, previous);
    const result = await run(fixture('long'), output, temp, ['--timeout-ms', '1']);
    assert.notEqual(result.code, 0);
    assert.equal(report(result).error.code, 'TIMEOUT');
    assert.equal(await readFile(output, 'utf8'), previous);
    await assertClean(temp);
  });
});

test('timeout after real Chrome starts cleans its entire process group', async () => {
  await sandbox(async (dir, temp) => {
    const wrapper = join(dir, 'delayed-chrome.mjs');
    const marker = join(dir, 'browser-started');
    await writeFile(wrapper, `#!${process.execPath}\n` +
      `import { spawn } from 'node:child_process';\n` +
      `import { writeFileSync } from 'node:fs';\n` +
      `const args = process.argv.slice(2).filter(x => !x.startsWith('--remote-debugging-port='));\n` +
      `const child = spawn(process.env.REAL_CHROME, args, {stdio:'inherit'});\n` +
      `child.once('spawn', () => writeFileSync(process.env.START_MARKER, String(child.pid)));\n` +
      `child.once('exit', code => process.exitCode = code || 0);\n`);
    await chmod(wrapper, 0o700);
    const result = await run(fixture('short'), join(dir, 'out.svg'), temp,
      ['--timeout-ms', '1500'], {
        CHROME_PATH: wrapper,
        REAL_CHROME: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        START_MARKER: marker,
      });
    assert.notEqual(result.code, 0);
    assert.equal(report(result).error.code, 'TIMEOUT');
    const browserPid = Number(await readFile(marker, 'utf8'));
    assert.ok(browserPid > 0, 'The timeout must occur after real Chrome was spawned');
    assert.throws(() => process.kill(browserPid, 0), /ESRCH/, 'Timed-out Chrome process remains');
    await assertClean(temp);
  });
});

test('unavailable Chrome returns its failure without waiting for the generation deadline', async () => {
  await sandbox(async (dir, temp) => {
    const result = await run(fixture('short'), join(dir, 'out.svg'), temp,
      ['--timeout-ms', '2000'], { CHROME_PATH: join(dir, 'missing-browser') });
    assert.notEqual(result.code, 0);
    assert.notEqual(report(result).error.code, 'TIMEOUT', 'Missing executable is a launch failure');
    await assertClean(temp);
  });
});
