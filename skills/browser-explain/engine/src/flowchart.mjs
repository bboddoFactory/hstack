import {flowchartDom} from './flowchart-dom.mjs';
import {planFlowchart, layoutFlowchart, LEGEND_TEXT} from './flowchart-layout.mjs';
import {domTools} from './c4-dom.mjs';
import {readsTools} from './flowchart-reads.mjs';
import {badgeTools} from './badge-dom.mjs';
import {colors, pinLight} from './colors.mjs';

const source = String(flowchartDom);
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

// measure (browser) -> plan and coordinates (pure) -> serialize (browser) -> reopen the finished SVG and check it.
export async function renderFlowchart(page, input, font) {
  try {
    await pinLight(page);
    await page.setContent('<!doctype html><body><span>한글 측정 sample</span></body>');
    await page.evaluate(value => { document.body.style.fontFamily = JSON.stringify(value); }, font);
    await page.evaluate(() => document.fonts.ready);
    await assertFont(page, font, 'span');
    const measured = await call(page, 'measure', {input, font, domSource: String(domTools), legendText: LEGEND_TEXT});
    const plan = planFlowchart(input);
    const geo = layoutFlowchart(input, plan, measured);
    const svg = await call(page, 'serialize', {geo, font, colors});
    await page.goto(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
    await page.evaluate(() => document.fonts.ready);
    await assertFont(page, font, 'text:not(defs text)');
    const issues = await call(page, 'verify', {input, readsSource: String(readsTools)});
    if (issues.length) throw Object.assign(new Error('최종 SVG 검사 실패'), {stage: 'verify', issues});
    return {svg, checks: {fontVerified: true, geometryVerified: true}, layout: {...geo.info, edges: plan.edges.length}};
  } catch (error) {
    if (error.code === 'FONT_UNAVAILABLE') throw error;
    throw Object.assign(new Error('그림을 만들지 못했다. 입력 문제가 아니며 기존 출력 파일은 그대로다.'), {code: 'ENGINE_FAILED', detail: {stage: error.stage || 'render', message: error.message, ...(error.issues ? {issues: error.issues} : {})}});
  }
}
