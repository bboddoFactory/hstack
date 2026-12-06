// How engine pictures look and open inside explanation pages (DESIGN.md "그림 위 표시" and "설명 화면의 그림 뷰어",
// user's choices on 2026-11-18):
// - Dark mode: the picture follows the page's color scheme (choice D2): dark paper, light text, every text readable.
// - Frame view opens at "fit" when the picture is larger than the frame, at 100% when it fits.
// - Page flow cannot be pinched or zoomed out below "fit width" (the frame used to shrink to a line on phones).
// - The viewer's picture name is readable in dark mode.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve, extname } from 'node:path';
import puppeteer from 'puppeteer-core';
import { sandbox, run } from './helpers/component.mjs';
import { settings as dataFlow } from './fixtures/l4-cases.mjs';

const root = resolve(import.meta.dirname, '..');
const fixtures = resolve(import.meta.dirname, 'fixtures');
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const json = async p => JSON.parse(await readFile(join(fixtures, p), 'utf8'));
const R = '처리 방식을 아직 고르지 않았다';

const CASES = {
  sequence: async () => { const d = await json('explain/sequence.json'); Object.assign(d.participants[1], { description: '알림을 보낸다', undecided: R, change: 'new' }); return d; },
  container: async () => { const d = await json('explain/container.json'); const a = d.nodes.find(n => n.role === 'app'); Object.assign(a, { undecided: R, core: true }); return d; },
  erd: async () => { const d = await json('explain/erd.json'); Object.assign(d.tables[0], { description: '수집이 쓴다', undecided: R, change: 'new' }); return d; },
  flowchart: async () => { const d = await json('explain/flowchart.json'); const t = d.steps.find(s => s.kind === 'task'); Object.assign(t, { undecided: R, change: 'new' }); return d; },
  'data-flow': async () => { const d = JSON.parse(JSON.stringify(dataFlow)); Object.assign(d.nodes[1], { undecided: R, change: 'new' }); return d; },
  component: async () => JSON.parse((await readFile(join(fixtures, 'macmic.json'), 'utf8')).replaceAll('·', ',')),
  'state-machine': async () => { const d = await json('explain/state-machine.json'); Object.assign(d.states[4], { undecided: R, change: 'removed' }); d.transitions[1].change = 'new'; return d; },
};

let browser, server, base;
const pages = new Map();
before(async () => {
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
  server = http.createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    try {
      if (pages.has(path)) { res.setHeader('Content-Type', 'text/html; charset=utf-8'); return res.end(pages.get(path)); }
      if (!path.startsWith('/viewer/')) throw Error();
      res.setHeader('Content-Type', { '.js': 'text/javascript', '.css': 'text/css' }[extname(path)] || 'text/plain');
      res.end(await readFile(join(root, path)));
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { await browser?.close(); await new Promise(r => server ? server.close(r) : r()); });

async function draw(input) {
  let svg;
  await sandbox(async (dir, temp) => {
    const i = join(dir, 'in.json'), o = join(dir, 'out.svg');
    await writeFile(i, JSON.stringify(input));
    const r = await run(i, o, temp);
    assert.equal(r.code, 0, r.stdout + r.stderr);
    svg = await readFile(o, 'utf8');
  });
  return svg;
}
// A page holding one picture in the shared viewer, like an explanation page does.
function viewerPage(name, svg, { pageBg = 'Canvas', label = '그림 이름' } = {}) {
  const vb = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  pages.set(`/${name}.html`, `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><link rel="stylesheet" href="/viewer/diagram-viewer.css">
<style>body{margin:0;padding:20px;background:${pageBg};color:CanvasText}</style></head><body>
<div class="diagram-viewer" data-width="${vb[1]}" data-height="${vb[2]}"><div class="diagram-viewport" tabindex="0" role="region" aria-label="${label}"><div class="diagram-content">${svg}</div></div></div>
<div style="height:1500px"></div><script type="module" src="/viewer/diagram-viewer.js"></script></body></html>`);
  return `${base}/${name}.html`;
}
async function open(url, { width = 1440, height = 900, scheme = 'light', mobile = false } = {}) {
  const page = await browser.newPage();
  await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
  await page.setViewport({ width, height, isMobile: mobile, hasTouch: mobile });
  await page.goto(url, { waitUntil: 'networkidle0' });
  await new Promise(r => setTimeout(r, 300));
  return page;
}

// Contrast of every visible text against what is drawn under its middle, inside the picture.
const CONTRAST = () => {
  const rgb = s => { const m = (s || '').match(/[\d.]+/g); return m ? m.slice(0, 3).map(Number) : null; };
  const hex = s => s && s.startsWith('#') ? (s.length === 4 ? [...s.slice(1)].map(c => parseInt(c + c, 16)) : [0, 2, 4].map(i => parseInt(s.slice(1 + i, 3 + i), 16))) : rgb(s);
  const lum = ([r, g, b]) => { const f = c => (c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const svg = document.querySelector('.diagram-content svg');
  const paintOf = e => {
    if (e instanceof SVGElement && !e.matches('rect, circle, ellipse, path, polygon')) return null;   // only shapes paint a background
    if (e instanceof SVGElement) { const f = getComputedStyle(e).fill; return f && f !== 'none' && !f.startsWith('url') && getComputedStyle(e).fillOpacity !== '0' ? hex(f) : null; }
    const b = getComputedStyle(e).backgroundColor; const c = rgb(b); return c && !/, 0\)$/.test(b) ? c : null;
  };
  const under = (t, x, y) => {
    for (const e of document.elementsFromPoint(x, y)) {
      if (e === t || t.contains(e) || e.closest('text') || !svg.contains(e) && !e.closest('foreignObject')) continue;
      const p = paintOf(e); if (p) return p;
    }
    return null;
  };
  const texts = [...svg.querySelectorAll('text, foreignObject h3, foreignObject p, foreignObject .label, foreignObject .pill, foreignObject .why')].filter(t => !t.closest('defs'));
  const bad = [];
  let background = null;
  for (const t of texts) {
    const b = t.getBoundingClientRect();
    if (!b.width || b.bottom < 0 || b.top > innerHeight || b.right < 0 || b.left > innerWidth) continue;
    const fg = t instanceof SVGElement ? hex(getComputedStyle(t).fill) : rgb(getComputedStyle(t).color);
    const bg = under(t, b.x + b.width / 2, b.y + b.height / 2);
    if (!fg || !bg) continue;
    background ??= bg;
    const r = ratio(fg, bg);
    if (r < 4.5) bad.push(`${t.textContent.trim().slice(0, 20)} ${r.toFixed(2)}`);
  }
  const big = [...svg.querySelectorAll('rect')].filter(r => !r.closest('defs')).sort((a, b) => b.getBBox().width * b.getBBox().height - a.getBBox().width * a.getBBox().height)[0];
  const paper = big ? paintOf(big) : null;
  return { bad, checked: texts.length, paperLum: paper ? lum(paper) : null };
};

for (const [kind, make] of Object.entries(CASES)) {
  for (const scheme of ['light', 'dark']) {
    test(`${kind}, ${scheme}: every text in the picture reads at 4.5:1, paper follows the scheme`, async () => {
      const url = viewerPage(`c-${kind}-${scheme}`, await draw(await make()));
      const page = await open(url, { scheme });
      // open at 100% so texts are at reading size; fit may shrink them below the page
      await page.click('[data-viewer-action="original"]');
      await new Promise(r => setTimeout(r, 200));
      const r = await page.evaluate(CONTRAST);
      await page.close();
      assert.ok(r.checked > 0, 'no text found');
      assert.deepEqual(r.bad, [], `texts under 4.5:1 in ${scheme} mode`);
      if (scheme === 'dark') assert.ok(r.paperLum !== null && r.paperLum < 0.05, `picture paper is not dark (luminance ${r.paperLum})`);
      else assert.ok(r.paperLum !== null && r.paperLum > 0.8, `picture paper is not light (luminance ${r.paperLum})`);
    });
  }
}

const box = (w, h, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"${extra}><title>시험 그림</title><rect width="${w}" height="${h}" fill="#fff"/><rect x="10" y="10" width="${w - 20}" height="${h - 20}" fill="none" stroke="#718095"/></svg>`;
const scaleOf = page => page.$eval('[data-viewer-action="original"]', b => parseFloat(b.textContent));

test('frame view: a picture larger than the frame opens at fit', async () => {
  const page = await open(viewerPage('big', box(2400, 1600)));
  const s = await scaleOf(page);
  const inside = await page.evaluate(() => {
    const v = document.querySelector('.diagram-viewport').getBoundingClientRect(), c = document.querySelector('.diagram-content svg').getBoundingClientRect();
    return c.left >= v.left - 1 && c.top >= v.top - 1 && c.right <= v.right + 1 && c.bottom <= v.bottom + 1;
  });
  await page.close();
  assert.ok(s < 100, `opened at ${s}%`);
  assert.ok(inside, 'the whole picture is not inside the frame');
});

test('frame view: a picture that fits opens at 100%', async () => {
  const page = await open(viewerPage('small', box(500, 300)));
  const s = await scaleOf(page);
  await page.close();
  assert.equal(s, 100);
});

test('page flow on a phone: zooming out stops at fit width, the frame never collapses', async () => {
  const page = await open(viewerPage('flow', box(1200, 1800, ' data-page-flow=""')), { width: 390, height: 844, mobile: true });
  await page.click('[data-viewer-toggle]');
  for (let i = 0; i < 40; i++) await page.click('[data-viewer-action="out"]');
  await new Promise(r => setTimeout(r, 200));
  const r = await page.evaluate(() => {
    const v = document.querySelector('.diagram-viewport').getBoundingClientRect();
    return { w: v.width, h: v.height };
  });
  await page.close();
  const fitHeight = 1800 * (r.w / 1200);
  assert.ok(r.h >= fitHeight - 2, `frame height ${r.h.toFixed(1)} is below fit-width height ${fitHeight.toFixed(1)}`);
});

test('dark mode: the viewer picture name reads at 4.5:1', async () => {
  const page = await open(viewerPage('name', box(800, 1400, ' data-page-flow=""'), { pageBg: '#0b0c0c', label: '주문 흐름' }), { scheme: 'dark' });
  await page.evaluate(() => window.scrollTo(0, 300));
  await new Promise(r => setTimeout(r, 300));
  const r = await page.evaluate(() => {
    const n = document.querySelector('[data-viewer-name]');
    if (!n || !n.getBoundingClientRect().width) return null;
    const rgb = s => s.match(/[\d.]+/g).slice(0, 4).map(Number);
    const lum = ([r, g, b]) => { const f = c => (c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    let bg = null;
    for (let e = n; e && !bg; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length < 4 || c[3] > 0.5) bg = c; }
    bg ??= [11, 12, 12];
    const a = lum(rgb(getComputedStyle(n).color)), b = lum(bg);
    return { ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), bgLum: b };
  });
  await page.close();
  assert.ok(r !== null, 'picture name not shown');
  assert.ok(r.ratio >= 4.5, `picture name contrast ${r.ratio.toFixed(2)}`);
  assert.ok(r.bgLum < 0.2, `picture name sits on a light patch in dark mode (luminance ${r.bgLum.toFixed(2)})`);
});
