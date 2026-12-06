// System-context and container diagrams: measure -> lay out -> trial draw -> final SVG -> re-inspect.
import {describe, layoutCandidates, LayoutError, wrapWidths} from './c4-layout.mjs';
import {domTools} from './c4-dom.mjs';
import {pinLight} from './colors.mjs';

const source = String(domTools);
const call = (page, method, arg) => page.evaluate((src, name, value) => (0, eval)(`(${src})`)()[name](value), source, method, arg);
const failure = (code, stage, target, message, unchecked) => Object.assign(new Error(message), {code, stage, target, unchecked});

async function assertFont(page, font, selector, unchecked, where) {
  const session = await page.createCDPSession();
  try {
    await session.send('DOM.enable'); await session.send('CSS.enable');
    const {root} = await session.send('DOM.getDocument', {depth: -1});
    const {nodeIds} = await session.send('DOM.querySelectorAll', {nodeId: root.nodeId, selector});
    if (!nodeIds.length) throw failure('FONT_UNAVAILABLE', 'font', selector, `${where}에서 글꼴을 확인할 글자를 찾지 못했습니다.`, unchecked);
    for (const nodeId of nodeIds) {
      const {fonts} = await session.send('CSS.getPlatformFontsForNode', {nodeId});
      if (!fonts.length || fonts.some(f => f.familyName.toLowerCase() !== font.toLowerCase()))
        throw failure('FONT_UNAVAILABLE', 'font', selector, `${where}에 요청한 글꼴을 사용할 수 없습니다: ${font}`, unchecked);
    }
  } finally { await session.detach(); }
}

export async function renderC4(page, input, font) {
  const targets = [];
  const edges = input.edges.flatMap((edge, i) => {
    const {result, ...request} = edge;
    targets.push(`edges[${i}]`);
    if (!result) return [{...request, kind: 'request'}];
    targets.push(`edges[${i}].result`);
    return [{...request, kind: 'request', pair: i},
      {from: edge.to, to: edge.from, ...result, kind: 'result', pair: i}];
  });
  input = {...input, edges};
  const inputTarget = target => target.replace(/^edges\[(\d+)\](\.label)?/, (match, i, label) => {
    const original = targets[Number(i)];
    return original ? original + (label && !original.endsWith('.result') ? label : '') : match;
  });
  await pinLight(page);
  await page.setViewport({width: 2400, height: 1600, deviceScaleFactor: 2});
  await page.setContent('<!doctype html><body><span class="sample">한글 측정 sample</span></body>');
  await page.evaluate(value => { document.body.style.fontFamily = JSON.stringify(value); }, font);
  await page.evaluate(() => document.fonts.ready);
  await assertFont(page, font, '.sample', ['측정', '배치', '최종 SVG', '저장'], '측정');
  const measured = await call(page, 'measure', {font, texts: describe(input), wrap: wrapWidths});
  let candidates, work, geo;
  try { ({candidates, work} = layoutCandidates(input, measured)); }
  catch (error) {
    if (!(error instanceof LayoutError)) throw error;
    throw failure(error.layoutCode, 'layout', inputTarget(error.target), error.message, ['최종 SVG', '저장']);
  }
  let issues, chosen;
  for (const candidate of candidates.slice(0, 3)) {
    chosen = candidate; geo = candidate.geo;
    issues = await call(page, 'trial', {geo, input, font});
    if (!issues.length) break;
  }
  if (issues.length) throw failure('LAYOUT_FAILED', 'verify', inputTarget(issues[0].target), `${issues[0].message} (${issues.length}건)`, ['최종 SVG', '저장']);
  const svg = await call(page, 'serialize', {geo, input, font});
  await page.goto(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  await page.evaluate(() => document.fonts.ready);
  await assertFont(page, font, 'text', ['최종 SVG', '저장'], '최종 SVG');
  const final = await call(page, 'verify', {geo, input});
  if (final.length) throw failure('LAYOUT_FAILED', 'verify', inputTarget(final[0].target), `${final[0].message} (${final.length}건)`, ['저장']);
  // Reading rules the chosen picture misses, named by input target.
  const layout = {candidates: candidates.length, work, score: chosen.score,
    reading: chosen.reading.map(r => ({...r, target: inputTarget(r.target)}))};
  return {svg, checks: {fontVerified: true, relationsVerified: true, labelsVerified: true, geometryVerified: true}, layout};
}
