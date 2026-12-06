import {erdDom} from './erd-dom.mjs';
import {layoutErd} from './erd-layout.mjs';
import {domTools} from './c4-dom.mjs';
import {badgeTools} from './badge-dom.mjs';
import {colors, pinLight} from './colors.mjs';

const source = String(erdDom);
const call = (page, method, arg) => page.evaluate((src, name, value) => (0, eval)(`(${src})`)()[name](value), source, method, {...arg, badgeSource: String(badgeTools)});

async function assertFont(page, font, selector) {
  const session = await page.createCDPSession();
  try {
    await session.send('DOM.enable'); await session.send('CSS.enable');
    const {root} = await session.send('DOM.getDocument', {depth: -1});
    const {nodeIds} = await session.send('DOM.querySelectorAll', {nodeId: root.nodeId, selector});
    for (const nodeId of nodeIds) {
      const {fonts} = await session.send('CSS.getPlatformFontsForNode', {nodeId});
      if (!fonts.length || fonts.some(f => f.familyName.toLowerCase() !== font.toLowerCase())) throw Object.assign(new Error(`글꼴을 사용할 수 없습니다: ${font}`), {code: 'FONT_UNAVAILABLE', stage: 'font', target: selector, unchecked: ['최종 SVG', '저장']});
    }
  } finally { await session.detach(); }
}

function scoreLayout(geo) {
  const segments = route => route.points.slice(1).map((b,i) => [route.points[i], b]);
  const paths = [...geo.routes.map(r => ({ids: [r.id], segments: segments(r)})), ...geo.trunks.map(t => ({ids: t.relations, segments: segments(t)}))];
  let crossings = 0, length = 0, bends = 0;
  for (const path of [...geo.routes, ...geo.trunks]) {
    const legs = segments(path).filter(([a,b]) => a[0] !== b[0] || a[1] !== b[1]);
    let previous;
    for (const [a,b] of legs) {
      length += Math.abs(a[0]-b[0]) + Math.abs(a[1]-b[1]);
      const horizontal = a[1] === b[1];
      if (previous !== undefined && previous !== horizontal) bends++;
      previous = horizontal;
    }
  }
  for (let i = 0; i < paths.length; i++) {
    for (let j = i + 1; j < paths.length; j++) {
      if (paths[i].ids.some(id => paths[j].ids.includes(id))) continue;
      for (const a of paths[i].segments) for (const b of paths[j].segments) {
      const horizontal = s => Math.abs(s[0][1] - s[1][1]) < .5;
      const vertical = s => Math.abs(s[0][0] - s[1][0]) < .5;
      const [h,v] = horizontal(a) && vertical(b) ? [a,b] : vertical(a) && horizontal(b) ? [b,a] : [null,null];
      if (h && v[0][0] > Math.min(h[0][0],h[1][0]) + .5 && v[0][0] < Math.max(h[0][0],h[1][0]) - .5 && h[0][1] > Math.min(v[0][1],v[1][1]) + .5 && h[0][1] < Math.max(v[0][1],v[1][1]) - .5) crossings++;
    }
    }
  }
  const {width, height} = geo, ratio = Math.max(width / height, height / width);
  return {crossings, width, height, ratio, length, bends, area: width * height};
}

export async function renderErd(page, input, font) {
  try {
    await pinLight(page);
    await page.setContent('<!doctype html><body><span>한글 측정 sample</span></body>');
    await page.evaluate(value => { document.body.style.fontFamily = JSON.stringify(value); }, font);
    await page.evaluate(() => document.fonts.ready);
    await assertFont(page, font, 'span');
    const measured = await call(page, 'measure', {input, font, domSource: String(domTools)});
    const candidates = [], variants = [0, 1, 2], work = {used: 0, limit: 250000};
    const failures = [];
    for (const variant of variants) {
      try {
        const geo = layoutErd(input, measured, variant, work);
        const issues = await call(page, 'trial', {input, geo, font, measured, colors});
        if (issues.length) { failures.push({variant, stage: 'trial', issues}); continue; }
        candidates.push({geo, variant, ...scoreLayout(geo)});
      } catch (error) { failures.push({variant, stage: error.stage || 'render', message: error.message}); if (error.workLimit) break; }
    }
    if (!candidates.length) throw Object.assign(new Error('모든 배치 후보가 실패했습니다.'), {stage: 'trial', issues: failures, work});
    const withinRatio = c => input.tables.length < 5 || c.ratio <= 2.5;
    const order = c => [withinRatio(c) ? 0 : 1, withinRatio(c) && c.variant === 0 ? 0 : 1, c.geo.symbols.length, c.crossings, c.length, c.bends, c.area];
    candidates.sort((a,b) => { const x = order(a), y = order(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; });
    const {geo, variant, ...score} = candidates[0];
    const svg = await call(page, 'serialize', {input, geo, font, measured, colors});
    await page.goto(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    await page.evaluate(() => document.fonts.ready);
    await assertFont(page, font, 'text:not(defs text)');
    const issues = await call(page, 'verify', {input});
    if (issues.length) throw Object.assign(new Error('최종 SVG 검사 실패'), {stage: 'verify', issues});
    return {svg, checks: {fontVerified: true, geometryVerified: true}, layout: {candidates: variants.length, work, ...score}};
  } catch (error) {
    if (error.code === 'FONT_UNAVAILABLE') throw error;
    throw Object.assign(new Error('그림을 만들지 못했다. 입력 문제가 아니며 기존 출력 파일은 그대로다.'), {code: 'ENGINE_FAILED', detail: {stage: error.stage || 'render', message: error.message, ...(error.issues ? {issues: error.issues} : {}), ...(error.work ? {work: error.work} : {})}});
  }
}
