const {test, before, after} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const puppeteer = require('puppeteer-core');
const REPO = path.resolve(__dirname, '..');
const FIXTURES = path.join(__dirname, 'fixtures', 'viewer');

let server;
let browser;
let base;
let profile;
const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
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
  base = 'http://127.0.0.1:' + server.address().port + '/legacy/';
  profile = await fs.mkdtemp(path.join(os.tmpdir(), 'hstack-viewer-r1-'));
  browser = await puppeteer.launch({
    executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    headless: true, userDataDir: profile,
  });
});

after(async () => {
  await browser?.close();
  await new Promise(resolve => server ? server.close(resolve) : resolve());
  if (profile) await fs.rm(profile, {recursive:true, force:true});
});

async function withPage(width, run) {
  const context = await browser.createBrowserContext();
  try {
    const page = await context.newPage();
    await page.setViewport({
      width, height: width === 375 ? 812 : 900,
      isMobile: width < 1100, hasTouch: width < 1100, deviceScaleFactor: 2,
    });
    await run(page, await page.createCDPSession());
  } finally {
    await context.close();
  }
}

async function settle(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function open(page, kind = 'context') {
  const file = kind === 'sequence' ? '시퀀스-CLI-결과.html' : '시스템-컨테이너-설계.html';
  await page.goto(base + encodeURIComponent(file), {waitUntil:'networkidle0'});
  if (kind === 'container') await page.click('[data-kind="container"]');
  await page.waitForFunction(() => [...document.images].every(image => image.complete && image.naturalWidth));
  await settle(page);
  await unfoldAll(page);
}

// 820px 이하에서는 도구가 "⋯"로 접혀 시작한다(2026-11-17 사용자). 이 시험은 손 조작을 보므로 먼저 펼친다.
async function unfoldAll(page) {
  await page.evaluate(() => { for (const t of document.querySelectorAll('[data-viewer-toggle]')) if (t.getClientRects().length && t.getAttribute('aria-expanded') !== 'true') t.click(); });
  await settle(page);
}

async function state(page) {
  return page.evaluate(() => {
    const viewer = document.querySelector('section:not([hidden]) .diagram-viewer') || document.querySelector('.diagram-viewer');
    const viewport = viewer.querySelector('.diagram-viewport');
    const content = viewer.querySelector('.diagram-content');
    const image = content.querySelector('img');
    const matrix = new DOMMatrix(getComputedStyle(content).transform);
    const rectangle = viewport.getBoundingClientRect();
    const reading = viewer.querySelector('[data-viewer-action="original"]');
    const toolbar = viewer.querySelector('.diagram-toolbar').getBoundingClientRect();
    return {
      scale:matrix.a, x:matrix.e, y:matrix.f, scroll:scrollY, pageScale:visualViewport.scale,
      left:rectangle.left + viewport.clientLeft, top:rectangle.top + viewport.clientTop,
      actualScale:image ? image.getBoundingClientRect().width / image.naturalWidth : matrix.a,
      readingVisible:!!reading && reading.getBoundingClientRect().width > 0,
      readingName:reading?.getAttribute('aria-label'),
      naturalWidth:image?.naturalWidth, naturalHeight:image?.naturalHeight,
      frameWidth:viewport.clientWidth, frameHeight:viewport.clientHeight, pageFlow:viewport.classList.contains('diagram-page-flow'),
      dragging:viewport.classList.contains('is-dragging'),
      pageWidth:document.documentElement.scrollWidth,
      toolbarBottom:toolbar.bottom,
      contentTop:content.getBoundingClientRect().top,
    };
  });
}

// How a picture first opens (DESIGN.md 「어두운 모드와 처음 배율」): a framed picture larger than its frame opens fitted, one that fits
// opens at 100%, a page flow at 100%.
const opening = s => s.pageFlow || (s.naturalWidth <= s.frameWidth && s.naturalHeight <= s.frameHeight) ? 1 : Math.min(s.frameWidth / s.naturalWidth, s.frameHeight / s.naturalHeight);

async function clickAction(page, action) {
  await page.click('section:not([hidden]) [data-viewer-action="' + action + '"], main > .diagram-viewer [data-viewer-action="' + action + '"]');
  await settle(page);
}

async function touch(cdp, type, points) {
  await cdp.send('Input.dispatchTouchEvent', {
    type, touchPoints:points.map(point => ({radiusX:5, radiusY:5, force:1, ...point})),
  });
}

async function twoFingers(cdp, startDistance, endDistance, dx = 0, dy = 0, cancel = false) {
  const cx = 187, cy = 450;
  await touch(cdp, 'touchStart', [{id:1,x:cx-startDistance,y:cy}]);
  await touch(cdp, 'touchStart', [{id:1,x:cx-startDistance,y:cy},{id:2,x:cx+startDistance,y:cy}]);
  for (let step = 1; step <= 8; step++) {
    const progress = step / 8;
    const distance = startDistance + (endDistance - startDistance) * progress;
    await touch(cdp, 'touchMove', [
      {id:1,x:cx+dx*progress-distance,y:cy+dy*progress},
      {id:2,x:cx+dx*progress+distance,y:cy+dy*progress},
    ]);
    await delay(20);
  }
  await touch(cdp, cancel ? 'touchCancel' : 'touchEnd', []);
}

async function scrollWithFinger(cdp, x = 187, y = 650) {
  await cdp.send('Input.synthesizeScrollGesture', {
    x, y, yDistance:-150, speed:500, gestureSourceType:'touch',
  });
  await delay(120);
}

test('phone initial views display actual reading size and a visible reading control', async () => {
  await withPage(375, async page => {
    for (const kind of ['sequence','context','container']) {
      await open(page, kind);
      const initial = await state(page);
      assert.ok(Math.abs(initial.actualScale - opening(initial)) < .01, kind + ': opens at ' + opening(initial) + ' (fit when larger than the frame, else 100%), got ' + initial.actualScale);
      assert.ok(initial.readingVisible, kind + ': reading control is hidden');
      assert.equal(initial.readingName, '읽기 크기');
      assert.equal(initial.pageWidth, 375);
    }
  });
});

test('one-finger scroll inside both diagrams scrolls the page without moving the diagram', async () => {
  await withPage(375, async (page, cdp) => {
    for (const kind of ['context','container']) {
      await open(page, kind);
      const initial = await state(page);
      await scrollWithFinger(cdp);
      const moved = await state(page);
      assert.ok(moved.scroll >= 50, kind + ': page did not scroll from the diagram');
      assert.equal(moved.scale, initial.scale);
      assert.ok(Math.abs(moved.x-initial.x) < 1 && Math.abs(moved.y-initial.y) < 1);
    }
  });
});

test('phone and tablet pinch zoom keeps the diagram point under the finger midpoint', async () => {
  for (const width of [375,820]) {
    await withPage(width, async (page, cdp) => {
      await open(page, 'container');
      const initial = await state(page);
      const localX = (187-initial.left-initial.x)/initial.scale;
      const localY = (450-initial.top-initial.y)/initial.scale;
      await twoFingers(cdp, 40, 80);
      const enlarged = await state(page);
      assert.ok(enlarged.scale > initial.scale*1.8, width + ': pinch did not zoom in');
      assert.ok(Math.abs(enlarged.left+enlarged.x+localX*enlarged.scale-187) < 3, 'pinch horizontal anchor moved');
      assert.ok(Math.abs(enlarged.top+enlarged.y+localY*enlarged.scale-450) < 3, 'pinch vertical anchor moved');
      assert.equal(enlarged.pageScale, 1);
      assert.equal(enlarged.scroll, initial.scroll);
      await twoFingers(cdp, 80, 40);
      const reduced = await state(page);
      assert.ok(reduced.scale < enlarged.scale*.6, 'pinch did not zoom out');
    });
  }
});

test('two fingers pan the diagram and releasing or cancelling restores page scrolling', async () => {
  await withPage(375, async (page, cdp) => {
    await open(page, 'container');
    await twoFingers(cdp, 40, 80);
    const before = await state(page);
    await twoFingers(cdp, 40, 40, -40, -60, true);
    const after = await state(page);
    assert.ok(Math.abs((after.x-before.x)+40) < 3);
    assert.ok(Math.abs((after.y-before.y)+60) < 3);
    assert.ok(Math.abs(after.scale-before.scale) < .01);
    assert.equal(after.scroll, before.scroll);
    assert.equal(after.dragging, false);
    await scrollWithFinger(cdp);
    assert.ok((await state(page)).scroll >= 50, 'page stayed locked after touch cancellation');
  });
});

test('fit returns to reading size and reopening a hidden tab uses current image dimensions', async () => {
  await withPage(375, async page => {
    await open(page, 'container');
    await clickAction(page, 'fit');
    const overview = await state(page);
    assert.ok(overview.scale < .6);
    await clickAction(page, 'original');
    assert.ok(Math.abs((await state(page)).scale-1) < .01);
    await page.click('[data-kind="context"]');
    await settle(page);
    await page.click('[data-kind="container"]');
    await settle(page);
    const reopened = await state(page);
    assert.ok(Math.abs(reopened.scale-opening(reopened)) < .01);
    assert.equal(reopened.naturalWidth, 900);
    assert.ok(reopened.readingVisible);
    await page.click('[data-kind="context"]');
    await page.setViewport({width:820,height:900,isMobile:true,hasTouch:true,deviceScaleFactor:2});
    await page.waitForFunction(() => document.querySelector('[data-panel="context"] img').naturalWidth === 920);
    await settle(page);
    const responsive = await state(page);
    assert.ok(Math.abs(responsive.actualScale-opening(responsive)) < .01, 'responsive image did not reopen at its opening size');
  });
});

test('lifting one of two fingers leaves no stale diagram drag', async () => {
  await withPage(375, async (page, cdp) => {
    await open(page, 'container');
    const opened = await state(page);
    await touch(cdp, 'touchStart', [{id:1,x:147,y:450}]);
    await touch(cdp, 'touchStart', [{id:1,x:147,y:450},{id:2,x:227,y:450}]);
    await touch(cdp, 'touchMove', [{id:1,x:107,y:450},{id:2,x:267,y:450}]);
    const zoomed = await state(page);
    assert.ok(zoomed.scale >= opened.scale * 1.9);
    await touch(cdp, 'touchEnd', [{id:2,x:267,y:450}]);
    await touch(cdp, 'touchMove', [{id:2,x:267,y:390}]);
    const remaining = await state(page);
    assert.equal(remaining.scale, zoomed.scale);
    assert.ok(Math.abs(remaining.x-zoomed.x) < 1 && Math.abs(remaining.y-zoomed.y) < 1);
    await touch(cdp, 'touchEnd', []);
    await page.evaluate(() => scrollTo(0,0));
    await scrollWithFinger(cdp);
    assert.ok((await state(page)).scroll >= 50);
  });
});

test('desktop normal wheel, mouse drag, buttons and arrow keys preserve their behavior', async () => {
  await withPage(1137, async page => {
    await open(page, 'container');
    const before = await state(page);
    await page.mouse.move(550,600);
    await page.mouse.wheel({deltaY:120});
    await delay(120);
    const scrolled = await state(page);
    assert.ok(scrolled.scroll > before.scroll);
    assert.equal(scrolled.scale, before.scale);
    await page.evaluate(() => scrollTo(0,0));
    await clickAction(page, 'original');
    const beforeDrag = await state(page);
    await page.mouse.move(550,500);
    await page.mouse.down();
    await page.mouse.move(450,400,{steps:5});
    await page.mouse.up();
    const dragged = await state(page);
    assert.ok(Math.abs(dragged.x-beforeDrag.x) > 50 || Math.abs(dragged.y-beforeDrag.y) > 50);
    await page.focus('section:not([hidden]) .diagram-viewport');
    await page.keyboard.press('ArrowRight');
    const keyed = await state(page);
    assert.ok(keyed.x < dragged.x, 'arrow key did not move diagram');
    await clickAction(page, 'in');
    assert.ok((await state(page)).scale > keyed.scale);
    const beforeWheelZoom = await state(page);
    await page.mouse.move(550,500);
    await page.keyboard.down('Control');
    await page.mouse.wheel({deltaY:-100});
    await page.keyboard.up('Control');
    await delay(100);
    const wheelZoomed = await state(page);
    assert.ok(wheelZoomed.scale > beforeWheelZoom.scale);
    assert.equal(wheelZoomed.pageScale, 1);
    await clickAction(page, 'fit');
    assert.ok((await state(page)).scale > 0);
  });
});

test('older component case switching and data-flow hosts use the shared reading controls', async () => {
  await withPage(375, async page => {
    await page.goto(base + encodeURIComponent('복잡성-실제결과.html'), {waitUntil:'networkidle0'});
    await page.waitForFunction(() => document.getElementById('drawing').naturalWidth === 1894);
    await unfoldAll(page);
    await page.click('[data-case="count-49"]');
    await page.waitForFunction(() => document.getElementById('drawing').naturalWidth === 2640);
    await settle(page);
    const changed = await state(page);
    assert.equal(changed.naturalWidth, 2640);
    assert.ok(Math.abs(changed.actualScale-opening(changed)) < .01);
    await clickAction(page, 'fit');
    assert.ok((await state(page)).scale < .1);
    await clickAction(page, 'original');
    assert.ok(Math.abs((await state(page)).scale-1) < .01);
    await page.goto(base + encodeURIComponent('레이어-4-자동생성.html'), {waitUntil:'networkidle0'});
    await settle(page);
    await unfoldAll(page);
    const hosts = await page.evaluate(() => [...document.querySelectorAll('.diagram-viewer')].map(viewer => {
      const image = viewer.querySelector('img');
      const reading = viewer.querySelector('[data-viewer-action="original"]');
      const viewport = viewer.querySelector('.diagram-viewport');
      return {
        scale:image.getBoundingClientRect().width/image.naturalWidth,
        naturalWidth:image.naturalWidth, naturalHeight:image.naturalHeight, frameWidth:viewport.clientWidth, frameHeight:viewport.clientHeight, pageFlow:viewport.classList.contains('diagram-page-flow'),
        visible:reading.getBoundingClientRect().width > 0,
        name:reading.getAttribute('aria-label'),
      };
    }));
    assert.equal(hosts.length, 4);
    for (const host of hosts) {
      assert.ok(Math.abs(host.scale-opening(host)) < .01, 'host opens at ' + opening(host) + ', got ' + host.scale);
      assert.equal(host.visible, true);
      assert.equal(host.name, '읽기 크기');
    }
  });
});
