// 허브 홈(프로젝트 현황) 행동 시험. 시험용 저장소로 허브 서버를 띄워 GET /api/projects를 부르고, Chrome(cdp.cjs)으로 홈을 본다.
// 쓰는 법: node --test skills/browser-explain/scripts/hub-home.test.mjs   (Chrome 위치는 CHROME 환경 변수)
// 약속(시험이 부르는 이름):
//   GET /api/projects → { projects: [ { id, summary, last, resting, counts: { doing, todo, done, cancelled }, doing: [ { name, moved } ] } | { id, broken: true } ] }
//     - every folder in data/projects/ with at least one tasks/<work>/task.md. A project without work items is left out.
//       A work item's state is the `state:` line of its task.md front matter (todo, doing, done, cancelled); its name is the first `# ` heading.
//       If any task.md in a project has no readable state, the project is { id, broken: true }, last in the list. There is no board.json.
//     - last, moved는 밀리초 시각(없으면 null). 작업의 moved는 그 작업 폴더의 task.md, layers.md, log.md 수정 시각 중 가장 늦은 것(다른 파일은 보지 않는다). last는 그 프로젝트 작업들의 moved 중 가장 늦은 것.
//     - resting: last가 없거나 지금보다 14일(14*24시간)을 넘게 전이면 true.
//     - doing: 진행 중 작업을 moved 늦은 순으로 최대 3개. summary: product.md 머리말의 summary(없으면 null).
//     - projects 순서: last 늦은 순, 깨진 보드는 맨 끝.
//   홈 화면: [aria-label="프로젝트 현황"] 영역. 구역 제목 "하고 있는 프로젝트 N개", "쉬는 프로젝트 N개"(쉬는 것이 없으면 그 구역 없음).
//     카드마다 article 하나, 첫 제목(h2나 h3)이 프로젝트 이름. 깨진 보드 카드는 하고 있는 구역 끝에 "보드를 읽지 못했습니다".
//     카드를 누르면 #보드/<프로젝트>. 날짜는 오늘이면 HH:MM, 그 전은 MM-DD.
//   위 막대: header 안. 제목 "Hstack 허브"는 링크 하나(a, 누르면 홈). 홈에 있으면 aria-current="page". 집 아이콘 같은 따로 된 홈 버튼은 없다.
//     제목 뒤 경로는 글자뿐이다(누를 수 있는 것이 아니다). 위 막대의 바탕은 칠해져 있다(투명하지 않다).
//   빈 홈: "아직 프로젝트가 없습니다."
//   현황을 처음 못 받으면홈 영역 안에 상태 덩어리: 제목 "프로젝트 현황을 불러오지 못했습니다"와 [다시 시도].
//     - 서버에 닿지 않음(응답 없이 실패, 502, 503, 504, 10초 안에 답 없음): 설명 "맥에서 허브 서버가 켜져 있는지 확인해 주세요."와 그림(svg) 하나.
//     - 서버 오류(그 밖의 5xx, 200인데 형식이 틀린 본문): 설명 "잠시 뒤 다시 시도해 주세요.", 그림 없음.
//     - 개발자용 원인(상태 번호, Error, HTTP)은 화면에 없다. [다시 시도]는 페이지를 새로 고치지 않고 현황만 다시 읽는다.
//     - 이미 카드가 보이면 다시 읽기에 실패해도 카드를 그대로 둔다.
//     - 덩어리는 홈 영역 가로 가운데, 폭 480px 이하, 그림 48px. 단추는 마우스에서 높이 36px 안팎, 손가락에서 44px 이상.
//   보드를 고를 때(카드, 서랍) 보드 주소에 닿지 않거나 서버 오류면 iframe을 만들지 않고 본문에 같은 덩어리: 제목 "작업 보드를 불러오지 못했습니다".
//     이미 보이는 보드를 서랍에서 다시 고를 때는 hub-screen.test.mjs가 본다.
//     [다시 시도]는 새로 고침 없이 다시 확인하고 되면 iframe으로 연다. 확인 답이 오기 전에 다른 곳으로 옮겼으면 그 답은 화면을 바꾸지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync, copyFileSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const require = createRequire(import.meta.url);
const { launch } = require('./cdp.cjs');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const hub = join(import.meta.dirname, 'hub.mjs');
const root = mkdtempSync(join(tmpdir(), 'hub-home-root-'));
const stateDir = mkdtempSync(join(tmpdir(), 'hub-home-state-'));

const NOW = Date.now();
const MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const write = (rel, body, at) => { const f = join(root, rel); mkdirSync(join(f, '..'), { recursive: true }); writeFileSync(f, body); if (at) utimesSync(f, new Date(at), new Date(at)); return f; };
// a work item is its task.md (state in the front matter, name in the first heading)
const taskBoard = (project, tasks) => { for (const [name, folder, state] of tasks) write(`data/projects/${project}/tasks/${folder}/task.md`, `---\nstate: ${state}\n---\n\n# ${name}\n`, NOW - 60 * DAY); };
const product = (project, summary) => write(`data/projects/${project}/product.md`, `---\nsummary: "${summary}"\n---\n\n# ${project}\n`);
// touches a file's time; task.md keeps its content (state and name), other files get a heading
const file = (project, folder, name, at) => { const f = join(root, `data/projects/${project}/tasks/${folder}/${name}`); if (name === 'task.md') { utimesSync(f, new Date(at), new Date(at)); return f; } return write(`data/projects/${project}/tasks/${folder}/${name}`, `# ${name}\n`, at); };

// 가람: 하고 있음. 진행 중 넷, 후보, 완료, 취소 하나씩
taskBoard('가람', [['오늘 움직인 작업', 'd1', 'doing'], ['이틀 전 작업', 'd2', 'doing'], ['닷새 전 작업', 'd3', 'doing'], ['스무날 전 작업', 'd4', 'doing'], ['후보 작업', 't1', 'todo'], ['끝난 작업', 'e1', 'done'], ['취소 작업', 'c1', 'cancelled']]);
product('가람', '가람 프로젝트의 한 줄 설명');
const todayAt = Math.max(NOW - MIN, new Date(new Date(NOW).setHours(0, 0, 30)).getTime());
file('가람', 'd1', 'task.md', todayAt);
file('가람', 'd2', 'task.md', NOW - 30 * DAY); file('가람', 'd2', 'log.md', NOW - 2 * DAY);        // 세 파일 중 가장 늦은 것
file('가람', 'd3', 'task.md', NOW - 5 * DAY); file('가람', 'd3', '보고.md', NOW - MIN);            // 세 파일 밖은 보지 않는다
file('가람', 'd4', 'task.md', NOW - 20 * DAY); file('가람', 'd4', 'layers.md', NOW - 20 * DAY);
file('가람', 't1', 'task.md', NOW - 40 * DAY); file('가람', 'e1', 'task.md', NOW - 40 * DAY); file('가람', 'c1', 'task.md', NOW - 40 * DAY);
// 나래: 14일 바로 안쪽이라 아직 하고 있음. summary 없음
taskBoard('나래', [['나래 작업', 'n1', 'doing']]);
file('나래', 'n1', 'log.md', NOW - (14 * DAY - HOUR));
// 다솜: 14일을 넘어 쉬는 중
taskBoard('다솜', [['다솜 작업', 's1', 'doing']]);
product('다솜', '다솜 설명');
file('다솜', 's1', 'task.md', NOW - (14 * DAY + HOUR));
// 빠지는 것: 작업이 없는 프로젝트(product.md만)
product('제품만', '작업이 아직 없다');
// 깨짐: state를 읽을 수 없는 task.md가 있다
write('data/projects/깨짐/tasks/b1/task.md', '# 상태 없는 작업\n', NOW - MIN);
// 화면이 부르는 공통 CSS와 보드 화면(카드를 누르면 연다)
mkdirSync(join(root, 'skills/browser-explain/assets'), { recursive: true });
copyFileSync(join(import.meta.dirname, '../assets/explain.css'), join(root, 'skills/browser-explain/assets/explain.css'));
// 허브와 보드가 함께 읽는 실패 표시 module. 허브 화면이 import하므로 시험 저장소에도 둔다(아직 없으면 건너뛰어 실패 시험이 그 사실을 드러낸다)
const stateJs = join(import.meta.dirname, '../assets/state.js');
if (existsSync(stateJs)) copyFileSync(stateJs, join(root, 'skills/browser-explain/assets/state.js'));
write('skills/browser-explain/board/index.html', '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>보드</title></head><body>보드</body></html>');

let server, base, port, browser;
const start = () => new Promise((resolve, reject) => {
  server = spawn(process.execPath, [hub], { env: { ...process.env, PORT: '0', HSTACK_HUB_ROOT: root, HSTACK_RECORDS: join(root, 'data/projects'), HSTACK_HUB_STATE: join(stateDir, 'seen.json') } });
  let out = '';
  server.stdout.on('data', d => { out += d; const m = out.match(/http:\/\/127\.0\.0\.1:(\d+)\//); if (m) { port = Number(m[1]); base = `http://127.0.0.1:${port}`; resolve(); } });
  server.on('exit', code => reject(new Error(`hub exited ${code}: ${out}`)));
  setTimeout(() => reject(new Error(`no address line: ${out}`)), 10000);
});
test.before(async () => { await start(); browser = await launch({ executablePath: CHROME }); });
test.after(async () => {
  await browser?.close();
  server.removeAllListeners('exit'); server.kill();
  rmSync(root, { recursive: true, force: true }); rmSync(stateDir, { recursive: true, force: true });
});

const projects = async () => { const r = await fetch(`${base}/api/projects`); assert.equal(r.status, 200, await r.clone().text()); return (await r.json()).projects; };
const pad = n => String(n).padStart(2, '0');
const clock = t => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const monthDay = t => { const d = new Date(t); return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const near = (actual, expected, what) => assert.ok(Math.abs(actual - expected) < 2000, `${what}: ${actual} vs ${expected}`);

// ---- 서버 ----

test('projects with work items are listed, most recently worked first, with a broken board last', async () => {
  const ps = await projects();
  assert.deepEqual(ps.map(p => p.id), ['가람', '나래', '다솜', '깨짐']);
  assert.deepEqual(ps.at(-1), { id: '깨짐', broken: true });
});

test('a project carries its summary, state counts, and when it was last worked on', async () => {
  const [가람, 나래] = await projects();
  assert.equal(가람.summary, '가람 프로젝트의 한 줄 설명');
  assert.deepEqual(가람.counts, { doing: 4, todo: 1, done: 1, cancelled: 1 });
  near(가람.last, todayAt, 'last is the latest of its tasks');
  assert.equal(나래.summary, null, 'no product.md means no summary');
});

test('in-progress tasks are the three most recently moved, where moved is the latest of task.md, layers.md and log.md', async () => {
  const [가람] = await projects();
  assert.deepEqual(가람.doing.map(t => t.name), ['오늘 움직인 작업', '이틀 전 작업', '닷새 전 작업']);
  near(가람.doing[1].moved, NOW - 2 * DAY, 'log.md newer than task.md wins');
  near(가람.doing[2].moved, NOW - 5 * DAY, 'files outside the three are ignored');
});

test('a project is resting once more than 14 days have passed since its last work', async () => {
  const ps = await projects();
  const by = Object.fromEntries(ps.map(p => [p.id, p]));
  assert.equal(by['가람'].resting, false);
  assert.equal(by['나래'].resting, false, '14 days minus an hour is still active');
  assert.equal(by['다솜'].resting, true, '14 days plus an hour is resting');
});

// ---- 화면 ----

const sleep = ms => new Promise(r => setTimeout(r, ms));
const open = async (hash = '', width = 1440) => {
  const p = await browser.newPage();
  await p.setViewport({ width, height: 900 });
  await p.goto(`${base}/${hash}`);
  return p;
};
const TOOLS = `
  const vis = el => !!el && el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const home = () => document.querySelector('[aria-label="프로젝트 현황"]');
  const cards = () => [...(home()?.querySelectorAll('article') ?? [])].filter(vis);
  const card = name => cards().find(a => a.querySelector('h2, h3')?.textContent.trim() === name);
  const text = el => el.innerText.replace(/\\s+/g, ' ').trim();
  const named = re => [...document.querySelectorAll('button, a, [role=button]')].filter(vis).find(el => new RegExp(re).test((el.getAttribute('aria-label') || el.textContent).trim()));
  const homeButton = () => [...document.querySelectorAll('header a')].find(a => a.textContent.trim() === 'Hstack 허브');
  const frame = () => [...document.querySelectorAll('main iframe')].find(vis);
  const framePath = () => { const f = frame(); if (!f) return null; const u = new URL(f.src, location.href); return decodeURIComponent(u.pathname) + decodeURIComponent(u.search); };
`;
const run = (p, body) => p.evaluate(new Function(`${TOOLS}; ${body}`));
const until = async (p, body, timeout = 5000, what = body) => {
  const end = Date.now() + timeout;
  for (;;) {
    const v = await run(p, body).catch(() => undefined);
    if (v) return v;
    if (Date.now() > end) assert.fail(`기다렸지만 되지 않았다: ${what}`);
    await sleep(150);
  }
};

test('the home shows working projects and resting projects as cards, a broken board says so', async () => {
  const p = await open();
  await until(p, 'return cards().length === 4', 5000, '카드 넷');
  const r = await run(p, `const heads = [...home().querySelectorAll('h2, h3')].map(h => h.textContent.trim());
    const section = name => card(name).closest('section')?.querySelector('h2, h3')?.textContent.trim();
    return { heads, 가람: section('가람'), 깨짐: section('깨짐'), 다솜: section('다솜'), broken: text(card('깨짐')), order: cards().map(a => a.querySelector('h2, h3').textContent.trim()) };`);
  assert.ok(r.heads.includes('하고 있는 프로젝트 3개'), r.heads.join(' / '));
  assert.ok(r.heads.includes('쉬는 프로젝트 1개'), r.heads.join(' / '));
  assert.equal(r.가람, '하고 있는 프로젝트 3개');
  assert.equal(r.깨짐, '하고 있는 프로젝트 3개');
  assert.equal(r.다솜, '쉬는 프로젝트 1개');
  assert.deepEqual(r.order, ['가람', '나래', '깨짐', '다솜']);
  assert.match(r.broken, /보드를 읽지 못했습니다/);
  await p.close();
});

test('a card shows its summary, state counts, and three in-progress tasks with their dates', async () => {
  const p = await open();
  await until(p, 'return !!card("가람")', 5000, '가람 카드');
  const t = await run(p, 'return text(card("가람"))');
  assert.match(t, /가람 프로젝트의 한 줄 설명/);
  for (const s of ['진행 중 4', '후보 1', '완료 1', '취소 1']) assert.match(t, new RegExp(s), s);
  assert.match(t, new RegExp(`${clock(todayAt)} ?오늘 움직인 작업|오늘 움직인 작업 ?${clock(todayAt)}`), 'today shows the time');
  assert.match(t, new RegExp(`${monthDay(NOW - 2 * DAY)} ?이틀 전 작업|이틀 전 작업 ?${monthDay(NOW - 2 * DAY)}`), 'earlier days show month-day');
  assert.match(t, /닷새 전 작업/);
  assert.doesNotMatch(t, /스무날 전 작업/, 'only three in-progress tasks');
  assert.doesNotMatch(t, /외 \d|개 더|일째/, 'no "more" text and no stalled tag');
  const 나래 = await run(p, 'return text(card("나래"))');
  assert.doesNotMatch(나래, /null|undefined/, 'a missing summary leaves the line empty');
  await p.close();
});

test('clicking a card opens that project board, and one back returns to the home', async () => {
  const p = await open();
  await until(p, 'return !!card("가람")', 5000, '가람 카드');
  await run(p, 'card("가람").click()');
  await until(p, `return decodeURIComponent(location.hash.slice(1)) === '보드/가람' && framePath() === '/skills/browser-explain/board/?p=가람'`, 5000, '가람 보드');
  await run(p, 'history.back()');
  await until(p, 'return location.hash.length <= 1 && cards().length === 4', 5000, '뒤로 가기 한 번에 홈');
  await p.close();
});

test('the title in the top bar is the way home: it brings any view back, marks the home as current, and there is no separate home icon', async () => {
  const p = await open('#' + encodeURIComponent('보드/가람'));
  await until(p, 'return !!frame()', 5000, '보드가 열린다');
  const bar = await run(p, `const h = document.querySelector('header');
    return { title: !!homeButton(), current: homeButton()?.getAttribute('aria-current'), icon: !!h.querySelector('[aria-label="홈"]'),
      path: /가람/.test(h.innerText) && /작업 보드/.test(h.innerText),
      pathLinks: [...h.querySelectorAll('a, button')].filter(el => el !== homeButton() && /가람|작업 보드/.test(el.textContent)).length,
      bg: getComputedStyle(h).backgroundColor };`);
  assert.equal(bar.title, true, 'the title "Hstack 허브" is a link');
  assert.notEqual(bar.current, 'page');
  assert.equal(bar.icon, false, 'no separate home button');
  assert.equal(bar.path, true, 'the path after the title says where we are');
  assert.equal(bar.pathLinks, 0, 'the path is text, not links');
  assert.ok(!/rgba\(0, 0, 0, 0\)|transparent/.test(bar.bg), `top bar has its own background, got ${bar.bg}`);
  await run(p, 'homeButton().click()');
  await until(p, 'return cards().length === 4 && homeButton().getAttribute("aria-current") === "page"', 5000, '홈과 현재 표시');
  await run(p, 'history.back()');
  await until(p, `return decodeURIComponent(location.hash.slice(1)) === '보드/가람'`, 5000, '뒤로 가기로 보드');
  await p.close();
});

test('the home asks for the overview once when entered, not every ten seconds', async () => {
  const p = await open();
  let calls = 0;
  p.connection.on(m => { if (m.sessionId === p.sessionId && m.method === 'Network.requestWillBeSent' && m.params.request.url.includes('/api/projects')) calls++; });
  await p.reload();
  await until(p, 'return cards().length === 4', 5000, '카드');
  await sleep(11000);
  assert.equal(calls, 1, `/api/projects called ${calls} times`);
  await p.close();
});

// ---- 현황을 처음 못 받았을 때 ----
// 실패는 Chrome DevTools Fetch 가로채기로 만든다. mode(): 'refuse'(연결 거절), 'hold'(답하지 않음), 숫자(그 상태로 빈 본문), 'bad'(200인데 깨진 JSON), null(그대로 보냄)
const intercept = async (p, mode, urlPattern = '*/api/projects*') => {
  const state = { mode, paused: 0, held: [], methods: [] };
  await p.send('Fetch.enable', { patterns: [{ urlPattern }] });
  p.connection.on(m => {
    if (m.sessionId !== p.sessionId || m.method !== 'Fetch.requestPaused') return;
    state.paused++;
    state.methods.push(m.params.request.method);
    const id = m.params.requestId, k = state.mode;
    if (k === 'hold') state.held.push(id);
    const done = k === null ? p.send('Fetch.continueRequest', { requestId: id })
      : k === 'refuse' ? p.send('Fetch.failRequest', { requestId: id, errorReason: 'ConnectionRefused' })
      : k === 'hold' ? Promise.resolve()
      : k === 'bad' ? p.send('Fetch.fulfillRequest', { requestId: id, responseCode: 200, responseHeaders: [{ name: 'content-type', value: 'application/json' }], body: Buffer.from('{ 깨진').toString('base64') })
      : p.send('Fetch.fulfillRequest', { requestId: id, responseCode: k, body: '' });
    done.catch(() => {});
  });
  return state;
};
const openFailing = async (mode, width = 1440) => {
  const p = await browser.newPage();
  await p.setViewport({ width, height: 900 });
  const state = await intercept(p, mode);
  await p.goto(`${base}/`);
  return { p, state };
};
const BLOCK = `
  const homeText = () => text(home());
  const failed = () => /프로젝트 현황을 불러오지 못했습니다/.test(homeText());
  const picture = () => [...home().querySelectorAll('svg, img')].filter(vis);
`;
const look = (p, body) => run(p, `${BLOCK}; ${body}`);
const UNREACHABLE = '맥에서 허브 서버가 켜져 있는지 확인해 주세요.';
const SERVER = '잠시 뒤 다시 시도해 주세요.';
const noDeveloperCause = t => {
  assert.doesNotMatch(t, /\b[1-5]\d\d\b|HTTP|Error|error|읽지 못했/, `개발자용 원인이 보인다: ${t}`);
};

test('when the hub server cannot be reached the home shows a blankslate with a picture, the reachability hint and retry', async () => {
  for (const mode of ['refuse', 502, 503, 504]) {
    const { p } = await openFailing(mode);
    await until(p, `${BLOCK}; return failed()`, 5000, `${mode}: 실패 덩어리`);
    const r = await look(p, 'return { t: homeText(), pics: picture().length, retry: !!named("^다시 시도$"), cards: cards().length }');
    assert.ok(r.t.includes(UNREACHABLE), `${mode}: ${r.t}`);
    assert.ok(!r.t.includes(SERVER), `${mode}: server hint must not show`);
    assert.equal(r.pics, 1, `${mode}: one picture in the wide home slot`);
    assert.equal(r.retry, true, `${mode}: retry button`);
    assert.equal(r.cards, 0);
    noDeveloperCause(r.t);
    await p.close();
  }
});

test('when the server answers with an error the home shows the server hint without a picture', async () => {
  for (const mode of [500, 'bad']) {
    const { p } = await openFailing(mode);
    await until(p, `${BLOCK}; return failed()`, 5000, `${mode}: 실패 덩어리`);
    const r = await look(p, 'return { t: homeText(), pics: picture().length, retry: !!named("^다시 시도$") }');
    assert.ok(r.t.includes(SERVER), `${mode}: ${r.t}`);
    assert.ok(!r.t.includes(UNREACHABLE), `${mode}: reachability hint must not show`);
    assert.equal(r.pics, 0, `${mode}: no picture for a server error`);
    assert.equal(r.retry, true);
    noDeveloperCause(r.t);
    await p.close();
  }
});

test('a request with no answer for ten seconds counts as unreachable, not sooner', async () => {
  // 시각은 [다시 시도]를 누른 때부터 잰다. 첫 불러오기를 붙잡으면 goto가 네트워크가 빌 때까지 돌아오지 않아 기준이 흐려진다
  const { p, state } = await openFailing('refuse');
  await until(p, `${BLOCK}; return failed()`, 5000, '첫 실패 덩어리');
  state.mode = 'hold';
  const before = state.paused;
  await run(p, 'named("^다시 시도$").click()');
  const clicked = Date.now();
  for (const end = clicked + 5000; state.paused === before; await sleep(50)) if (Date.now() > end) assert.fail('다시 시도가 현황을 다시 읽지 않았다');
  await sleep(Math.max(0, clicked + 8000 - Date.now()));
  assert.equal(await look(p, 'return failed()'), false, 'no failure before ten seconds');
  await until(p, `${BLOCK}; return failed()`, 6000, '10초 뒤 실패 덩어리');
  const after = Date.now() - clicked;
  assert.ok(after >= 9500, `unreachable after ${after}ms`);
  assert.ok((await look(p, 'return homeText()')).includes(UNREACHABLE));
  await p.send('Fetch.disable').catch(() => {});
  await p.close();
});

test('retry reads the overview again without reloading the page and the cards appear', async () => {
  const { p, state } = await openFailing('refuse');
  await until(p, `${BLOCK}; return failed()`, 5000, '실패 덩어리');
  await run(p, 'window.__samePage = true');
  state.mode = null;
  await run(p, 'named("^다시 시도$").click()');
  await until(p, 'return cards().length === 4', 5000, '다시 시도하면 카드');
  assert.equal(await run(p, 'return window.__samePage === true'), true, 'the page was not reloaded');
  assert.equal(await look(p, 'return failed()'), false);
  await p.close();
});

test('cards already on screen stay when reading the overview again fails', async () => {
  const { p, state } = await openFailing(null);
  await until(p, 'return cards().length === 4', 5000, '카드');
  state.mode = 'refuse';
  const before = state.paused;
  await run(p, 'homeButton().click()');                       // 홈에서 홈 제목을 다시 누르면 현황을 다시 읽는다
  for (const end = Date.now() + 5000; state.paused === before; await sleep(100)) if (Date.now() > end) assert.fail('홈 제목을 눌러도 현황을 다시 읽지 않았다');
  await sleep(800);
  const r = await look(p, 'return { cards: cards().length, failed: failed() }');
  assert.equal(r.cards, 4, 'cards are not replaced');
  assert.equal(r.failed, false, 'no failure block over the cards');
  await p.close();
});

// ---- 보드를 고를 때 보드 주소에 닿지 않으면 ----
const BOARD_URL = '*/skills/browser-explain/board/*';
const BOARD_BLOCK = `
  const bodyText = () => text(document.querySelector('main'));
  const boardFailed = () => /작업 보드를 불러오지 못했습니다/.test(bodyText());
  const bodyPictures = () => [...document.querySelector('main').querySelectorAll('svg, img')].filter(vis);
`;
const lookBoard = (p, body) => run(p, `${BOARD_BLOCK}; ${body}`);
const openHome = async () => {
  const p = await browser.newPage();
  await p.setViewport({ width: 1440, height: 900 });
  await p.goto(`${base}/`);
  await until(p, 'return cards().length === 4', 5000, '카드');
  return p;
};

test('picking a board while the hub server cannot be reached shows a blankslate in the body instead of a frame', async () => {
  for (const mode of ['refuse', 502]) {
    const p = await openHome();
    await intercept(p, mode, BOARD_URL);
    await run(p, 'card("가람").click()');
    await until(p, `${BOARD_BLOCK}; return boardFailed()`, 5000, `${mode}: 보드 실패 덩어리`);
    const r = await lookBoard(p, 'return { t: bodyText(), frame: !!document.querySelector("main iframe"), pics: bodyPictures().length, retry: !!named("^다시 시도$"), hash: decodeURIComponent(location.hash.slice(1)) }');
    assert.equal(r.frame, false, `${mode}: no frame, so no browser error page`);
    assert.ok(r.t.includes(UNREACHABLE), `${mode}: ${r.t}`);
    assert.equal(r.pics, 1, `${mode}: plug picture`);
    assert.equal(r.retry, true);
    assert.equal(r.hash, '보드/가람', `${mode}: the address still names the board`);
    noDeveloperCause(r.t);
    await p.close();
  }
});

test('picking a board while the server answers with an error shows the server hint without a picture', async () => {
  const p = await openHome();
  await intercept(p, 500, BOARD_URL);
  await run(p, 'card("가람").click()');
  await until(p, `${BOARD_BLOCK}; return boardFailed()`, 5000, '보드 실패 덩어리');
  const r = await lookBoard(p, 'return { t: bodyText(), frame: !!document.querySelector("main iframe"), pics: bodyPictures().length, retry: !!named("^다시 시도$") }');
  assert.equal(r.frame, false);
  assert.ok(r.t.includes(SERVER), r.t);
  assert.equal(r.pics, 0);
  assert.equal(r.retry, true);
  noDeveloperCause(r.t);
  await p.close();
});

test('retry on the board blankslate opens the board in the frame without reloading the page', async () => {
  const p = await openHome();
  const state = await intercept(p, 'refuse', BOARD_URL);
  await run(p, 'card("가람").click()');
  await until(p, `${BOARD_BLOCK}; return boardFailed()`, 5000, '보드 실패 덩어리');
  await run(p, 'window.__samePage = true');
  state.mode = null;
  await run(p, 'named("^다시 시도$").click()');
  await until(p, `return framePath() === '/skills/browser-explain/board/?p=가람'`, 5000, '다시 시도하면 보드 iframe');
  assert.equal(await run(p, 'return window.__samePage === true'), true, 'the page was not reloaded');
  assert.equal(await lookBoard(p, 'return boardFailed()'), false);
  await p.close();
});

test('a late answer about a board does not cover where the user went meanwhile', async () => {
  const p = await openHome();
  const state = await intercept(p, 'hold', BOARD_URL);
  await run(p, 'card("가람").click()');
  for (const end = Date.now() + 5000; !state.held.length; await sleep(50)) if (Date.now() > end) assert.fail('보드 주소를 확인하지 않았다');
  await run(p, 'homeButton().click()');
  await until(p, 'return location.hash.length <= 1 && cards().length === 4', 5000, '홈으로 옮김');
  for (const id of state.held) await p.send('Fetch.failRequest', { requestId: id, errorReason: 'ConnectionRefused' }).catch(() => {});
  await sleep(1000);
  const r = await lookBoard(p, 'return { cards: cards().length, failed: boardFailed(), frame: !!document.querySelector("main iframe") }');
  assert.deepEqual(r, { cards: 4, failed: false, frame: false }, 'the home stays as it is');
  await p.send('Fetch.disable').catch(() => {});
  await p.close();
});

test('the blankslate sits centred in the home, at most 480px wide with a 48px picture, and retry fits the input method', async () => {
  for (const width of [1440, 820, 390]) {
    const { p } = await openFailing('refuse', width);
    await until(p, `${BLOCK}; return failed()`, 5000, `${width}: 실패 덩어리`);
    const m = await look(p, `const area = home().getBoundingClientRect();
      let block = named("^다시 시도$");                    // 덩어리: 단추에서 올라가 그림과 제목을 함께 품는 가장 작은 요소
      while (!(block.contains(picture()[0]) && /프로젝트 현황을 불러오지 못했습니다/.test(block.textContent))) block = block.parentElement;
      const b = block.getBoundingClientRect(), pic = picture()[0].getBoundingClientRect(), btn = named("^다시 시도$").getBoundingClientRect();
      return { areaMid: area.left + area.width / 2, blockMid: b.left + b.width / 2, blockW: b.width, pic: [pic.width, pic.height], btnH: btn.height, page: document.documentElement.scrollWidth };`);
    assert.ok(Math.abs(m.areaMid - m.blockMid) <= 2, `${width}: centred, ${m.blockMid} vs ${m.areaMid}`);
    assert.ok(m.blockW <= 480, `${width}: block ${m.blockW}px wide`);
    assert.deepEqual(m.pic.map(Math.round), [48, 48], `${width}: picture ${m.pic}`);
    assert.ok(m.btnH >= 32 && m.btnH <= 40, `${width}: mouse button ${m.btnH}px tall`);
    assert.ok(m.page <= width, `${width}: no sideways scroll (${m.page}px)`);
    await p.close();
  }
  const { p } = await openFailing('refuse', 390);
  await p.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await p.reload();
  await until(p, `${BLOCK}; return failed()`, 5000, '손가락: 실패 덩어리');
  assert.equal(await run(p, 'return matchMedia("(pointer: coarse)").matches'), true, 'touch emulation gives a coarse pointer');
  const h = await run(p, 'return named("^다시 시도$").getBoundingClientRect().height');
  assert.ok(h >= 44, `finger button ${h}px tall`);
  await p.close();
});
test('at phone width cards stack in one column without sideways scroll, and dark mode keeps the card edge', async () => {
  const p = await open('', 390);
  await until(p, 'return cards().length === 4', 5000, '카드');
  const m = await run(p, 'return { page: document.documentElement.scrollWidth, lefts: [...new Set(cards().map(a => Math.round(a.getBoundingClientRect().left)))] };');
  assert.ok(m.page <= 390, `page ${m.page}px wide`);
  assert.equal(m.lefts.length, 1, `one column, lefts ${m.lefts}`);
  await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
  const d = await run(p, 'return { bg: getComputedStyle(document.body).backgroundColor, edge: getComputedStyle(card("가람")).borderTopColor, width: getComputedStyle(card("가람")).borderTopWidth };');
  assert.equal(d.bg, 'rgb(11, 12, 12)');
  assert.equal(d.edge, 'rgb(53, 58, 61)', 'card edge is --rule in dark');
  assert.equal(d.width, '1px');
  await p.close();
});
