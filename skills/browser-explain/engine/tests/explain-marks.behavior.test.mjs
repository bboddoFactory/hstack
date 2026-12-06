// Marks on the picture (hstack-diagram DESIGN.md "그림 위 표시", user's choice A2 on 2026-11-18):
// - description: a short line under a box's name, in every kind (C4 and component used to call it responsibility).
// - undecided: "<reason>" puts a yellow "미정" pill on the element and its reason right under it. Every kind, boxes and lines.
// - change badges ("새로" etc.) exist in every kind; on a box they straddle the top edge on the right, "미정" on the left.
// Checked from what a reader sees: visible text and its position, read in Chrome.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';
import { sandbox, run } from './helpers/component.mjs';
import { settings as dataFlowBase } from './fixtures/l4-cases.mjs';

const fixtures = resolve(import.meta.dirname, 'fixtures');
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const R = { box: '처리 주체를 아직 고르지 않았다', line: '재시도 횟수를 아직 정하지 않았다', col: '형식을 아직 정하지 않았다' };

async function render(input) {
  let out;
  await sandbox(async (dir, temp) => {
    const i = join(dir, 'in.json'), o = join(dir, 'out.svg');
    await writeFile(i, JSON.stringify(input));
    out = await run(i, o, temp);
    out.svg = out.code === 0 ? await readFile(o, 'utf8') : null;
  });
  return out;
}

// Visible <text> boxes (outside <defs>), joined per text element.
async function texts(svg) {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(`<!doctype html><html><body style="margin:0">${svg}</body></html>`);
    // component boxes write their name and description as HTML inside foreignObject
    return await page.evaluate(() => [...document.querySelectorAll('svg text, svg foreignObject h3, svg foreignObject p, svg foreignObject .label, svg foreignObject .pill, svg foreignObject .why')].filter(t => !t.closest('defs')).map(t => {
      const b = t.getBoundingClientRect();
      return { s: t.textContent.replace(/\s+/g, ' ').trim(), x: b.x, y: b.y, w: b.width, h: b.height, cx: b.x + b.width / 2, cy: b.y + b.height / 2 };
    }).filter(t => t.w > 0));
  } finally { await browser.close(); }
}
const find = (ts, s) => ts.filter(t => t.s.includes(s));
const one = (ts, s) => { const f = find(ts, s); assert.ok(f.length, `no visible text "${s}"`); return f[0]; };
// the "미정" pill text nearest to an anchor
const nearest = (ts, s, a) => find(ts, s).filter(t => t.s === s).sort((p, q) => Math.hypot(p.cx - a.cx, p.cy - a.cy) - Math.hypot(q.cx - a.cx, q.cy - a.cy))[0];

function boxMarked(ts, name, reason) {
  const n = one(ts, name), badge = nearest(ts, '미정', n), why = one(ts, reason);
  assert.ok(badge, `no 미정 badge near ${name}`);
  assert.ok(badge.cy < n.y, `미정 badge of ${name} is not above the name (on the top edge)`);
  assert.ok(badge.cx < n.cx, `미정 badge of ${name} is not on the left`);
  assert.ok(Math.hypot(badge.cx - n.cx, badge.cy - n.cy) < 260, `미정 badge is far from ${name}`);
  assert.ok(why.y >= n.y + n.h - 1, `reason of ${name} is not under the name`);
  return { n, badge };
}
function lineMarked(ts, label, reason) {
  const l = one(ts, label), badge = nearest(ts, '미정', l), why = one(ts, reason);
  assert.ok(badge && Math.abs(badge.cy - l.cy) < 6, `미정 badge of "${label}" is not on the label's line`);
  assert.ok(badge.cx < l.x, `미정 badge of "${label}" is not before the label`);
  assert.ok(why.y >= l.y + l.h - 1, `reason of "${label}" is not under the label`);
}
function changeRightOfUndecided(ts, name) {
  const { n, badge } = boxMarked(ts, name, R.box);
  const neu = nearest(ts, '새로', n);
  assert.ok(neu, `no 새로 badge near ${name}`);
  assert.ok(Math.abs(neu.cy - badge.cy) < 3, `새로 and 미정 of ${name} are not on the same top edge`);
  assert.ok(neu.cx > n.cx && badge.cx < n.cx, `새로 is not on the right / 미정 not on the left of ${name}`);
}

const CASES = {
  sequence: () => ({ diagram: 'sequence', title: '주문',
    participants: [{ id: 'a', name: '요청자', description: '주문을 넣는 사람' },
      { id: 'b', name: '처리자', description: '주문을 저장한다', undecided: R.box, change: 'new' }],
    messages: [{ from: 'a', to: 'b', label: '주문 요청', undecided: R.line }, { kind: 'return', from: 'b', to: 'a', label: '접수' }] }),
  flowchart: () => ({ diagram: 'flowchart', title: '주문',
    steps: [{ id: 's', kind: 'start', name: '시작' },
      { id: 't', kind: 'task', name: '처리자', description: '주문을 저장한다', undecided: R.box, change: 'new' },
      { id: 'e', kind: 'end', name: '끝' }],
    edges: [{ from: 's', to: 't', label: '주문 요청', undecided: R.line }, { from: 't', to: 'e' }] }),
  erd: () => ({ diagram: 'erd', title: '주문',
    tables: [{ id: 'users', name: 'users', description: '주문을 넣는 사람', columns: [{ name: 'id', keys: ['PK'] }] },
      { id: 'orders', name: '처리자', description: '주문을 저장한다', undecided: R.box, change: 'new',
        columns: [{ name: 'user_id', keys: ['FK'], nullable: false }, { name: 'memo', type: 'text', undecided: R.col }] }],
    relations: [{ from: { table: 'orders', column: 'user_id', count: '0..*' }, to: { table: 'users', column: 'id', count: '1' }, label: '주문 요청', undecided: R.line }] }),
  container: () => ({ diagram: 'container', title: '주문', boundary: { id: 'b', name: '주문 시스템' },
    nodes: [{ id: 'u', role: 'person', name: '요청자', description: ['주문을 넣는 사람'] },
      { id: 'a', role: 'app', name: '처리자', technology: 'Node.js', description: ['주문을 저장한다'], undecided: R.box, change: 'new' },
      { id: 's', role: 'store', name: '저장소', description: ['보관한다'] }],
    edges: [{ from: 'u', to: 'a', label: '주문 요청', undecided: R.line }, { from: 'a', to: 's', label: '저장' }] }),
  'system-context': () => ({ diagram: 'system-context', title: '주문', boundary: { id: 'b', name: '주문 영역' },
    nodes: [{ id: 'u', role: 'person', name: '요청자', description: ['주문을 넣는 사람'] },
      { id: 'a', role: 'system', name: '처리자', description: ['주문을 저장한다'], undecided: R.box, change: 'new' }],
    edges: [{ from: 'u', to: 'a', label: '주문 요청', undecided: R.line }] }),
  'state-machine': () => ({ diagram: 'state-machine', title: '주문', initial: 'a',
    states: [{ id: 'a', name: '요청자', description: '주문을 넣는 사람' },
      { id: 'b', name: '처리자', description: '주문을 저장한다', undecided: R.box, change: 'new' }],
    transitions: [{ from: 'a', to: 'b', event: '주문 요청', undecided: R.line }, { from: 'b', to: 'a', event: '접수' }] }),
  'data-flow': () => {
    const d = JSON.parse(JSON.stringify(dataFlowBase));
    const p = d.nodes.find(n => n.role === 'process');
    p.name = '처리자'; Object.assign(p, { description: '주문을 저장한다', undecided: R.box, change: 'new' });
    d.edges[0].label = '주문 요청'; d.edges[0].undecided = R.line;
    return d;
  },
  component: async () => {
    const d = JSON.parse((await readFile(join(fixtures, 'macmic.json'), 'utf8')).replaceAll('·', ','));
    const c = d.nodes.find(n => n.id === 'controller');
    c.name = '처리자'; Object.assign(c, { description: ['주문을 저장한다'], undecided: R.box, change: 'new' });
    d.edges[0].label = '주문 요청'; d.edges[0].undecided = R.line;
    return d;
  },
};

for (const [kind, make] of Object.entries(CASES)) {
  test(`${kind}: description, 미정 on a box and a line, 새로 beside 미정`, async () => {
    const r = await render(await make());
    assert.equal(r.code, 0, `engine refused: ${r.stdout}${r.stderr}`);
    const ts = await texts(r.svg);
    const desc = one(ts, '주문을 저장한다'), name = one(ts, '처리자');
    assert.ok(desc.y >= name.y + name.h - 1 && Math.abs(desc.cx - name.cx) < 40, 'description is not right under the name');
    changeRightOfUndecided(ts, '처리자');
    lineMarked(ts, '주문 요청', R.line);
    if (kind === 'erd') one(ts, R.col);
  });

  test(`${kind}: without undecided there is no 미정`, async () => {
    const strip = o => JSON.parse(JSON.stringify(o, (k, v) => k === 'undecided' ? undefined : v));
    const r = await render(strip(await make()));
    assert.equal(r.code, 0, r.stdout + r.stderr);
    assert.deepEqual(find(await texts(r.svg), '미정').filter(t => t.s === '미정'), []);
  });

  test(`${kind}: undecided without a reason is refused`, async () => {
    for (const bad of [true, '', '   ']) {
      const input = await make();
      const json = JSON.stringify(input).replace(`"undecided":"${R.box}"`, `"undecided":${JSON.stringify(bad)}`);
      const r = await render(JSON.parse(json));
      assert.notEqual(r.code, 0, `undecided ${JSON.stringify(bad)} was accepted`);
      assert.match(r.stdout + r.stderr, /undecided/);
    }
  });
}

test('responsibility is no longer accepted; the error points to description', async () => {
  const input = CASES.container();
  for (const n of input.nodes) { n.responsibility = n.description; delete n.description; }
  const r = await render(input);
  assert.notEqual(r.code, 0);
  assert.match(r.stdout + r.stderr, /description/);
});
