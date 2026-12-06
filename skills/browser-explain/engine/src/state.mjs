// State-machine diagram: measure -> lay out -> draw -> serialize -> reopen and check against the input.
import {stateDom} from './state-dom.mjs';
import {layoutState} from './state-layout.mjs';
import {badgeTools} from './badge-dom.mjs';
import {colors, pinLight} from './colors.mjs';

const source = String(stateDom);
const call = (page, method, arg) => page.evaluate((src, name, value) => (0, eval)(`(${src})`)()[name](value), source, method, {...arg, colors, badgeSource: String(badgeTools)});

// Same check as the other diagram kinds (their copies are file-local).
async function assertFont(page, font, selector) {
  const session = await page.createCDPSession();
  try {
    await session.send('DOM.enable'); await session.send('CSS.enable');
    const {root} = await session.send('DOM.getDocument', {depth: -1});
    const {nodeIds} = await session.send('DOM.querySelectorAll', {nodeId: root.nodeId, selector});
    for (const nodeId of nodeIds) {
      const {fonts} = await session.send('CSS.getPlatformFontsForNode', {nodeId});
      if (!fonts.length || fonts.some(f => f.familyName.toLowerCase() !== font.toLowerCase()))
        throw Object.assign(new Error(`글꼴을 사용할 수 없습니다: ${font}`), {code: 'FONT_UNAVAILABLE', stage: 'font', target: selector, unchecked: ['최종 SVG', '저장']});
    }
  } finally { await session.detach(); }
}

export async function renderState(page, input, font) {
  try {
    await pinLight(page);
    await page.setContent('<!doctype html><body><span>한글 측정 sample</span></body>');
    await page.evaluate(value => { document.body.style.fontFamily = JSON.stringify(value); }, font);
    await page.evaluate(() => document.fonts.ready);
    await assertFont(page, font, 'span');
    const measured = await call(page, 'measure', {input, font});
    const geo = layoutState(input, measured);
    const svg = await call(page, 'serialize', {input, geo, measured, font});
    await page.goto(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    await page.evaluate(() => document.fonts.ready);
    await assertFont(page, font, 'text:not(defs text)');
    const {issues, stats} = await call(page, 'verify', {input});
    if (issues.length) throw Object.assign(new Error('최종 SVG 검사 실패'), {stage: 'verify', issues: issues.slice(0, 40), layout: {...geo.summary, ...stats}});
    return {svg, checks: {fontVerified: true, geometryVerified: true}, layout: {width: geo.width, height: geo.height, reversed: geo.reversed.length, ...geo.summary, ...stats}};
  } catch (error) {
    if (error.code === 'FONT_UNAVAILABLE') throw error;
    throw Object.assign(new Error('그림을 만들지 못했다. 입력 문제가 아니며 기존 출력 파일은 그대로다.'), {code: 'ENGINE_FAILED', detail: {stage: error.stage || 'render', message: error.message, ...(error.issues ? {issues: error.issues} : {}), ...(error.layout ? {layout: error.layout} : {})}});
  }
}
