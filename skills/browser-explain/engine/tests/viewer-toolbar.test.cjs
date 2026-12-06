// 공통 뷰어 레이어 2: 도구 모음은 뷰어가 만들고 그림 틀 안 오른쪽 아래에 가로 한 줄로 놓는다(사용자 2026-11-16, B2).
// 단추는 −, 배율(누르면 100%), +, 맞춤, 범례. 범례는 그림에 그리지 않고 SVG <defs>의 [data-legend-item] symbol을
// 범례 단추로 펼쳐 본다. 단추가 이미 적힌 옛 페이지도 같은 도구 모음으로 바뀐다. 820px 이하에서는 단추가 44px.
// 시험 페이지: tests/fixtures/viewer/pages/new.html, old.html
const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const puppeteer = require('puppeteer-core');
const REPO = path.resolve(__dirname, '..');
const FIXTURES = path.join(__dirname, 'fixtures', 'viewer');

const ACTIONS = ['out', 'original', 'in', 'fit', 'legend'];
const LEGEND_CASES = ['c4', 'seq', 'erd-l4', 'erd-l1'];   // SVG <defs>에 범례 항목이 있는 그림
let server, browser, base, profile;
const types = {'.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.svg':'image/svg+xml'};

before(async () => {
  server = http.createServer(async (request, response) => {
    try {
      const relative = decodeURIComponent(new URL(request.url, 'http://localhost').pathname).slice(1);
      const root = relative.startsWith('viewer/') ? REPO : FIXTURES;   // /viewer/ is the shipped viewer, the rest are test pages
      const file = path.resolve(root, relative);
      if (!file.startsWith(root + path.sep)) throw Error('Invalid test path');
      response.setHeader('Content-Type', types[path.extname(file)] || 'application/octet-stream');
      response.end(await fs.readFile(file));
    } catch {
      response.writeHead(404);
      response.end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = 'http://127.0.0.1:' + server.address().port + '/pages/';
  profile = await fs.mkdtemp(path.join(os.tmpdir(), 'hstack-viewer-l2-'));
  browser = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: profile,
  });
});

after(async () => {
  await browser?.close();
  await new Promise(resolve => server ? server.close(resolve) : resolve());
  if (profile) await fs.rm(profile, {recursive:true, force:true});
});

const SIZES = {1440: [1440, 900], 820: [820, 1180], 375: [375, 812]};

async function withPage(width, file, run) {
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    const [w, h] = SIZES[width];
    await page.setViewport({width: w, height: h, isMobile: w <= 820, hasTouch: w <= 820, deviceScaleFactor: 2});
    await page.goto(base + file, {waitUntil: 'networkidle0'});
    await page.waitForFunction(() => [...document.images].every(image => image.complete && image.naturalWidth));
    await page.evaluate(() => document.fonts.ready);
    await settle(page);
    await run(page);
  } finally {
    await context.close();
  }
}

async function settle(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

const sel = name => `.diagram-viewer[data-case="${name}"]`;

// 화면에 보이는 그대로 읽는다: 단추, 도구 모음, 그림 틀, 범례 묶음과 그 항목, 그림 배율.
async function look(page, name) {
  return page.evaluate(selector => {
    const viewer = document.querySelector(selector);
    const box = e => { const r = e.getBoundingClientRect(); return {left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height}; };
    const shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && box(e).width > 0;
    const viewport = viewer.querySelector('.diagram-viewport');
    const toolbars = viewer.querySelectorAll('.diagram-toolbar');
    const buttons = [...viewer.querySelectorAll('[data-viewer-action]')].map(b => ({
      action: b.dataset.viewerAction, tag: b.tagName, text: b.textContent.trim(), aria: b.getAttribute('aria-label'),
      expanded: b.getAttribute('aria-expanded'), shown: shown(b), box: box(b),
    }));
    const panel = viewer.querySelector('[data-viewer-legend]');
    const items = panel ? [...panel.querySelectorAll('svg[data-legend-item]')].map(s => ({
      name: s.getAttribute('data-legend-item'), viewBox: s.getAttribute('viewBox'), box: box(s),
      text: s.textContent.replace(/\s+/g, ' ').trim(),
      refs: [...s.querySelectorAll('*')].flatMap(e => [...e.attributes].map(a => a.value)).join(' ').match(/url\(#[^)]+\)|^#[\w-]+$/g) || [],
    })) : [];
    const missingRefs = items.flatMap(i => i.refs).map(r => r.replace(/^url\(#|\)$|^#/g, '')).filter(id => !document.getElementById(id));
    const matrix = new DOMMatrix(getComputedStyle(viewer.querySelector('.diagram-content')).transform);
    const toolbar = toolbars[0];
    const original = viewer.querySelector('[data-viewer-action="original"]');
    const strayPercent = [...viewer.querySelectorAll('*')].filter(e => e !== original && !e.closest('svg') && shown(e) &&
      [...e.childNodes].some(n => n.nodeType === 3 && /^\s*\d+(\.\d+)?%\s*$/.test(n.textContent))).length;
    const toggle = viewer.querySelector('[data-viewer-toggle]');
    return {
      toggle: toggle && {shown: shown(toggle), tag: toggle.tagName, text: toggle.textContent.trim(), aria: toggle.getAttribute('aria-label'), expanded: toggle.getAttribute('aria-expanded'), box: box(toggle)},
      strayPercent,
      toolbars: toolbars.length, buttons, viewport: box(viewport),
      viewportInner: {top: box(viewport).top + viewport.clientTop, left: box(viewport).left + viewport.clientLeft},
      viewer: box(viewer), toolbar: toolbar && box(toolbar), toolbarBackground: toolbar && getComputedStyle(toolbar).backgroundColor,
      panelShown: shown(panel), panel: panel && box(panel),
      panelScroll: panel && {sw: panel.scrollWidth, cw: panel.clientWidth, sh: panel.scrollHeight, ch: panel.clientHeight, oy: getComputedStyle(panel).overflowY},
      items, missingRefs,
      scale: matrix.a, x: matrix.e, y: matrix.f,
      frame: {w: viewport.clientWidth, h: viewport.clientHeight}, pageFlow: viewport.classList.contains('diagram-page-flow'),
      natural: (() => { const i = viewer.querySelector('.diagram-content img'), s = viewer.querySelector('.diagram-content svg'); return i ? {w: i.naturalWidth, h: i.naturalHeight} : s ? {w: s.viewBox.baseVal.width, h: s.viewBox.baseVal.height} : null; })(),
      pageWidth: document.documentElement.scrollWidth, windowWidth: innerWidth,
    };
  }, sel(name));
}

// 그림 파일 자체의 <defs> 범례 항목(이름, viewBox, 글자): 펼친 범례가 이것과 같아야 한다.
async function defsItems(page, name) {
  return page.evaluate(async selector => {
    const viewer = document.querySelector(selector);
    const image = viewer.querySelector('.diagram-content img');
    const svg = image
      ? new DOMParser().parseFromString(await (await fetch(image.currentSrc || image.src)).text(), 'image/svg+xml')
      : viewer.querySelector('.diagram-content svg');
    return [...svg.querySelectorAll('defs [data-legend] [data-legend-item]')].map(s => ({
      name: s.getAttribute('data-legend-item'), viewBox: s.getAttribute('viewBox'), text: s.textContent.replace(/\s+/g, ' ').trim(),
    }));
  }, sel(name));
}

// 820px 이하에서는 도구가 "⋯" 하나로 접혀 있다(2026-11-17 사용자). 접혀 있으면 펼친다.
async function openTools(page, name) {
  await page.evaluate(selector => document.querySelector(selector).scrollIntoView({block: 'center'}), sel(name));
  await settle(page);
  const v = await look(page, name);
  if (v.toggle?.shown && v.toggle.expanded !== 'true') {
    await page.click(`${sel(name)} [data-viewer-toggle]`);
    await settle(page);
  }
}

async function press(page, name, action) {
  await page.evaluate((selector, a) => document.querySelector(selector).scrollIntoView({block: 'center'}), sel(name), action);
  await settle(page);
  await page.click(`${sel(name)} [data-viewer-action="${action}"]`);
  await settle(page);
}

// How a picture first opens (DESIGN.md 「어두운 모드와 처음 배율」): a framed picture larger than its frame opens fitted, one that fits opens at 100%, a page flow at 100%.
const opening = v => v.pageFlow || (v.natural.w <= v.frame.w && v.natural.h <= v.frame.h) ? 1 : Math.min(v.frame.w / v.natural.w, v.frame.h / v.natural.h);
const visibleActions = v => v.buttons.filter(b => b.shown).map(b => b.action);

function assertToolbar(v, name, {legend, buttonSize}) {
  const expected = legend ? ACTIONS : ACTIONS.filter(a => a !== 'legend');
  assert.equal(v.toolbars, 1, `${name}: one toolbar per viewer`);
  assert.ok(v.buttons.every(b => ACTIONS.includes(b.action)), `${name}: only the five tools ${JSON.stringify(v.buttons.map(b => b.action))}`);
  assert.equal(new Set(v.buttons.map(b => b.action)).size, v.buttons.length, `${name}: each tool once ${JSON.stringify(v.buttons.map(b => b.action))}`);
  assert.deepEqual(visibleActions(v), expected, `${name}: tools in order −, 배율, +, 맞춤${legend ? ', 범례' : ''}`);
  const shown = v.buttons.filter(b => b.shown);
  for (const b of shown) assert.equal(b.tag, 'BUTTON', `${name} ${b.action}: a button`);
  const top = shown[0].box.top;
  for (const b of shown) assert.ok(Math.abs(b.box.top - top) <= 1, `${name}: one row (${b.action} top ${b.box.top} vs ${top})`);
  for (let k = 1; k < shown.length; k++) assert.ok(shown[k].box.left >= shown[k - 1].box.right - 1, `${name}: left to right in order`);
  for (const b of shown) {
    if (buttonSize === 44) assert.ok(b.box.width >= 44 && b.box.height >= 44, `${name} ${b.action}: at least 44×44 on a phone, got ${b.box.width}×${b.box.height}`);
    else assert.ok(Math.abs(b.box.height - buttonSize) <= 1, `${name} ${b.action}: ${buttonSize}px high, got ${b.box.height}`);
  }
  // 틀 안 오른쪽 아래
  const t = v.toolbar, p = v.viewport;
  assert.ok(t.right <= p.right + 0.5 && t.bottom <= p.bottom + 0.5 && t.left >= p.left - 0.5 && t.top >= p.top - 0.5, `${name}: toolbar inside the frame`);
  assert.ok(p.right - t.right <= 24 && p.bottom - t.bottom <= 24, `${name}: toolbar at the bottom right (gap ${Math.round(p.right - t.right)}, ${Math.round(p.bottom - t.bottom)})`);
  const original = v.buttons.find(b => b.action === 'original');
  assert.equal(original.aria, '읽기 크기', `${name}: scale button name`);
  const legendButton = v.buttons.find(b => b.action === 'legend');
  if (legend) assert.equal(legendButton.aria, '범례', `${name}: legend button name`);
  assert.equal(v.pageWidth, v.windowWidth, `${name}: page does not scroll sideways`);
}

test('PC: the viewer builds one bottom-right row of tools; a picture without legend data has no legend button', async () => {
  await withPage(1440, 'new.html', async page => {
    for (const name of [...LEGEND_CASES, 'old-svg']) {
      const v = await look(page, name);
      assertToolbar(v, name, {legend: name !== 'old-svg', buttonSize: 32});
      assert.ok(!v.toggle?.shown, `${name}: on a PC the tools are never folded`);
      assert.ok(Math.abs(v.scale - opening(v)) < 0.01, `${name}: opens at ${opening(v)} (fit when larger than the frame, else 100%), got ${v.scale}`);
      assert.equal(v.buttons.find(b => b.action === 'original').text, `${Number((v.scale * 100).toFixed(2))}%`, `${name}: scale button shows the scale`);
      const alpha = Number((v.toolbarBackground.match(/rgba?\(([^)]+)\)/)[1].split(',')[3] ?? 1));
      assert.ok(alpha >= 0.7 && alpha <= 0.85, `${name}: translucent white toolbar as chosen (78%), got ${v.toolbarBackground}`);
    }
  });
});

test('phones and tablets: the tools start folded into one 44px "⋯" button; it opens the same row and folds it again', async () => {
  for (const width of [375, 820]) {
    await withPage(width, 'new.html', async page => {
      for (const name of [...LEGEND_CASES, 'old-svg']) {
        const label = `${width} ${name}`;
        await page.evaluate(selector => document.querySelector(selector).scrollIntoView({block: 'center'}), sel(name));
        await settle(page);
        const folded = await look(page, name);
        assert.ok(folded.toggle?.shown, `${label}: one fold button`);
        assert.equal(folded.toggle.tag, 'BUTTON');
        assert.equal(folded.toggle.text, '⋯');
        assert.equal(folded.toggle.aria, '그림 도구', `${label}: fold button name`);
        assert.equal(folded.toggle.expanded, 'false');
        assert.deepEqual(visibleActions(folded), [], `${label}: only the fold button while folded`);
        const t = folded.toggle.box, p = folded.viewport;
        assert.ok(t.width >= 44 && t.height >= 44, `${label}: fold button 44px`);
        assert.ok(t.right <= p.right + 0.5 && t.bottom <= p.bottom + 0.5 && p.right - t.right <= 24 && p.bottom - t.bottom <= 24, `${label}: fold button at the bottom right of the frame`);
        await page.click(`${sel(name)} [data-viewer-toggle]`);
        await settle(page);
        const open = await look(page, name);
        assert.equal(open.toggle.expanded, 'true');
        assertToolbar(open, label, {legend: name !== 'old-svg', buttonSize: 44});
        const tools = open.buttons.filter(b => b.shown);
        assert.ok(tools.every(b => b.box.right <= open.toggle.box.left + 1 && Math.abs(b.box.top - open.toggle.box.top) <= 1), `${label}: the row opens to the left of the fold button`);
        if (name !== 'old-svg') {
          await page.click(`${sel(name)} [data-viewer-action="legend"]`);
          await settle(page);
          assert.ok((await look(page, name)).panelShown, `${label}: legend opens`);
        }
        await page.click(`${sel(name)} [data-viewer-toggle]`);
        await settle(page);
        const again = await look(page, name);
        assert.equal(again.toggle.expanded, 'false');
        assert.deepEqual(visibleActions(again), [], `${label}: folded again`);
        assert.equal(again.panelShown, false, `${label}: folding also closes the legend`);
        assert.equal(again.pageWidth, again.windowWidth);
      }
    });
  }
});

test('the scale button shows the current scale and pressing it goes back to 100%', async () => {
  await withPage(1440, 'new.html', async page => {
    const start = opening(await look(page, 'c4'));   // the C4 opens fitted when it is larger than the frame
    await press(page, 'c4', 'in');
    await press(page, 'c4', 'in');
    let v = await look(page, 'c4');
    assert.ok(Math.abs(v.scale - start * 1.5625) < 0.01, `zoomed twice: ${v.scale}`);
    assert.equal(v.buttons.find(b => b.action === 'original').text, `${Number((v.scale * 100).toFixed(2))}%`);
    await press(page, 'c4', 'original');
    v = await look(page, 'c4');
    assert.ok(Math.abs(v.scale - 1) < 0.01, `back to 100%: ${v.scale}`);
    assert.equal(v.buttons.find(b => b.action === 'original').text, '100%');
    await press(page, 'c4', 'fit');
    v = await look(page, 'c4');
    assert.ok(v.scale < 0.6, `fit shows the whole C4: ${v.scale}`);
    assert.equal(v.buttons.find(b => b.action === 'original').text, `${Number((v.scale * 100).toFixed(2))}%`);
    await press(page, 'c4', 'out');
    assert.ok((await look(page, 'c4')).scale < v.scale, 'zoom out');
    await press(page, 'c4', 'original');
    assert.ok(Math.abs((await look(page, 'c4')).scale - 1) < 0.01);
  });
});

async function assertLegend(page, name, width) {
  const label = `${width} ${name}`;
  const before = await look(page, name);
  assert.equal(before.panelShown, false, `${label}: legend starts closed`);
  assert.equal(before.buttons.find(b => b.action === 'legend').expanded, 'false', `${label}: aria-expanded false`);
  await press(page, name, 'legend');
  const v = await look(page, name);
  const want = await defsItems(page, name);
  assert.ok(want.length >= 1, `${label}: fixture has legend items`);
  assert.equal(v.buttons.find(b => b.action === 'legend').expanded, 'true', `${label}: aria-expanded true`);
  assert.ok(v.panelShown, `${label}: legend opens`);
  assert.deepEqual(v.items.map(i => i.name), want.map(i => i.name), `${label}: every item from <defs>, in order`);
  v.items.forEach((item, k) => {
    assert.equal(item.viewBox, want[k].viewBox, `${label} ${item.name}: drawn from its own symbol`);
    assert.equal(item.text, want[k].text, `${label} ${item.name}: same words`);
    const vbw = Number(want[k].viewBox.split(' ')[2]), vbh = Number(want[k].viewBox.split(' ')[3]);
    if (vbw <= v.panelScroll.cw) assert.ok(Math.abs(item.box.width - vbw) <= 1 && Math.abs(item.box.height - vbh) <= 1,
      `${label} ${item.name}: at its own size ${vbw}×${vbh}, got ${item.box.width}×${item.box.height}`);
    else assert.ok(item.box.width <= v.panelScroll.cw + 1, `${label} ${item.name}: wider than the panel is shrunk to fit`);
  });
  assert.deepEqual(v.missingRefs, [], `${label}: arrow heads and other references resolve`);
  // 도구 위로 펼치고, 틀 밖이나 화면 밖으로 나가지 않으며, 옆으로 스크롤하지 않는다
  assert.ok(v.panel.bottom <= v.toolbar.top + 1, `${label}: legend above the tools (${v.panel.bottom} > ${v.toolbar.top})`);
  assert.ok(v.panel.top >= v.viewport.top - 1 && v.panel.left >= v.viewport.left - 1 && v.panel.right <= v.viewport.right + 1,
    `${label}: legend inside the frame ${JSON.stringify(v.panel)} vs ${JSON.stringify(v.viewport)}`);
  assert.ok(v.panelScroll.sw <= v.panelScroll.cw + 1, `${label}: no sideways scroll inside the legend`);
  if (v.panelScroll.sh > v.panelScroll.ch + 1) assert.match(v.panelScroll.oy, /auto|scroll/, `${label}: a long legend scrolls up and down inside itself`);
  assert.equal(v.pageWidth, v.windowWidth, `${label}: page does not scroll sideways`);
  assert.ok(Math.abs(v.scale - before.scale) < 1e-6 && Math.abs(v.x - before.x) < 0.5 && Math.abs(v.y - before.y) < 0.5, `${label}: opening the legend does not move the picture`);
  await press(page, name, 'legend');
  const closed = await look(page, name);
  assert.equal(closed.panelShown, false, `${label}: second press closes`);
  assert.equal(closed.buttons.find(b => b.action === 'legend').expanded, 'false');
  return v;
}

test('the legend button opens every <defs> item above the tools, wrapped to the width, and closes again', async () => {
  for (const width of [1440, 820, 375]) {
    await withPage(width, 'new.html', async page => {
      for (const name of LEGEND_CASES) {
        await openTools(page, name);
        const v = await assertLegend(page, name, width);
        if (width === 375 && name === 'erd-l4') {
          const rows = new Set(v.items.map(i => Math.round(i.box.top))).size;
          assert.ok(rows >= 2, `375 erd-l4: seven items wrap onto more than one row, got ${rows}`);
        }
      }
    });
  }
});

test('an older page with the tools written in its HTML gets the same new toolbar', async () => {
  for (const width of [1440, 375]) {
    await withPage(width, 'old.html', async page => {
      const size = width === 375 ? 44 : 32;
      await openTools(page, 'erd-l4');
      await openTools(page, 'old-svg');
      assertToolbar(await look(page, 'erd-l4'), `old ${width} erd-l4`, {legend: true, buttonSize: size});
      assertToolbar(await look(page, 'old-svg'), `old ${width} old-svg`, {legend: false, buttonSize: size});
      for (const name of ['erd-l4', 'old-svg']) assert.equal((await look(page, name)).strayPercent, 0, `old ${width} ${name}: no second scale label left from the old HTML`);
      await assertLegend(page, 'erd-l4', `old ${width}`);
      await press(page, 'old-svg', 'fit');
      const fitted = await look(page, 'old-svg');
      assert.ok(fitted.scale < 1, `old page fit works: ${fitted.scale}`);
      await press(page, 'old-svg', 'original');
      assert.ok(Math.abs((await look(page, 'old-svg')).scale - 1) < 0.01, 'old page back to 100%');
    });
  }
});
