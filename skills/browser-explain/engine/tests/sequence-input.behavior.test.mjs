// Sequence input extension (task 시퀀스-입력-확장). The agent must be able to say every sequence scene it draws,
// and anything the engine does not draw is refused with its path instead of silently disappearing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { clean, json, run, sandbox } from './helpers/component.mjs';

const fixture = resolve(import.meta.dirname, 'fixtures/sequence-macmic.json');
const base = async () => JSON.parse(await readFile(fixture, 'utf8'));

async function draw(input, extra = []) {
  let out;
  await sandbox(async (dir, temp) => {
    const source = join(dir, 'in.json'), output = join(dir, 'out.svg');
    await writeFile(source, JSON.stringify(input));
    const result = await run(source, output, temp, extra);
    out = { result, svg: result.code === 0 ? await readFile(output, 'utf8') : null };
    await clean(temp);
  });
  return out;
}

// Layer 0: unknown fields are refused, the same way C4 input is.
test('unknown sequence fields are refused with their path, not dropped', async () => {
  const cases = [
    [i => { i.notes = 'x'; }, 'input.notes'],
    [i => { i.participants[1].color = 'red'; }, 'participants[1].color'],
    [i => { i.messages[0].note = '설명'; }, 'messages[0].note'],
    [i => { i.messages[4].branches[0].weight = 2; }, 'messages[4].branches[0].weight'],
    [i => { i.messages[4].branches[1].messages[0].style = 'bold'; }, 'messages[4].branches[1].messages[0].style'],
  ];
  for (const [change, target] of cases) {
    const input = await base(); change(input);
    const { result } = await draw(input);
    assert.notEqual(result.code, 0, target);
    const body = json(result);
    assert.equal(body.error.code, 'INVALID_INPUT', target);
    assert.equal(body.error.target, target);
  }
});

// ---- Layer 1: five fragments (alt, opt, loop, par, break), nested up to three deep, with a legend that says
// what each used fragment means (the user does not read UML operators by heart).
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

async function look(svg) {
  let out;
  await sandbox(async dir => {
    const file = join(dir, 'look.svg');
    await writeFile(file, svg);
    const browser = await puppeteer.launch({
      executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      headless: true, userDataDir: join(dir, 'audit'),
    });
    try {
      const page = await browser.newPage();
      await page.goto(pathToFileURL(file).href);
      out = await page.evaluate(async () => {
        await document.fonts.ready;
        const box = el => { const { x, y, width, height } = el.getBBox(); return { x, y, w: width, h: height }; };
        const all = sel => [...document.querySelectorAll(sel)];
        return {
          fragments: all('rect[data-fragment-path]').map(el => ({ path: el.getAttribute('data-fragment-path'), kind: el.getAttribute('data-fragment-kind'), box: box(el) })),
          tags: all('[data-fragment-tag]').map(el => ({ path: el.getAttribute('data-fragment-tag'), text: el.textContent.trim(), box: box(el) })),
          conditions: all('[data-branch-condition]').map(el => ({ condition: el.getAttribute('data-branch-condition'), path: el.getAttribute('data-branch-path'), text: el.textContent.trim(), box: box(el) })),
          labels: all('[data-message-label]').map(el => ({ path: el.getAttribute('data-message-label'), box: box(el) })),
          selfLoops: all('path[data-message-path]').filter(el => el.getAttribute('data-from') === el.getAttribute('data-to')).map(el => ({ path: el.getAttribute('data-message-path'), box: box(el) })),
          width: document.documentElement.viewBox.baseVal.width,
          messages: all('path[data-message-path]').map(el => ({ path: el.getAttribute('data-message-path'), box: box(el) })),
          centers: Object.fromEntries(all('[data-participant-id]').map(el => { const b = box(el); return [el.getAttribute('data-participant-id'), b.x + b.w / 2]; })),
          legend: (document.querySelector('[data-legend]')?.textContent || '').replace(/\s+/g, ' '),
        };
      });
    } finally { await browser.close(); }
  });
  return out;
}

// A design-time MacMic scene: retry loop around the transcription with success/timeout inside, an optional save,
// a break when all retries fail, and two things done at once.
const scene = () => ({
  diagram: 'sequence', title: '녹음 종료와 전사 (설계 중)',
  participants: [
    { id: 'user', name: '사용자' }, { id: 'app', name: 'AppDelegate' }, { id: 'ctrl', name: 'DictationController' },
    { id: 'trans', name: '전사 서버' }, { id: 'store', name: '전사 기록 저장소' },
  ],
  messages: [
    { from: 'user', to: 'app', label: '녹음 종료 단축키' },
    { from: 'app', to: 'ctrl', label: '녹음 종료 요청' },
    { kind: 'loop', branches: [{ condition: '최대 3번', messages: [
      { from: 'ctrl', to: 'trans', label: '녹음 파일 전사 요청' },
      { kind: 'alt', branches: [
        { condition: '성공', messages: [{ kind: 'return', from: 'trans', to: 'ctrl', label: '전사문' }] },
        { condition: '시간 초과', messages: [{ kind: 'return', from: 'trans', to: 'ctrl', label: '오류' }] },
      ] },
    ] }] },
    { kind: 'opt', branches: [{ condition: '전사 성공', messages: [{ from: 'ctrl', to: 'store', label: '전사문 저장' }] }] },
    { kind: 'break', branches: [{ condition: '3번 모두 실패', messages: [{ from: 'ctrl', to: 'app', label: '실패 알림' }] }] },
    { kind: 'par', branches: [
      { messages: [{ from: 'ctrl', to: 'app', label: '대기 상태 알림' }] },
      { messages: [{ from: 'ctrl', to: 'ctrl', label: '임시 파일 정리' }] },
    ] },
  ],
});
const MEANING = { alt: '조건별 대안', opt: '조건이 맞을 때만', loop: '반복', par: '동시에', break: '조건이면 나머지 건너뜀' };

test('five fragment kinds draw as UML frames, nested frames sit inside their parent, and only used kinds are explained', async () => {
  const { result, svg } = await draw(scene());
  assert.equal(result.code, 0, result.stdout + result.stderr);
  const d = await look(svg);
  const byPath = Object.fromEntries(d.fragments.map(f => [f.path, f]));
  assert.deepEqual(d.fragments.map(f => [f.path, f.kind]).sort(), [
    ['messages[2]', 'loop'], ['messages[2].branches[0].messages[1]', 'alt'],
    ['messages[3]', 'opt'], ['messages[4]', 'break'], ['messages[5]', 'par'],
  ].sort());
  for (const f of d.fragments) assert.equal(d.tags.find(t => t.path === f.path)?.text, f.kind, `tag of ${f.path}`);
  assert.deepEqual(d.conditions.map(c => c.condition), ['최대 3번', '성공', '시간 초과', '전사 성공', '3번 모두 실패']);
  for (const c of d.conditions) assert.equal(c.text.replace(/\s+/g, ''), `[${c.condition}]`.replace(/\s+/g, ''));

  // Nested alt is inside the loop on every side.
  const outer = byPath['messages[2]'].box, inner = byPath['messages[2].branches[0].messages[1]'].box;
  assert.ok(inner.x > outer.x && inner.y > outer.y && inner.x + inner.w < outer.x + outer.w && inner.y + inner.h < outer.y + outer.h, 'alt inside loop');
  // A frame spans the participants it involves, not the whole drawing: the opt between ctrl and store starts right of app.
  const opt = byPath['messages[3]'].box;
  assert.ok(opt.x > d.centers.app && opt.x < d.centers.ctrl && opt.x + opt.w > d.centers.store, 'opt spans ctrl..store only');
  // Every message of a fragment is drawn inside it.
  for (const m of d.messages) for (const f of d.fragments) if (m.path.startsWith(f.path + '.')) {
    assert.ok(m.box.y > f.box.y && m.box.y < f.box.y + f.box.h, `${m.path} inside ${f.path}`);
  }
  // Legend: each used kind with its plain meaning.
  for (const [kind, meaning] of Object.entries(MEANING)) assert.ok(d.legend.includes(kind) && d.legend.includes(meaning), `legend ${kind}: ${d.legend}`);
});

test('the legend lists only fragment kinds the drawing uses', async () => {
  const { result, svg } = await draw(await base());
  assert.equal(result.code, 0, result.stderr);
  const d = await look(svg);
  assert.ok(d.legend.includes('alt') && d.legend.includes(MEANING.alt));
  for (const kind of ['opt', 'loop', 'par', 'break']) assert.ok(!d.legend.includes(MEANING[kind]), `${kind} not used`);
});

test('fragment input mistakes are refused with their path', async () => {
  const cases = [
    [i => { i.messages[3].branches.push({ condition: '또', messages: [] }); }, 'messages[3].branches'],          // opt takes one branch
    [i => { i.messages[5].branches.pop(); }, 'messages[5].branches'],                                            // par needs two
    [i => { delete i.messages[2].branches[0].messages[1].branches[0].condition; }, 'messages[2].branches[0].messages[1].branches[0].condition'], // alt needs conditions
    [i => { i.messages[2].kind = 'critical'; }, 'messages[2].kind'],
    [i => { // four deep
      const deep = d => ({ kind: 'opt', branches: [{ condition: '깊이', messages: [d] }] });
      i.messages.push(deep(deep(deep(deep({ from: 'ctrl', to: 'app', label: '너무 깊음' })))));
    }, 'messages[6].branches[0].messages[0].branches[0].messages[0].branches[0].messages[0]'],
  ];
  for (const [change, target] of cases) {
    const input = scene(); change(input);
    const { result } = await draw(input);
    assert.notEqual(result.code, 0, target);
    assert.equal(json(result).error.code, 'INVALID_INPUT', target);
    assert.equal(json(result).error.target, target);
  }
});

// Layout as in the chosen mockup (2-A): the first branch's [condition] sits on the tag's row right after the tag,
// a self call's label sits right of its loop (not across its own lifeline). The legend is no longer drawn in the
// picture (legend-defs test), so its row layout is the viewer's job.
test('fragment conditions sit beside the tag, self-call labels clear their lifeline', async () => {
  const { result, svg } = await draw(scene());
  assert.equal(result.code, 0, result.stderr);
  const d = await look(svg);
  for (const f of d.fragments) {
    const tag = d.tags.find(t => t.path === f.path).box;
    const first = d.conditions.find(c => c.path === `${f.path}.branches[0]`);
    if (!first) continue;
    assert.ok(Math.abs((first.box.y + first.box.h / 2) - (tag.y + tag.h / 2)) < 8, `${f.path}: condition on the tag row`);
    assert.ok(first.box.x > tag.x + tag.w && first.box.x < tag.x + tag.w + 40, `${f.path}: condition right after the tag`);
  }
  for (const loop of d.selfLoops) {
    const label = d.labels.find(l => l.path === loop.path).box;
    assert.ok(label.x >= loop.box.x + loop.box.w - 1, `${loop.path}: label right of its loop`);
  }
});

// ---- Layer 2: asynchronous messages and participant kinds drawn like C4 (person as a figure).
const kinds = () => {
  const i = scene();
  Object.assign(i.participants[0], { role: 'person' });
  Object.assign(i.participants[3], { role: 'external' });
  Object.assign(i.participants[4], { role: 'store' });
  i.messages[3].branches[0].messages[0].kind = 'async';           // ctrl -> store: save without waiting
  return i;
};

async function heads(svg) {
  let out;
  await sandbox(async dir => {
    const file = join(dir, 'h.svg');
    await writeFile(file, svg);
    const browser = await puppeteer.launch({
      executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      headless: true, userDataDir: join(dir, 'audit'),
    });
    try {
      const page = await browser.newPage();
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]);
      await page.goto(pathToFileURL(file).href);
      out = await page.evaluate(() => {
        const all = sel => [...document.querySelectorAll(sel)];
        const paint = (el, k) => { const v = el?.getAttribute(k) ?? null; const m = v && v.match(/^var\((--[\w-]+)\)$/); return m ? getComputedStyle(el).getPropertyValue(m[1]).trim() : v; };   // a colour role reads as its light value
        const markerOf = el => document.getElementById((el.getAttribute('marker-end') || '').replace(/^url\(#|\)$/g, ''));
        return {
          participants: all('[data-participant-id]').map(g => ({
            id: g.getAttribute('data-participant-id'),
            rects: [...g.querySelectorAll('rect')].map(r => paint(r, 'fill')),
            ellipses: g.querySelectorAll('ellipse').length, circles: g.querySelectorAll('circle').length,
            text: g.textContent.replace(/\s+/g, ' ').trim(),
          })),
          lifelines: all('path[data-lifeline]').map(p => ({ id: p.getAttribute('data-lifeline'), top: p.getBBox().y })),
          messages: all('path[data-message-path]').map(p => {
            const m = markerOf(p)?.querySelector('path');
            return { path: p.getAttribute('data-message-path'), stroke: paint(p, 'stroke'), dash: p.getAttribute('stroke-dasharray'), headFill: paint(m, 'fill') };
          }),
          legend: (document.querySelector('[data-legend]')?.textContent || '').replace(/\s+/g, ' '),
        };
      });
    } finally { await browser.close(); }
  });
  return out;
}

test('participant kinds look like C4: white app box, grey external, cylinder store, a figure for a person', async () => {
  const { result, svg } = await draw(kinds());
  assert.equal(result.code, 0, result.stdout + result.stderr);
  const d = await heads(svg);
  const p = Object.fromEntries(d.participants.map(x => [x.id, x]));
  assert.ok(p.user.circles >= 1 && p.user.rects.length === 0, 'person is a figure, not a box');
  assert.ok(p.user.text.includes('사용자'));
  assert.deepEqual(p.app.rects, ['#fff'], 'app (default role) is a white box');
  assert.ok(p.app.text.includes('앱') && p.app.text.includes('AppDelegate'), 'kind word above the name');
  assert.deepEqual(p.trans.rects, ['#edf1f5'], 'external is grey');
  assert.ok(p.trans.text.includes('외부 시스템'));
  assert.ok(p.store.ellipses >= 1 && p.store.text.includes('저장소'), 'store is a cylinder');
  // Lifelines start on one line whatever the head shape.
  const tops = new Set(d.lifelines.map(l => Math.round(l.top)));
  assert.equal(d.lifelines.length, 5); assert.equal(tops.size, 1, `lifeline tops ${[...tops]}`);
});

test('an async message has an open arrowhead, and the legend explains each message kind used in plain words', async () => {
  const { result, svg } = await draw(kinds());
  assert.equal(result.code, 0, result.stderr);
  const d = await heads(svg);
  const async = d.messages.find(m => m.path === 'messages[3].branches[0].messages[0]');
  assert.equal(async.headFill, 'none', 'open arrowhead');
  assert.equal(async.stroke, '#718095'); assert.ok(!async.dash, 'solid like a call');
  const call = d.messages.find(m => m.path === 'messages[0]');
  assert.notEqual(call.headFill, 'none', 'a call keeps the filled head');
  for (const words of ['호출', '응답을 기다림', '반환', '돌려줌', '비동기 호출', '보내고 기다리지 않음', '원통은 데이터 저장소'])
    assert.ok(d.legend.includes(words), `legend has ${words}: ${d.legend}`);
  // Without async or store, those entries stay out.
  const plain = await draw(scene());
  const q = await heads(plain.svg);
  assert.ok(!q.legend.includes('비동기') && !q.legend.includes('원통'), q.legend);
});

test('unknown participant roles and message kinds are refused with their path', async () => {
  for (const [change, target] of [
    [i => { i.participants[2].role = 'queue'; }, 'participants[2].role'],
    [i => { i.messages[0].kind = 'signal'; }, 'messages[0].kind'],
  ]) {
    const input = kinds(); change(input);
    const { result } = await draw(input);
    assert.equal(json(result).error.code, 'INVALID_INPUT'); assert.equal(json(result).error.target, target);
  }
});

// Head content is centred in boxes stretched to a common height, and a legend entry shows its name and its
// meaning as two different texts (name in body ink, meaning in the secondary colour), like the fragment legend.
test('head text is centred in its box and legend names are set apart from their meanings', async () => {
  const { result, svg } = await draw(kinds());
  assert.equal(result.code, 0, result.stderr);
  let out;
  await sandbox(async dir => {
    const file = join(dir, 'c.svg'); await writeFile(file, svg);
    const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: join(dir, 'a') });
    try {
      const page = await browser.newPage(); await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]); await page.goto(pathToFileURL(file).href);
      out = await page.evaluate(() => {
        const paint = (el, k) => { const v = el?.getAttribute(k) ?? null; const m = v && v.match(/^var\((--[\w-]+)\)$/); return m ? getComputedStyle(el).getPropertyValue(m[1]).trim() : v; };
        const heads = ['app', 'trans'].map(id => {
          const g = document.querySelector(`[data-participant-id="${id}"]`);
          const r = g.querySelector('rect').getBBox();
          const t = [...g.querySelectorAll('text')].map(x => x.getBBox());
          const top = Math.min(...t.map(b => b.y)), bottom = Math.max(...t.map(b => b.y + b.height));
          return { id, box: r.y + r.height / 2, text: (top + bottom) / 2 };
        });
        const texts = [...document.querySelectorAll('[data-legend] text')].map(t => ({ s: t.textContent.trim(), fill: paint(t, 'fill') }));
        return { heads, texts };
      });
    } finally { await browser.close(); }
  });
  for (const h of out.heads) assert.ok(Math.abs(h.box - h.text) < 6, `${h.id} text centred: box ${h.box} text ${h.text}`);
  const name = out.texts.find(t => t.s === '호출'), meaning = out.texts.find(t => t.s === '응답을 기다림');
  assert.ok(name && meaning, JSON.stringify(out.texts));
  assert.notEqual(name.fill, meaning.fill, 'name and meaning look different');
});

// ---- Layer 3: change marks for design-time drawings. Green #2e7d4f means new/changed (blue stays "core").
const GREEN = '#2e7d4f';
const changes = () => {
  const i = kinds();
  i.participants[4].change = 'new';                                            // the store is new
  i.messages[3].branches[0].messages[0].change = 'new';                         // saving to it is new
  i.messages[2].branches[0].messages[0].change = 'changed';                     // the request now retries
  i.messages.splice(2, 0, { from: 'ctrl', to: 'app', label: '처리 중 상태 알림', change: 'removed' });
  return i;
};

async function marks(svg) {
  let out;
  await sandbox(async dir => {
    const file = join(dir, 'm.svg'); await writeFile(file, svg);
    const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: join(dir, 'a') });
    try {
      const page = await browser.newPage(); await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]); await page.goto(pathToFileURL(file).href);
      out = await page.evaluate(async () => {
        await document.fonts.ready;
        const paint = (el, k) => { const v = el?.getAttribute(k) ?? null; const m = v && v.match(/^var\((--[\w-]+)\)$/); return m ? getComputedStyle(el).getPropertyValue(m[1]).trim() : v; };
        const box = el => { const { x, y, width, height } = el.getBBox(); return { x, y, w: width, h: height }; };
        const all = sel => [...document.querySelectorAll(sel)];
        const markerOf = el => document.getElementById((el.getAttribute('marker-end') || '').replace(/^url\(#|\)$/g, ''));
        return {
          badges: all('[data-change-badge]').map(g => ({ target: g.getAttribute('data-change-badge'), text: g.textContent.trim(), fill: paint(g.querySelector('rect'), 'fill'), box: box(g) })),
          heads: Object.fromEntries(all('[data-participant-id]').map(g => [g.getAttribute('data-participant-id'), { strokes: [...g.querySelectorAll('rect,path,ellipse')].map(e => paint(e, 'stroke')), opacity: g.getAttribute('opacity') }])),
          messages: Object.fromEntries(all('path[data-message-path]').map(p => [p.getAttribute('data-message-path'), {
            stroke: paint(p, 'stroke'), dash: p.getAttribute('stroke-dasharray'), opacity: p.getAttribute('opacity') ?? p.parentElement.getAttribute('opacity'),
            head: paint(markerOf(p)?.querySelector('path'), markerOf(p)?.querySelector('path')?.getAttribute('fill') === 'none' ? 'stroke' : 'fill'),
          }])),
          labels: all('[data-message-label]').map(t => ({ path: t.getAttribute('data-message-label'), deco: t.getAttribute('text-decoration'), box: box(t) })),
          lines: all('path[data-message-path]').map(p => ({ path: p.getAttribute('data-message-path'), self: p.getAttribute('data-from') === p.getAttribute('data-to'), box: box(p) })),
          names: all('[data-participant-id] text').map(box),
          legend: (document.querySelector('[data-legend]')?.textContent || '').replace(/\s+/g, ' '),
        };
      });
    } finally { await browser.close(); }
  });
  return out;
}

test('new, changed and removed are marked with one green and word badges, and explained in the legend', async () => {
  const { result, svg } = await draw(changes());
  assert.equal(result.code, 0, result.stdout + result.stderr);
  const d = await marks(svg);
  const badge = t => d.badges.find(b => b.target === t);
  // Participant: new store gets a green outline and a green "새로" badge.
  assert.ok(d.heads.store.strokes.includes(GREEN), 'new store outlined green');
  assert.equal(badge('participants[4]').text, '새로'); assert.equal(badge('participants[4]').fill, GREEN);
  // New message: green line, green head, green badge.
  const newMsg = 'messages[4].branches[0].messages[0]';
  assert.equal(d.messages[newMsg].stroke, GREEN); assert.equal(d.messages[newMsg].head, GREEN);
  assert.equal(badge(newMsg).text, '새로');
  // Changed message: line unchanged, green "바뀜" badge only.
  const changed = 'messages[3].branches[0].messages[0]';
  assert.equal(d.messages[changed].stroke, '#718095');
  assert.equal(badge(changed).text, '바뀜'); assert.equal(badge(changed).fill, GREEN);
  // Removed message: faded, short dashes, struck-through label, grey-outlined "없어짐" badge (not green).
  const removed = 'messages[2]';
  assert.equal(Number(d.messages[removed].opacity), 0.45);
  assert.equal(d.messages[removed].dash, null, 'a removed call keeps its solid line (decision 2026-11-15)');
  assert.equal(d.labels.find(l => l.path === removed).deco, 'line-through');
  assert.equal(badge(removed).text, '없어짐'); assert.notEqual(badge(removed).fill, GREEN);
  // Untouched things carry no badge and no green.
  assert.equal(d.badges.length, 4);
  assert.ok(!d.heads.app.strokes.includes(GREEN));
  // Badges do not cover any label, name or other badge.
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const b of d.badges) {
    for (const l of d.labels) assert.ok(!hit(b.box, l.box), `badge ${b.target} over label ${l.path}`);
    for (const o of d.badges) if (o !== b) assert.ok(!hit(b.box, o.box), `badges ${b.target}/${o.target}`);
  }
  // A message badge sits above its own line and within the span of its arrow (never over the arrowhead).
  for (const b of d.badges.filter(b => b.target.startsWith('messages'))) {
    const line = d.lines.find(l => l.path === b.target);
    if (line.self) continue;
    assert.ok(b.box.y + b.box.h <= line.box.y - 2, `${b.target}: badge above its line`);
    assert.ok(b.box.x >= line.box.x && b.box.x + b.box.w <= line.box.x + line.box.w - 10, `${b.target}: badge within the arrow span`);
  }
  for (const words of ['새로', '바뀜', '없어짐']) assert.ok(d.legend.includes(words), `legend ${words}: ${d.legend}`);
  // Without change marks the legend says nothing about them.
  const plain = await marks((await draw(kinds())).svg);
  assert.ok(!plain.legend.includes('새로') && plain.badges.length === 0);
});

test('change marks are refused on fragments and with unknown values', async () => {
  for (const [change, target] of [
    [i => { i.messages[2].change = 'moved'; }, 'messages[2].change'],
    [i => { i.messages[3].change = 'new'; }, 'messages[3].change'],          // a fragment
    [i => { i.participants[0].change = 'gone'; }, 'participants[0].change'],
  ]) {
    const input = changes(); change(input);
    const { result } = await draw(input);
    assert.equal(json(result).error.code, 'INVALID_INPUT', target); assert.equal(json(result).error.target, target);
  }
});

// ---- Layer 4: notes and refs, items of a message list. `over` names the participants they sit on.
const extras = () => {
  const i = changes();
  i.messages.unshift({ kind: 'ref', over: ['user', 'app', 'ctrl'], label: '녹음 시작 흐름' });
  // inside the loop, after the request: a note on the transcription server alone
  i.messages[4].branches[0].messages.splice(1, 0, { kind: 'note', over: ['trans'], text: '전사 서버는 60초 뒤 시간 초과로 응답한다' });
  // at the end, a note across two participants
  i.messages.push({ kind: 'note', over: ['app', 'ctrl'], text: '두 알림은 같은 화면에 겹쳐 보이지 않는다' });
  return i;
};

async function notes(svg) {
  let out;
  await sandbox(async dir => {
    const file = join(dir, 'n.svg'); await writeFile(file, svg);
    const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, userDataDir: join(dir, 'a') });
    try {
      const page = await browser.newPage(); await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]); await page.goto(pathToFileURL(file).href);
      out = await page.evaluate(async () => {
        await document.fonts.ready;
        const paint = (el, k) => { const v = el?.getAttribute(k) ?? null; const m = v && v.match(/^var\((--[\w-]+)\)$/); return m ? getComputedStyle(el).getPropertyValue(m[1]).trim() : v; };
        const box = el => { const { x, y, width, height } = el.getBBox(); return { x, y, w: width, h: height }; };
        const all = sel => [...document.querySelectorAll(sel)];
        const centers = Object.fromEntries(all('path[data-lifeline]').map(p => [p.getAttribute('data-lifeline'), box(p).x]));
        return {
          centers,
          notes: all('[data-note-path]').map(g => ({ path: g.getAttribute('data-note-path'), text: g.textContent.replace(/\s+/g, ''), box: box(g) })),
          refs: all('[data-ref-path]').map(g => ({ path: g.getAttribute('data-ref-path'), text: g.textContent.replace(/\s+/g, ''), box: box(g) })),
          messages: all('path[data-message-path]').map(p => ({ path: p.getAttribute('data-message-path'), y: box(p).y })),
          fragments: all('rect[data-fragment-path]').map(r => ({ path: r.getAttribute('data-fragment-path'), box: box(r) })),
          labels: all('[data-message-label]').map(box),
          legend: (document.querySelector('[data-legend]')?.textContent || '').replace(/\s+/g, ' '),
        };
      });
    } finally { await browser.close(); }
  });
  return out;
}

test('notes and refs are drawn where they stand in the message order, over the participants they name', async () => {
  const { result, svg } = await draw(extras());
  assert.equal(result.code, 0, result.stdout + result.stderr);
  const d = await notes(svg);
  const ref = d.refs.find(r => r.path === 'messages[0]');
  assert.ok(ref && ref.text.includes('ref') && ref.text.includes('녹음시작흐름'), JSON.stringify(d.refs));
  assert.ok(ref.box.x < d.centers.user && ref.box.x + ref.box.w > d.centers.ctrl && ref.box.x + ref.box.w < d.centers.trans, 'ref covers user..ctrl only');
  assert.ok(ref.box.y + ref.box.h < Math.min(...d.messages.map(m => m.y)), 'ref comes before the first message');

  const one = d.notes.find(n => n.path === 'messages[4].branches[0].messages[1]');
  assert.ok(one && one.text.includes('60초'), JSON.stringify(d.notes));
  assert.ok(one.box.x > d.centers.trans - 1, 'a note on one participant sits right of its lifeline');
  const loop = d.fragments.find(f => f.path === 'messages[4]').box;
  assert.ok(one.box.y > loop.y && one.box.y + one.box.h < loop.y + loop.h && one.box.x + one.box.w < loop.x + loop.w, 'the note stays inside its loop');
  const request = d.messages.find(m => m.path === 'messages[4].branches[0].messages[0]').y;
  const answer = d.messages.find(m => m.path === 'messages[4].branches[0].messages[2].branches[0].messages[0]').y;
  assert.ok(one.box.y > request && one.box.y + one.box.h < answer, 'between the request and the answers');

  const two = d.notes.find(n => n.path === `messages[${extras().messages.length - 1}]`);
  assert.ok(two.box.x < d.centers.app && two.box.x + two.box.w > d.centers.ctrl, 'a note on two participants spans them');
  assert.ok(two.box.y > Math.max(...d.messages.map(m => m.y)), 'last');
  const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const n of [...d.notes, ...d.refs]) for (const l of d.labels) assert.ok(!hit(n.box, l), `${n.path} over a message label`);
  for (const words of ['메모', '설명 덧붙임', 'ref', '다른 시퀀스 그림을 이 상자로 대신함']) assert.ok(d.legend.includes(words), `legend ${words}: ${d.legend}`);
  const plain = await notes((await draw(changes())).svg);
  assert.ok(!plain.legend.includes('메모') && !plain.legend.includes('대신함'), plain.legend);
});

test('note and ref input mistakes are refused with their path', async () => {
  for (const [change, target] of [
    [i => { i.messages[0].over = []; }, 'messages[0].over'],
    [i => { i.messages[0].over = ['user', 'ghost']; }, 'messages[0].over[1]'],
    [i => { i.messages[0].label = ''; }, 'messages[0].label'],
    [i => { i.messages[0].change = 'new'; }, 'messages[0].change'],
    [i => { const n = i.messages.at(-1); delete n.text; }, `messages[${extras().messages.length - 1}].text`],
  ]) {
    const input = extras(); change(input);
    const { result } = await draw(input);
    assert.equal(json(result).error.code, 'INVALID_INPUT', target); assert.equal(json(result).error.target, target);
  }
});

// ---- Review-3: empty branches of one-branch fragments and par are refused (they drew empty frames);
// an empty alt branch stays allowed ("otherwise nothing happens"). Lines break between words, as in C4.
test('empty opt/loop/break branches and empty par branches are refused; an empty alt branch is fine', async () => {
  for (const [change, target] of [
    [i => { i.messages[3].branches[0].messages = []; }, 'messages[3].branches[0].messages'],   // opt
    [i => { i.messages[4].branches[0].messages = []; }, 'messages[4].branches[0].messages'],   // break
    [i => { i.messages[5].branches[1].messages = []; }, 'messages[5].branches[1].messages'],   // par
  ]) {
    const input = scene(); change(input);
    const { result } = await draw(input);
    assert.equal(json(result).error.code, 'INVALID_INPUT', target); assert.equal(json(result).error.target, target);
  }
  const ok = scene(); ok.messages[2].branches[0].messages[1].branches[1].messages = [];
  assert.equal((await draw(ok)).result.code, 0, 'empty alt branch allowed');
});

test('long Korean text breaks between words, never inside one', async () => {
  const input = scene();
  const label = '임시 파일과 녹음 버퍼를 모두 정리하고 상태를 초기화한 뒤 대기 화면으로 돌아간다';
  input.messages[5].branches[1].messages[0].label = label;
  const { result, svg } = await draw(input);
  assert.equal(result.code, 0, result.stderr);
  const path = 'messages[5].branches[1].messages[0]';
  const text = svg.match(new RegExp(`<text[^>]*data-message-label="${path.replace(/[[\]]/g, '\\$&')}"[^>]*>([\\s\\S]*?)</text>`))[1];
  const lines = [...text.matchAll(/<tspan[^>]*>([^<]*)<\/tspan>/g)].map(m => m[1].trim());
  assert.ok(lines.length >= 2, `wrapped: ${lines}`);
  assert.equal(lines.join(' '), label, `lines break at spaces: ${JSON.stringify(lines)}`);
});
