// 공통 뷰어 레이어 3: 시퀀스는 고정 높이 틀에 넣지 않고 페이지에 원래 높이로 펼친다. 내려 읽는 동안 참가자 줄이 창 위에
// 붙어 있다가 그림이 끝나면 함께 올라간다(사용자 2026-11-15). 도구 모음은 그림이 화면에 있는 동안 화면 오른쪽 아래에 붙어
// 따라오고 그림 이름을 작게 보인다. 펼친 범례는 참가자 줄을 가리지 않는다(2026-11-16).
// 시퀀스인지는 엔진이 루트 <svg>에 단 data-head-top·data-head-bottom(참가자 줄, viewBox 단위)로 안다. 그 속성이 없는 그림
// (C4·ERD, 옛 시퀀스)은 지금 틀 뷰어 그대로다.
// 시험 페이지: tests/fixtures/viewer/pages/seq.html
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
let server, browser, base, profile;
const types = {'.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.svg':'image/svg+xml'};
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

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
  profile = await fs.mkdtemp(path.join(os.tmpdir(), 'hstack-viewer-l3-'));
  browser = await puppeteer.launch({executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: profile});
});

after(async () => {
  await browser?.close();
  await new Promise(resolve => server ? server.close(resolve) : resolve());
  if (profile) await fs.rm(profile, {recursive:true, force:true});
});

const SIZES = {1440: [1440, 900], 820: [820, 1180], 375: [375, 812]};

async function withPage(width, run) {
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    const [w, h] = SIZES[width];
    await page.setViewport({width: w, height: h, isMobile: w <= 820, hasTouch: w <= 820, deviceScaleFactor: 2});
    await page.goto(base + 'seq.html', {waitUntil: 'networkidle0'});
    await page.waitForFunction(() => [...document.images].every(image => image.complete && image.naturalWidth));
    await page.evaluate(() => document.fonts.ready);
    await settle(page);
    await run(page, await page.createCDPSession());
  } finally {
    await context.close();
  }
}

async function settle(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await delay(60);
}

const sel = name => `.diagram-viewer[data-case="${name}"]`;

// 화면에 보이는 그대로: 그림, 붙은 참가자 줄과 그 안의 그림, 도구, 이름, 범례, 페이지 스크롤.
async function look(page, name) {
  return page.evaluate(async selector => {
    const viewer = document.querySelector(selector);
    const box = e => { const r = e.getBoundingClientRect(); return {left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height}; };
    const shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && box(e).width > 0;
    const picture = viewer.querySelector('.diagram-content > img, .diagram-content > svg');
    const source = picture.tagName === 'IMG'
      ? new DOMParser().parseFromString(await (await fetch(picture.currentSrc || picture.src)).text(), 'image/svg+xml').documentElement
      : picture;
    const vb = source.getAttribute('viewBox').split(' ').map(Number);
    const head = viewer.querySelector('[data-viewer-head]');
    const headPicture = head && head.querySelector('img, svg');
    const toolbar = viewer.querySelector('.diagram-toolbar');
    const name = viewer.querySelector('[data-viewer-name]');
    const panel = viewer.querySelector('[data-viewer-legend]');
    const viewport = viewer.querySelector('.diagram-viewport');
    return {
      label: viewport.getAttribute('aria-label'),
      vbw: vb[2], vbh: vb[3], headTop: Number(source.getAttribute('data-head-top')), headBottom: Number(source.getAttribute('data-head-bottom')),
      viewer: box(viewer), viewport: box(viewport), picture: box(picture),
      headShown: shown(head), head: head && box(head), headPicture: headPicture && box(headPicture),
      toolbarShown: shown(toolbar), toolbar: toolbar && box(toolbar),
      buttons: [...viewer.querySelectorAll('[data-viewer-action]')].filter(shown).map(b => ({action: b.dataset.viewerAction, text: b.textContent.trim(), box: box(b), expanded: b.getAttribute('aria-expanded')})),
      toggle: (t => t && {shown: shown(t), expanded: t.getAttribute('aria-expanded'), box: box(t)})(viewer.querySelector('[data-viewer-toggle]')),
      nameShown: shown(name), nameText: name && name.textContent.trim(), name: name && box(name),
      panelShown: shown(panel), panel: panel && box(panel), panelScroll: panel && {sw: panel.scrollWidth, cw: panel.clientWidth},
      items: panel ? panel.querySelectorAll('svg[data-legend-item]').length : 0,
      scrollY, scrollX, innerWidth, innerHeight, pageWidth: document.documentElement.scrollWidth,
    };
  }, sel(name));
}

// 그림 위쪽 끝이 창 위쪽 끝에서 offset만큼 위에 오게 페이지를 내린다(offset > 0이면 그림 윗부분이 창 위로 지나감).
async function scrollPictureTo(page, name, offset) {
  await page.evaluate((selector, o) => {
    const picture = document.querySelector(selector + ' .diagram-content > img, ' + selector + ' .diagram-content > svg');
    scrollTo(0, scrollY + picture.getBoundingClientRect().top + o);
  }, sel(name), offset);
  await settle(page);
}

// 820px 이하에서는 도구가 "⋯" 하나로 접혀 있다(2026-11-17 사용자). 스크롤 위치를 바꾸지 않고 그 자리에서 펼친다.
async function unfold(page, name) {
  const v = await look(page, name);
  if (v.toggle?.shown && v.toggle.expanded !== 'true') {
    await page.click(`${sel(name)} [data-viewer-toggle]`);
    await settle(page);
  }
}

async function press(page, name, action) {
  await page.click(`${sel(name)} [data-viewer-action="${action}"]`);
  await settle(page);
}

const near = (a, b, d = 1) => Math.abs(a - b) <= d;
const scaleOf = v => v.picture.width / v.vbw;

function assertHeadStuck(v, label) {
  const s = scaleOf(v);
  assert.ok(v.headShown, `${label}: participant row shown`);
  assert.ok(near(v.head.top, 0), `${label}: row stuck to the top of the window, top ${v.head.top}`);
  assert.ok(near(v.head.height, (v.headBottom - v.headTop) * s), `${label}: row height ${(v.headBottom - v.headTop) * s}, got ${v.head.height}`);
  assert.ok(v.headPicture, `${label}: the row shows the picture`);
  assert.ok(near(v.headPicture.width, v.picture.width) && near(v.headPicture.left, v.picture.left),
    `${label}: row lined up with the drawing (left ${v.headPicture.left} vs ${v.picture.left}, width ${v.headPicture.width} vs ${v.picture.width})`);
  assert.ok(near(v.headPicture.top, v.head.top - v.headTop * s), `${label}: row shows the participant band ${v.headTop}..${v.headBottom}`);
  assert.ok(v.head.left >= v.viewer.left - 1 && v.head.right <= v.viewer.right + 1, `${label}: row as wide as the drawing area`);
}

function assertFollowingTools(v, label, {buttonSize}) {
  assert.ok(v.toolbarShown, `${label}: tools shown while the drawing is on screen`);
  assert.deepEqual(v.buttons.map(b => b.action), ACTIONS, `${label}: −, 배율, +, 맞춤, 범례`);
  const top = v.buttons[0].box.top;
  for (const b of v.buttons) {
    assert.ok(near(b.box.top, top), `${label}: one row`);
    if (buttonSize === 44) assert.ok(b.box.width >= 44 && b.box.height >= 44, `${label} ${b.action}: 44px on a phone`);
  }
  const bottomEdge = Math.min(v.innerHeight, v.picture.bottom), rightEdge = Math.min(v.innerWidth, v.viewer.right);
  assert.ok(v.toolbar.bottom <= bottomEdge + 0.5 && bottomEdge - v.toolbar.bottom <= 24, `${label}: tools at the bottom (edge ${bottomEdge}, tools ${v.toolbar.bottom})`);
  assert.ok(v.toolbar.right <= rightEdge + 0.5 && rightEdge - v.toolbar.right <= 24, `${label}: tools at the right (edge ${rightEdge}, tools ${v.toolbar.right})`);
  assert.ok(v.nameShown && v.nameText === v.label, `${label}: the drawing's name "${v.label}" shown with the tools, got ${v.nameText}`);
  assert.ok(v.name.top >= v.toolbar.top - 40 && v.name.bottom <= v.toolbar.bottom + 1 && v.name.right <= v.innerWidth + 0.5 && v.name.left >= -0.5,
    `${label}: name right next to the tools ${JSON.stringify(v.name)} vs ${JSON.stringify(v.toolbar)}`);
  assert.ok(!v.headShown || v.head.bottom <= v.toolbar.top + 0.5, `${label}: tools do not cover the participant row`);
}

for (const width of [1440, 820, 375]) {
  test(`${width}: a sequence lies in the page at full height; reading down keeps the participant row and the tools with it`, async () => {
    await withPage(width, async page => {
      for (const name of ['seq', 'long']) {
        const label = `${width} ${name}`;
        const v0 = await look(page, name);
        assert.ok(near(scaleOf(v0), 1, 0.01), `${label}: opens at 100%, got ${scaleOf(v0)}`);
        assert.ok(near(v0.picture.height, v0.vbh), `${label}: full height in the page`);
        assert.ok(v0.viewer.height >= v0.picture.height - 1, `${label}: no fixed-height frame cuts it (${v0.viewer.height} < ${v0.picture.height})`);
        assert.equal(v0.pageWidth, v0.innerWidth, `${label}: page does not scroll sideways`);

        await scrollPictureTo(page, name, 300);
        let mid = await look(page, name);
        assertHeadStuck(mid, `${label} middle`);
        if (width <= 820) {
          // 접힌 채 따라온다: "⋯" 하나만, 화면 오른쪽 아래, 이름도 숨김
          assert.ok(mid.toggle?.shown && mid.toggle.expanded === 'false', `${label} middle: tools folded`);
          assert.deepEqual(mid.buttons, [], `${label} middle: only the fold button`);
          assert.equal(mid.nameShown, false, `${label} middle: name hidden while folded`);
          const t = mid.toggle.box, bottomEdge = Math.min(mid.innerHeight, mid.picture.bottom);   // 그림 끝이 먼저 올라오면 그림 끝에 머문다
          assert.ok(t.width >= 44 && t.height >= 44 && t.bottom <= bottomEdge + 0.5 && bottomEdge - t.bottom <= 24 && Math.min(mid.innerWidth, mid.viewer.right) - t.right <= 24,
            `${label} middle: fold button at the bottom right of the window ${JSON.stringify(t)}`);
          assert.ok(!mid.headShown || mid.head.bottom <= t.top, `${label} middle: fold button does not cover the row`);
          await unfold(page, name);
          mid = await look(page, name);
        }
        assertFollowingTools(mid, `${label} middle`, {buttonSize: width <= 820 ? 44 : 32});

        // 그림 끝이 창 안으로 올라오면 도구는 그림 끝에 머물고, 그림이 지나가면 참가자 줄도 같이 올라간다
        await scrollPictureTo(page, name, mid.picture.height - Math.round(mid.innerHeight / 2));
        const end = await look(page, name);
        assertFollowingTools(end, `${label} end`, {buttonSize: width <= 820 ? 44 : 32});
        assert.ok(!end.headShown || end.head.bottom <= end.picture.bottom + 1, `${label} end: row does not run past the drawing`);
        await scrollPictureTo(page, name, mid.picture.height - 40);
        const past = await look(page, name);
        assert.ok(!past.headShown || past.head.bottom <= past.picture.bottom + 1, `${label} past: row leaves with the drawing`);
        assert.ok(!past.toolbarShown || past.toolbar.bottom <= past.picture.bottom + 1, `${label} past: tools leave with the drawing`);
      }
    });
  });
}

test('sideways: a wide sequence moves inside its area, the page stays put, and the participant row moves with it', async () => {
  await withPage(375, async (page, cdp) => {
    await scrollPictureTo(page, 'seq', 300);
    const before = await look(page, 'seq');
    assert.ok(before.picture.width > before.innerWidth, 'fixture is wider than a phone');
    await cdp.send('Input.synthesizeScrollGesture', {x: 200, y: 450, xDistance: -300, yDistance: 0, speed: 800, gestureSourceType: 'touch'});
    await settle(page);
    const moved = await look(page, 'seq');
    assert.ok(moved.picture.left < before.picture.left - 100, `drawing moved left (${before.picture.left} → ${moved.picture.left})`);
    assert.equal(moved.scrollX, 0, 'page itself did not move sideways');
    assert.equal(moved.pageWidth, moved.innerWidth);
    assertHeadStuck(moved, 'after moving sideways');
    // 한 손가락 세로 이동은 페이지를 내린다
    await cdp.send('Input.synthesizeScrollGesture', {x: 200, y: 500, xDistance: 0, yDistance: -200, speed: 800, gestureSourceType: 'touch'});
    await settle(page);
    assert.ok((await look(page, 'seq')).scrollY > moved.scrollY + 100, 'one finger up and down scrolls the page');
  });
  await withPage(1440, async page => {
    await scrollPictureTo(page, 'long', 300);
    const before = await look(page, 'long');
    await page.mouse.move(700, 500);
    await page.mouse.wheel({deltaX: 300});
    await settle(page);
    const moved = await look(page, 'long');
    assert.ok(moved.picture.left < before.picture.left - 100 || before.picture.width <= before.viewer.width, `PC sideways wheel moves the drawing (${before.picture.left} → ${moved.picture.left})`);
    assert.equal(moved.scrollX, 0);
    assertHeadStuck(moved, 'PC after moving sideways');
  });
});

test('−, +, the scale button and fit change the drawing size in the page; the row follows the size', async () => {
  await withPage(1440, async page => {
    await scrollPictureTo(page, 'long', 300);
    await press(page, 'long', 'in');
    let v = await look(page, 'long');
    assert.ok(near(scaleOf(v), 1.25, 0.01), `+ makes it 125%, got ${scaleOf(v)}`);
    assert.ok(near(v.picture.height, v.vbh * 1.25, 2), 'the page grows with it');
    assert.equal(v.buttons.find(b => b.action === 'original').text, '125%');
    await scrollPictureTo(page, 'long', 300);
    assertHeadStuck(await look(page, 'long'), 'at 125%');
    await press(page, 'long', 'original');
    v = await look(page, 'long');
    assert.ok(near(scaleOf(v), 1, 0.01), 'scale button goes back to 100%');
    assert.equal(v.buttons.find(b => b.action === 'original').text, '100%');
    await press(page, 'long', 'fit');
    v = await look(page, 'long');
    assert.ok(v.picture.width <= v.viewer.width + 1 && v.picture.width >= v.viewer.width - 40, `fit makes the whole width visible (${v.picture.width} in ${v.viewer.width})`);
    assert.equal(v.buttons.find(b => b.action === 'original').text, `${Number((scaleOf(v) * 100).toFixed(2))}%`);
    await scrollPictureTo(page, 'long', 300);
    assertHeadStuck(await look(page, 'long'), 'after fit');
    // a page flow never gets smaller than the width fits (DESIGN.md 「어두운 모드와 처음 배율」): − at fit width stays there
    await press(page, 'long', 'out');
    assert.ok(near(scaleOf(await look(page, 'long')), scaleOf(v), 0.001), '− stops at fit width');
    await press(page, 'long', 'in');
    await press(page, 'long', 'in');
    const zoomed = scaleOf(await look(page, 'long'));
    await press(page, 'long', 'out');
    assert.ok(scaleOf(await look(page, 'long')) < zoomed, '− makes it smaller above fit width');
  });
});

test('the legend opens above the following tools and never covers the participant row', async () => {
  for (const width of [1440, 375]) {
    await withPage(width, async page => {
      for (const name of ['seq', 'long']) {
        const label = `${width} ${name}`;
        await scrollPictureTo(page, name, 300);
        await unfold(page, name);
        await press(page, name, 'legend');
        const v = await look(page, name);
        assert.ok(v.panelShown && v.items >= 1, `${label}: legend opens with its items`);
        assert.equal(v.buttons.find(b => b.action === 'legend').expanded, 'true');
        assert.ok(v.panel.bottom <= v.toolbar.top + 1, `${label}: above the tools`);
        assert.ok(v.panel.top >= v.head.bottom - 0.5, `${label}: below the participant row (${v.panel.top} < ${v.head.bottom})`);
        assert.ok(v.panel.left >= -0.5 && v.panel.right <= v.innerWidth + 0.5, `${label}: inside the window`);
        assert.ok(v.panelScroll.sw <= v.panelScroll.cw + 1, `${label}: no sideways scroll in the legend`);
        assert.equal(v.pageWidth, v.innerWidth, `${label}: page does not scroll sideways`);
        await press(page, name, 'legend');
        assert.equal((await look(page, name)).panelShown, false, `${label}: closes again`);
      }
    });
  }
});

test('pictures without a participant row (C4) keep the fixed frame', async () => {
  await withPage(1440, async page => {
    const v = await page.evaluate(() => {
      const viewer = document.querySelector('.diagram-viewer[data-case="c4"]');
      const viewport = viewer.querySelector('.diagram-viewport').getBoundingClientRect();
      const toolbar = viewer.querySelector('.diagram-toolbar').getBoundingClientRect();
      const name = viewer.querySelector('[data-viewer-name]');
      return {h: viewport.height, inFrame: toolbar.bottom <= viewport.bottom + 0.5 && toolbar.right <= viewport.right + 0.5,
        head: !!viewer.querySelector('[data-viewer-head]') && viewer.querySelector('[data-viewer-head]').getClientRects().length > 0,
        name: !!name && name.getClientRects().length > 0};
    });
    assert.ok(near(v.h, 560, 2), `C4 frame stays 560px, got ${v.h}`);
    assert.ok(v.inFrame, 'C4 tools stay in the frame');
    assert.equal(v.head, false, 'no participant row on C4');
  });
});

// ---- 2026-11-17 사용자 지적 뒤 더함 ----
// 참가자 줄은 한 번만 보인다: 그림 맨 위가 아직 창 안에 있을 때 붙일 줄은 원래 참가자 줄 자리에 정확히 겹친다
// (시제품처럼 원래 줄이 내려가다 창 위에 닿으면 그대로 붙는 모습). 제목을 가리지 않는다.
for (const width of [1440, 375]) {
  test(`${width}: before reading down, the participant row is shown once, in its own place`, async () => {
    await withPage(width, async page => {
      for (const name of ['seq', 'long']) {
        for (const offset of [-200, -20]) {   // 그림 맨 위가 창 위쪽 끝보다 200px, 20px 아래
          const label = `${width} ${name} top at ${-offset}`;
          await scrollPictureTo(page, name, offset);
          const v = await look(page, name);
          const s = scaleOf(v);
          if (!v.headShown) continue;   // 아직 붙지 않았다면 원래 줄 하나뿐이다
          assert.ok(near(v.head.top, v.picture.top + v.headTop * s), `${label}: the row copy sits on the participants (${v.head.top} vs ${v.picture.top + v.headTop * s})`);
          assert.ok(near(v.headPicture.top, v.picture.top) && near(v.headPicture.left, v.picture.left), `${label}: the copy lies exactly on the drawing`);
          assert.ok(near(v.head.height, (v.headBottom - v.headTop) * s), `${label}: only the participant band`);
        }
      }
    });
  });
}

// 손 조작은 모든 그림에서 하나: 한 손가락 세로 = 페이지, 한 손가락 가로 = 그 그림 가로 이동, 두 손가락 = 그 그림만 확대·이동.
async function touch(cdp, type, points) {
  await cdp.send('Input.dispatchTouchEvent', {type, touchPoints: points.map(point => ({radiusX: 5, radiusY: 5, force: 1, ...point}))});
}
async function twoFingers(cdp, cx, cy, startDistance, endDistance, dx = 0, dy = 0) {
  await touch(cdp, 'touchStart', [{id: 1, x: cx - startDistance, y: cy}]);
  await touch(cdp, 'touchStart', [{id: 1, x: cx - startDistance, y: cy}, {id: 2, x: cx + startDistance, y: cy}]);
  for (let step = 1; step <= 8; step++) {
    const t = step / 8, d = startDistance + (endDistance - startDistance) * t;
    await touch(cdp, 'touchMove', [{id: 1, x: cx + dx * t - d, y: cy + dy * t}, {id: 2, x: cx + dx * t + d, y: cy + dy * t}]);
    await delay(20);
  }
  await touch(cdp, 'touchEnd', []);
}
const pageZoom = page => page.evaluate(() => visualViewport.scale);

test('two fingers zoom and move the sequence drawing itself, not the page; the row keeps up', async () => {
  for (const width of [375, 820]) {
    await withPage(width, async (page, cdp) => {
      const cx = Math.round(SIZES[width][0] / 2), cy = 450;
      await scrollPictureTo(page, 'seq', 300);
      await unfold(page, 'seq');
      const before = await look(page, 'seq');
      const s0 = scaleOf(before);
      const localX = (cx - before.picture.left) / s0, localY = (cy - before.picture.top) / s0;
      await twoFingers(cdp, cx, cy, 40, 80);
      await settle(page);
      const zoomed = await look(page, 'seq');
      assert.equal(await pageZoom(page), 1, `${width}: the page itself is not zoomed`);
      assert.ok(scaleOf(zoomed) > s0 * 1.8, `${width}: pinch zooms the drawing (${s0} → ${scaleOf(zoomed)})`);
      assert.ok(near(zoomed.picture.left + localX * scaleOf(zoomed), cx, 4) && near(zoomed.picture.top + localY * scaleOf(zoomed), cy, 4),
        `${width}: the point under the fingers stays under the fingers`);
      assert.equal(zoomed.buttons.find(b => b.action === 'original').text, `${Number((scaleOf(zoomed) * 100).toFixed(2))}%`, `${width}: scale button follows`);
      assert.equal(zoomed.pageWidth, zoomed.innerWidth, `${width}: page does not scroll sideways`);
      assertHeadStuck(zoomed, `${width} after pinch`);
      await twoFingers(cdp, cx, cy, 40, 40, -60, 0);
      await settle(page);
      const moved = await look(page, 'seq');
      assert.ok(near(moved.picture.left, zoomed.picture.left - 60, 4), `${width}: two fingers move the drawing sideways (${zoomed.picture.left} → ${moved.picture.left})`);
      assert.equal(await pageZoom(page), 1);
      assertHeadStuck(moved, `${width} after two-finger move`);
      await twoFingers(cdp, cx, cy, 80, 40);
      await settle(page);
      assert.ok(scaleOf(await look(page, 'seq')) < scaleOf(moved) * 0.6, `${width}: pinch in makes it smaller`);
      assert.equal(await pageZoom(page), 1);
    });
  }
});

test('one finger: up and down always scrolls the page, sideways moves the drawing — on a framed C4 too', async () => {
  await withPage(375, async (page, cdp) => {
    await page.evaluate(() => document.querySelector('.diagram-viewer[data-case="c4"]').scrollIntoView({block: 'center'}));
    await settle(page);
    // the C4 opens fitted, and a fitted picture has nowhere to move sideways: read it at 100% first
    await page.evaluate(() => document.querySelector('.diagram-viewer[data-case="c4"] [data-viewer-action="original"]').click());
    await settle(page);
    const frame = () => page.evaluate(() => {
      const viewer = document.querySelector('.diagram-viewer[data-case="c4"]');
      const m = new DOMMatrix(getComputedStyle(viewer.querySelector('.diagram-content')).transform);
      const r = viewer.querySelector('.diagram-viewport').getBoundingClientRect();
      return {x: m.e, y: m.f, scale: m.a, scrollY, scrollX, mid: {x: r.left + r.width / 2, y: r.top + r.height / 2}};
    });
    const a = await frame();
    await cdp.send('Input.synthesizeScrollGesture', {x: Math.round(a.mid.x), y: Math.round(a.mid.y), xDistance: -150, yDistance: 0, speed: 800, gestureSourceType: 'touch'});
    await settle(page);
    const b = await frame();
    assert.ok(b.x < a.x - 100, `one finger sideways moves the C4 drawing (${a.x} → ${b.x})`);
    assert.ok(near(b.y, a.y) && near(b.scale, a.scale, 0.001), 'only sideways');
    assert.equal(b.scrollX, 0, 'page does not move sideways');
    assert.ok(Math.abs(b.scrollY - a.scrollY) < 5, 'page did not scroll up or down');
    await cdp.send('Input.synthesizeScrollGesture', {x: Math.round(b.mid.x), y: Math.round(b.mid.y), xDistance: 0, yDistance: -200, speed: 800, gestureSourceType: 'touch'});
    await settle(page);
    const c = await frame();
    assert.ok(c.scrollY > b.scrollY + 100, 'one finger up and down over the C4 scrolls the page');
    assert.ok(near(c.x, b.x) && near(c.y, b.y), 'the drawing did not move');
    assert.equal(await pageZoom(page), 1);
  });
});

// 손 조작이 하나이므로 안내도 하나다(2026-11-17 사용자: 한 손가락 세로=페이지, 가로=그림, 두 손가락=그림 확대·이동).
const HINT = '한 손가락으로 위아래는 페이지를 넘기고 옆으로는 그림을 옮깁니다. 두 손가락으로 그림을 확대하거나 옮깁니다.';
test('touch devices see one gesture hint, the same above a framed picture and a sequence', async () => {
  await withPage(375, async page => {
    const hints = await page.evaluate(() => [...document.querySelectorAll('.diagram-viewer')].map(viewer => {
      const hint = viewer.previousElementSibling;
      return {name: viewer.dataset.case, text: hint && hint.matches('.diagram-touch-hint') ? hint.textContent.trim() : null, shown: !!hint && hint.getClientRects().length > 0};
    }));
    for (const h of hints) {
      assert.equal(h.text, HINT, `${h.name}: hint`);
      assert.ok(h.shown, `${h.name}: hint shown on a touch device`);
    }
  });
});

// 상태 전이도처럼 참가자 줄 없이 세로로 긴 그림: 루트 svg의 data-page-flow (상태 전이도 엔진 세션 요청, 2026-11-17)
test('a picture marked data-page-flow lies in the page like a sequence, with no participant row', async () => {
  for (const width of [1440, 375]) {
    await withPage(width, async page => {
      const label = `${width} flow`;
      const v0 = await look(page, 'flow');
      assert.ok(near(scaleOf(v0), 1, 0.01), `${label}: opens at 100%`);
      assert.ok(v0.viewer.height >= v0.picture.height - 1, `${label}: no fixed-height frame cuts it`);
      assert.equal(v0.pageWidth, v0.innerWidth, `${label}: page does not scroll sideways`);
      await scrollPictureTo(page, 'flow', 300);
      await unfold(page, 'flow');
      const mid = await look(page, 'flow');
      assert.equal(mid.headShown, false, `${label}: no participant row stuck to the top`);
      assertFollowingTools(mid, `${label} middle`, {buttonSize: width <= 820 ? 44 : 32});
      await press(page, 'flow', 'fit');
      const fitted = await look(page, 'flow');
      assert.ok(fitted.picture.width <= fitted.viewer.width + 1 && fitted.picture.width >= fitted.viewer.width - 40, `${label}: fit makes the whole width visible`);
    });
  }
});
