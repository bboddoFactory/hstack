import {createCard, createBlock, cardCss, blockCss} from './card.mjs';
import {layout} from './layout.mjs';
import {colors, MEASURE_STYLE, pinLight} from './colors.mjs';
export async function render(page, input, font) {
  await pinLight(page);
  await page.setViewport({width: 2400, height: 1600, deviceScaleFactor: 2});
  await page.setContent('<!doctype html><body></body>');
  const measurements = await page.evaluate(async ({input, font, baseCss, factorySource, blockSource, measureColors}) => {
    const css = baseCss;
    const factory = (0, eval)(`(${factorySource})`), blockFactory = (0, eval)(`(${blockSource})`);
    const style = document.createElement('style');
    style.textContent = measureColors + css;
    document.head.append(style);
    document.body.style.fontFamily = JSON.stringify(font);
    const add = (p, t, c, s) => {
      let e = document.createElement(t);
      e.className = c;
      e.textContent = s;
      p.append(e);
      return e;
    };
    const cards = input.nodes.map(n => {
      const height = n.role === 'coordinator' ?
          Math.max(240, (input.nodes.filter(x => x.role === 'executor').length - 1) * 45 + 100) :
          0;
      const e = factory(document, n, font, height);
      document.body.append(e);
      return e;
    });
    const labels = input.edges.map((e, i) => { const block = blockFactory(document, e, i, font); document.body.append(block); return block; });
    // the 24px pills drawn on a card's top edge: the width of their words
    const ctx = document.createElement('canvas').getContext('2d'), word = text => { ctx.font = `650 14px ${JSON.stringify(font)}`; return Math.ceil(ctx.measureText(text).width); };
    const pill = word('미정') + 18, badges = {new: word('새로') + 16, changed: word('바뀜') + 16, removed: word('없어짐') + 16};
    const boundaryMeasure = add(document.body, 'div', 'boundary-measure', input.boundary.name);
    boundaryMeasure.style.fontSize = '16px';
    await document.fonts.ready;
    return {
      css, pill, badges,
      boundaryWidth: Math.ceil(boundaryMeasure.getBoundingClientRect().width),
      nodes: Object.fromEntries(
          input.nodes.map((n, i) => [n.id, {
                            width: Math.ceil(cards[i].getBoundingClientRect().width),
                            height: Math.ceil(cards[i].getBoundingClientRect().height)
                          }])),
      labels: labels.map(e => ({
                           width: Math.ceil(e.getBoundingClientRect().width),
                           height: Math.ceil(e.getBoundingClientRect().height)
                         }))
    };
  }, {input, font, baseCss: cardCss + blockCss + `.card.external{width:230px;min-height:160px;background:${colors.C.alt}}`, factorySource: createCard.toString(), blockSource: createBlock.toString(), measureColors: MEASURE_STYLE});
  async function verifyFont(unchecked) {
    const s = await page.createCDPSession();
    await s.send('DOM.enable');
    await s.send('CSS.enable');
    const {root} = await s.send('DOM.getDocument', {depth: -1, pierce: true});
    for (const selector
             of ['.kind', 'h3', '.description', '.code', '.label', '.boundary-measure',
                 '[data-boundary-label]', '[data-legend]']) {
      const {nodeIds} = await s.send('DOM.querySelectorAll', {nodeId: root.nodeId, selector});
      for (const nodeId of nodeIds) {
        const {fonts} = await s.send('CSS.getPlatformFontsForNode', {nodeId});
        if (!fonts.length || fonts.some(f => f.familyName.toLowerCase() !== font.toLowerCase()))
          throw Object.assign(
              new Error(`글꼴을 사용할 수 없습니다: ${font}`),
              {code: 'FONT_UNAVAILABLE', stage: 'font', target: selector, unchecked});
      }
    }
    await s.detach();
  }
  await verifyFont(['측정', '배치', '최종 SVG', '저장']);
  const preliminary = layout(input, measurements);
  const boundarySize = await page.evaluate((width) => {
    const e = document.querySelector('.boundary-measure');
    Object.assign(e.style, {width: 'max-content', maxWidth: `${width}px`, lineHeight: '20px',
                            overflowWrap: 'anywhere', wordBreak: 'keep-all'});
    const r = e.getBoundingClientRect();
    return {width: Math.ceil(r.width), height: Math.ceil(r.height)};
  }, preliminary.boundary.width - 36);
  measurements.boundaryHeight = boundarySize.height;
  const geometry = layout(input, measurements);
  const svg = await page.evaluate(({input, font, measurements, g, boundarySize, factorySource, blockSource, colors}) => {
    const C = colors.C;
    const ns = 'http://www.w3.org/2000/svg', html = 'http://www.w3.org/1999/xhtml';
    const el = (name, attrs = {}, parent) => {
      const e = document.createElementNS(ns, name);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
      if (parent) parent.append(e);
      return e;
    };
    const svg =
        el('svg',
           {xmlns: ns, class: colors.root, width: g.width, height: g.height, viewBox: `0 0 ${g.width} ${g.height}`});
    el('title', {}, svg).textContent = input.title;
    el('rect', {x: 0, y: 0, width: g.width, height: g.height, fill: C.paper}, svg);
    const defs = el('defs', {}, svg),
          marker =
              el('marker', {
                id: 'arrow',
                viewBox: '0 0 10 10',
                refX: 9,
                refY: 5,
                markerWidth: 7,
                markerHeight: 7,
                orient: 'auto-start-reverse'
              },
                 defs);
    el('style', {}, defs).textContent = colors.style;
    el('path', {d: 'M 0 0 L 10 5 L 0 10 Z', fill: C.line}, marker);
    if (input.edges.some(e => e.change === 'new')) {   // a new relation is green, arrowheads too
      const green = el('marker', {id: 'arrow-new', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse'}, defs);
      el('path', {d: 'M 0 0 L 10 5 L 0 10 Z', fill: C.new}, green);
    }
    el('rect', {
      'data-boundary-id': input.boundary.id,
      ...g.boundary,
      fill: 'none',
      stroke: C.edge,
      'stroke-width': 1.5,
      'stroke-dasharray': '7 5',
      rx: 10
    },
       svg);
    const boundary =
        el('foreignObject', {
          x: g.boundary.x + 18,
          y: g.boundary.y + 9,
          width: boundarySize.width,
          height: boundarySize.height
        },
           svg);
    const boundaryLabel = document.createElementNS(html, 'div');
    boundaryLabel.setAttribute('xmlns', html);
    boundaryLabel.setAttribute('data-boundary-label', '');
    Object.assign(boundaryLabel.style, {fontFamily: JSON.stringify(font), fontSize: '16px',
      lineHeight: '20px', color: C.muted, width: 'max-content', maxWidth: `${boundarySize.width}px`,
      overflowWrap: 'anywhere', wordBreak: 'keep-all'});
    boundaryLabel.textContent = input.boundary.name;
    boundary.append(boundaryLabel);
    for (const item of g.edges) {
      const e = input.edges[item.index];
      el('path', {
        'data-edge-index': item.index,
        'data-from': e.from,
        'data-to': e.to,
        d: item.pts.map((p, i) => `${i ? 'L' : 'M'} ${p.x} ${p.y}`).join(' '),
        fill: 'none',
        stroke: e.change === 'new' ? C.new : C.line,
        'stroke-width': 1.8,
        'marker-end': e.change === 'new' ? 'url(#arrow-new)' : 'url(#arrow)',
        ...(e.direction === 'both' ? {'marker-start': e.change === 'new' ? 'url(#arrow-new)' : 'url(#arrow)'} : {}),
        ...(e.change === 'removed' ? {opacity: 0.45} : {})
      },
         svg);
    }
    const factory = (0, eval)(`(${factorySource})`), blockFactory = (0, eval)(`(${blockSource})`);
    for (const n of input.nodes) {
      const b = g.nodes[n.id],
            fo = el(
                'foreignObject', {'data-node-id': n.id, 'data-inside': n.inside ?? '', ...b}, svg);
      const height = n.role === 'coordinator' ?
          Math.max(240, (input.nodes.filter(x => x.role === 'executor').length - 1) * 45 + 100) :
          0;
      const card = factory(document, n, font, height);
      card.setAttribute('xmlns', html);
      fo.append(card);
    }
    for (const item of g.edges) {
      const b = item.label,
            fo = el('foreignObject', {x: b.x, y: b.y, width: b.width, height: b.height}, svg);
      const block = blockFactory(document, input.edges[item.index], item.index, font);
      block.setAttribute('xmlns', html);
      fo.append(block);
    }
    // The marks of a card straddle its top edge (12px each way), 14px in: 미정 on the left, the change badge on the right.
    // They are drawn in the SVG, outside the card's foreignObject, which clips what lies beyond it.
    const WORD = {new: '새로', changed: '바뀜', removed: '없어짐'};
    const pill = (kind, x, w, id) => {
      const undecided = kind === 'undecided', removed = kind === 'removed', y = g.nodes[id].y - 12;
      const mark = el('g', {[undecided ? 'data-undecided-for' : 'data-change-for']: id}, svg);
      el('rect', {x, y, width: w, height: 24, rx: 12, fill: undecided ? C.note : removed ? C.paper : C.new, ...(undecided ? {stroke: C.noteEdge, 'stroke-width': 1.5} : removed ? {stroke: C.edge} : {})}, mark);
      const t = el('text', {x: x + w / 2, y: y + 16.48, 'font-family': font, 'font-size': 14, 'font-weight': 650, fill: undecided ? C.noteInk : removed ? C.muted : C.onAccent, 'text-anchor': 'middle'}, mark);
      t.textContent = undecided ? '미정' : WORD[kind];
    };
    for (const n of input.nodes) {
      const b = g.nodes[n.id];
      if (n.undecided !== undefined) pill('undecided', b.x + 14, measurements.pill, n.id);
      if (n.change) pill(n.change, b.x + b.width - 14 - measurements.badges[n.change], measurements.badges[n.change], n.id);
    }
    const style = el('style', {}, svg);
    // the card rules apply to this picture only, not to the h3 or p of the page it sits in
    style.textContent = measurements.css.replace(/(^|\})\s*([^{}]+)\{/g, (m, end, selector) => `${end}${selector.split(',').map(s => `svg.${colors.root} ${s.trim()}`).join(',')}{`);
    const legend =
        el('text', {
          'data-legend': 'key',
          x: 45,
          y: g.height - 60,
          fill: C.muted,
          'font-family': font,
          'font-size': 15
        },
           svg);
    legend.textContent =
        '흰색: 내부 책임 묶음, 회색: 외부 대상, 점선: 책임 범위, 화살표: 요청과 정보 전달, 양방향: 요청과 결과와 이벤트';
    const note =
        el('text', {
          'data-legend': 'note',
          x: 45,
          y: g.height - 35,
          fill: C.muted,
          'font-family': font,
          'font-size': 15
        },
           svg);
    // the marks used in the picture, in words (only the ones used)
    const changes = ['new', 'changed', 'removed'].filter(c => input.nodes.some(n => n.change === c) || input.edges.some(e => e.change === c));
    note.textContent = '선은 시간 순서를 뜻하지 않습니다.' +
        (input.nodes.some(n => n.undecided !== undefined) || input.edges.some(e => e.undecided !== undefined) ? ' 미정: 아직 정하지 않음.' : '') +
        (changes.length ? ' ' + changes.map(c => `${WORD[c]}: ${{new: '이번에 새로 생김', changed: '이번에 바뀜', removed: '이번에 없어짐'}[c]}`).join(', ') + '.' : '');
    return new XMLSerializer().serializeToString(svg);
  }, {input, font, measurements, g: geometry, boundarySize, factorySource: createCard.toString(), blockSource: createBlock.toString(), colors});
  await page.goto(
      'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg), {waitUntil: 'load'});
  await page.evaluate(() => document.fonts.ready);
  await verifyFont(['최종 SVG', '저장']);
  const checks = await page.evaluate(({input, g}) => {
    const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b),
          rect =
              e => {
                let r = e.getBoundingClientRect();
                return {x: r.x, y: r.y, width: r.width, height: r.height};
              },
          overlap = (a, b) => Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) + .1 &&
        Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y) + .1;
    const cards = [...document.querySelectorAll('[data-node-id]')],
          labels = [...document.querySelectorAll('[data-edge-label-index]')],
          blockBoxes = [...document.querySelectorAll('[data-edge-block-index]')].map(b => b.parentElement),   // a relation's foreignObject: label, pill, badge, reason
          marks = [...document.querySelectorAll('[data-undecided-for],[data-change-for]')],
          paths = [...document.querySelectorAll('[data-edge-index]')];
    const indexProblems = (elements, attribute) => {
      const counts = Array(input.edges.length).fill(0), problems = [];
      for (const element of elements) {
        const value = element.getAttribute(attribute);
        const index = /^(0|[1-9]\d*)$/.test(value) ? Number(value) : NaN;
        if (!Number.isSafeInteger(index) || index >= counts.length) {
          problems.push({target: 'svg', reason: '관계 인덱스가 유효하지 않습니다.'});
        } else {
          counts[index]++;
        }
      }
      counts.forEach((count, index) => {
        if (count !== 1) problems.push({target: `edges[${index}]`, reason: '관계 선 또는 문구가 정확히 하나가 아닙니다.'});
      });
      return problems;
    };
    const labelProblems = indexProblems(labels, 'data-edge-label-index'),
          pathProblems = indexProblems(paths, 'data-edge-index');
    const content = cards.length === input.nodes.length && input.nodes.every(n => {
      let e = cards.find(x => x.getAttribute('data-node-id') === n.id);
      return e && e.getAttribute('data-inside') === (n.inside ?? '') &&
          e.querySelector('.kind').textContent === n.kind &&
          e.querySelector('h3').textContent === n.name &&
          e.querySelector('.description').textContent === [].concat(n.description).join('') &&
          (n.implementation ? e.querySelector('.code')?.textContent === n.implementation.join(', ') : !e.querySelector('.code'));
    }) &&
        labelProblems.length === 0 &&
        labels.every(
            e => e.textContent ===
                input.edges[Number(e.getAttribute('data-edge-label-index'))].label);
    const marker = document.querySelector('marker#arrow');
    const arrow = marker?.querySelector('path');
    const arrowStyle = arrow && getComputedStyle(arrow);
    const markerStyle = marker && getComputedStyle(marker);
    const arrowBox = arrow?.getBBox();
    const markerVisible = !!marker && !!arrow &&
        marker.getAttribute('viewBox') === '0 0 10 10' &&
        Number(marker.getAttribute('markerWidth')) > 0 &&
        Number(marker.getAttribute('markerHeight')) > 0 &&
        arrow.getAttribute('d') === 'M 0 0 L 10 5 L 0 10 Z' &&
        arrowBox.width > 0 && arrowBox.height > 0 &&
        markerStyle.display !== 'none' && markerStyle.visibility === 'visible' &&
        Number(markerStyle.opacity) > 0 &&
        arrowStyle.display !== 'none' && arrowStyle.visibility === 'visible' &&
        Number(arrowStyle.opacity) > 0 && arrowStyle.fill === 'rgb(113, 128, 149)' &&
        Number(arrowStyle.fillOpacity) > 0;
    const pathsMatch = !!marker && marker.getAttribute('orient') === 'auto-start-reverse' &&
        markerVisible && pathProblems.length === 0 && paths.every(p => {
          const i = Number(p.getAttribute('data-edge-index')), e = input.edges[i],
                route = g.edges[i].pts, head = e.change === 'new' ? 'url(#arrow-new)' : 'url(#arrow)';
          return e && p.getAttribute('data-from') === e.from &&
              p.getAttribute('data-to') === e.to &&
              p.getAttribute('d') ===
              route.map((x, j) => `${j ? 'L' : 'M'} ${x.x} ${x.y}`).join(' ') &&
              p.getAttribute('marker-end') === head &&
              (e.direction === 'both' ? p.getAttribute('marker-start') === head :
                                        !p.hasAttribute('marker-start')) &&
              (e.change === 'new') === (getComputedStyle(p).stroke === 'rgb(46, 125, 79)') &&
              Math.abs(parseFloat(getComputedStyle(p).opacity) - (e.change === 'removed' ? 0.45 : 1)) < 0.02;
        });
    const boxes = [...cards, ...blockBoxes];
    const noOverlap =
        boxes.every((a, i) => boxes.slice(i + 1).every(b => !overlap(rect(a), rect(b))));
    const noOverflow =
        [...document.querySelectorAll('.card,.kind,h3,.description,.code,.label,.block,.why')].every(
            e => e.scrollWidth <= e.clientWidth + 1 && e.scrollHeight <= e.clientHeight + 1) &&
        boxes.every(e => {
          const a = rect(e), b = rect(e.firstElementChild);
          return b.x >= a.x - .1 && b.y >= a.y - .1 && b.x + b.width <= a.x + a.width + .1 &&
              b.y + b.height <= a.y + a.height + .1;
        });
    const crosses = (a, b, r) => a.x === b.x ? a.x > r.x + .1 && a.x < r.x + r.width - .1 &&
            Math.max(a.y, b.y) > r.y + .1 && Math.min(a.y, b.y) < r.y + r.height - .1 :
                                               a.y > r.y + .1 && a.y < r.y + r.height - .1 &&
            Math.max(a.x, b.x) > r.x + .1 && Math.min(a.x, b.x) < r.x + r.width - .1;
    const noObscuring = g.edges.every(
        e => e.pts.slice(1).every((p, i) => boxes.every(b => !crosses(e.pts[i], p, rect(b)))));
    const contains = (a, b) => b.x >= a.x - .1 && b.y >= a.y - .1 &&
        b.x + b.width <= a.x + a.width + .1 && b.y + b.height <= a.y + a.height + .1;
    const boundary = rect(document.querySelector('[data-boundary-id]')),
          viewport = rect(document.documentElement);
    const boundaryText = rect(document.querySelector('[data-boundary-label]'));
    const boundaryLabelFits = boundaryText.x >= g.boundary.x &&
        boundaryText.x + boundaryText.width <= g.boundary.x + g.boundary.width &&
        boundaryText.y + boundaryText.height <= g.boundary.y + g.boundary.height &&
        cards.every(e => !overlap(boundaryText, rect(e)));
    const boundaryClear = blockBoxes.every(e => {
      const b = rect(e), l = g.boundary.x, r = l + g.boundary.width, t = g.boundary.y,
            bt = t + g.boundary.height;
      return !((b.x < l && b.x + b.width > l || b.x < r && b.x + b.width > r) && b.y < bt &&
               b.y + b.height > t) &&
          !((b.y < t && b.y + b.height > t || b.y < bt && b.y + b.height > bt) && b.x < r &&
            b.x + b.width > l);
    });
    const membership =
        document.querySelector('[data-boundary-id]').getAttribute('data-boundary-id') ===
            input.boundary.id &&
        document.querySelector('[data-boundary-label]').textContent === input.boundary.name &&
        document.querySelector('title')?.textContent === input.title &&
        cards.every(
            e => e.getAttribute('data-inside') ? contains(boundary, rect(e)) :
                                                 !overlap(boundary, rect(e))) &&
        boxes.every(e => contains(viewport, rect(e)));
    const onBorder = (p, b) => ((Math.abs(p.x - b.x) < 1 || Math.abs(p.x - b.x - b.width) < 1) &&
                                p.y >= b.y && p.y <= b.y + b.height) ||
        ((Math.abs(p.y - b.y) < 1 || Math.abs(p.y - b.y - b.height) < 1) && p.x >= b.x &&
         p.x <= b.x + b.width);
    const legends = [...document.querySelectorAll('[data-legend]')].map(e => rect(e));
    const legendClear = legends.length === 2 &&
        legends.every(
            (r, i) => contains(viewport, r) && !overlap(boundary, r) &&
                boxes.every(b => !overlap(rect(b), r)) &&
                legends.slice(i + 1).every(other => !overlap(r, other)) &&
                g.edges.every(e => e.pts.slice(1).every((p, j) => !crosses(e.pts[j], p, r))));
    const routesInside = g.edges.every(
        e => e.pts.every(p => p.x >= 8 && p.y >= 8 && p.x <= g.width - 8 && p.y <= g.height - 8));
    const endpoints = g.edges.every((x, i) => {
      const e = input.edges[i], a = cards.find(n => n.getAttribute('data-node-id') === e.from),
            b = cards.find(n => n.getAttribute('data-node-id') === e.to);
      return onBorder(x.pts[0], rect(a)) && onBorder(x.pts.at(-1), rect(b));
    });
    const segments =
        g.edges.flatMap(e => e.pts.slice(1).map((p, i) => ({a: e.pts[i], b: p, index: e.index})));
    const separated = segments.every((s, i) => segments.slice(i + 1).every(t => {
      if (s.index === t.index) return true;
      if (s.a.x === s.b.x && t.a.x === t.b.x && s.a.x === t.a.x)
        return Math.min(Math.max(s.a.y, s.b.y), Math.max(t.a.y, t.b.y)) <=
            Math.max(Math.min(s.a.y, s.b.y), Math.min(t.a.y, t.b.y));
      if (s.a.y === s.b.y && t.a.y === t.b.y && s.a.y === t.a.y)
        return Math.min(Math.max(s.a.x, s.b.x), Math.max(t.a.x, t.b.x)) <=
            Math.max(Math.min(s.a.x, s.b.x), Math.min(t.a.x, t.b.x));
      return true;
    }));
    const issues = [];
    const markProblems = [];
    if (marks.length !== input.nodes.reduce((n, x) => n + (x.undecided !== undefined ? 1 : 0) + (x.change ? 1 : 0), 0)) markProblems.push({target: 'svg', reason: '상자 위 표시의 수가 입력과 다릅니다.'});
    marks.forEach(m => {
      const b = rect(m), id = m.getAttribute('data-undecided-for') ?? m.getAttribute('data-change-for'), own = cards.find(c => c.getAttribute('data-node-id') === id), ob = own && rect(own);
      const at = `nodes[${input.nodes.findIndex(n => n.id === id)}]`;
      if (!own || Math.abs(b.y - (ob.y - 12)) > 0.6 || b.x < ob.x - 0.1 || b.x + b.width > ob.x + ob.width + 0.1) markProblems.push({target: at, reason: '상자 위 표시가 위 변에 걸쳐 있지 않습니다.'});
      if (cards.some(c => c !== own && overlap(b, rect(c))) || blockBoxes.some(l => overlap(b, rect(l)))) markProblems.push({target: at, reason: '상자 위 표시가 다른 상자나 관계 문구와 겹칩니다.'});
      if (g.edges.some(e => e.pts.slice(1).some((q, j) => crosses(e.pts[j], q, b)))) markProblems.push({target: at, reason: '상자 위 표시가 관계선과 겹칩니다.'});
    });
    const identify = element => {
      const node = element.closest?.('[data-node-id]') || element.querySelector?.('[data-node-id]');
      const label = element.closest?.('[data-edge-label-index]') || element.querySelector?.('[data-edge-label-index]');
      if (node) return `nodes[${input.nodes.findIndex(n => n.id === node.getAttribute('data-node-id'))}]`;
      if (label) return `edges[${label.getAttribute('data-edge-label-index')}]`;
      return 'svg';
    };
    const issue = (target, reason) => issues.push({target, reason});
    issues.push(...pathProblems, ...labelProblems, ...markProblems);
    if (!markerVisible) issue('marker', '관계 화살촉을 표시할 수 없습니다.');
    g.edges.forEach((route, i) => {
      const edge = input.edges[i], a = cards.find(n => n.getAttribute('data-node-id') === edge.from),
            b = cards.find(n => n.getAttribute('data-node-id') === edge.to);
      if (!onBorder(route.pts[0], rect(a)) || !onBorder(route.pts.at(-1), rect(b)))
        issue(`edges[${i}]`, `관계 ${edge.from} → ${edge.to}의 연결점이 카드 테두리 밖에 있습니다.`);
      if (!route.pts.every(p => p.x >= 8 && p.y >= 8 && p.x <= g.width - 8 && p.y <= g.height - 8))
        issue(`edges[${i}]`, '관계선이 그림 범위를 벗어났습니다.');
      if (!route.pts.slice(1).every((p, j) => boxes.every(box => !crosses(route.pts[j], p, rect(box)))))
        issue(`edges[${i}]`, '관계선이 카드 또는 관계 문구를 가립니다.');
    });
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => {
      if (overlap(rect(a), rect(b))) issue(identify(a), `${identify(a)}와 ${identify(b)}가 겹칩니다.`);
    }));
    [...document.querySelectorAll('.card,.kind,h3,.description,.code,.label,.block,.why')].forEach(e => {
      if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)
        issue(identify(e), '내용이 표시 영역을 벗어났습니다.');
    });
    boxes.forEach(e => {
      const a = rect(e), b = rect(e.firstElementChild);
      if (b.x < a.x - .1 || b.y < a.y - .1 || b.x + b.width > a.x + a.width + .1 || b.y + b.height > a.y + a.height + .1)
        issue(identify(e), '내용이 표시 영역을 벗어났습니다.');
      if (!contains(viewport, a)) issue(identify(e), '그림 범위를 벗어났습니다.');
    });
    cards.forEach(e => {
      if (e.getAttribute('data-inside') ? !contains(boundary, rect(e)) : overlap(boundary, rect(e)))
        issue(identify(e), '구성요소의 소속 경계가 올바르지 않습니다.');
    });
    blockBoxes.forEach(e => {
      const b = rect(e), l = g.boundary.x, r = l + g.boundary.width, t = g.boundary.y, bt = t + g.boundary.height;
      if (((b.x < l && b.x + b.width > l || b.x < r && b.x + b.width > r) && b.y < bt && b.y + b.height > t) ||
          ((b.y < t && b.y + b.height > t || b.y < bt && b.y + b.height > bt) && b.x < r && b.x + b.width > l))
        issue(identify(e), '관계 문구가 경계선과 겹칩니다.');
    });
    if (!separated) segments.forEach((s, i) => segments.slice(i + 1).forEach(t => {
      if (s.index === t.index) return;
      const vertical = s.a.x === s.b.x && t.a.x === t.b.x && s.a.x === t.a.x &&
        Math.min(Math.max(s.a.y, s.b.y), Math.max(t.a.y, t.b.y)) > Math.max(Math.min(s.a.y, s.b.y), Math.min(t.a.y, t.b.y));
      const horizontal = s.a.y === s.b.y && t.a.y === t.b.y && s.a.y === t.a.y &&
        Math.min(Math.max(s.a.x, s.b.x), Math.max(t.a.x, t.b.x)) > Math.max(Math.min(s.a.x, s.b.x), Math.min(t.a.x, t.b.x));
      if (vertical || horizontal) issue(`edges[${s.index}]`, `관계 edges[${s.index}]와 edges[${t.index}]의 선이 겹칩니다.`);
    }));
    return {issues, checks: {
      reopenedSvg: document.documentElement.localName === 'svg',
      contentPreserved: content,
      pathsPreserved: pathsMatch,
      noOverlap,
      noOverflow,
      noObscuring,
      membership,
      endpoints,
      separated,
      boundaryLabelFits,
      boundaryClear,
      legendClear,
      routesInside,
      marksClear: markProblems.length === 0
    }};
  }, {input, g: geometry});
  if (Object.values(checks.checks).some(v => !v)) {
    const reasons = {reopenedSvg:'SVG를 다시 열지 못했습니다.', contentPreserved:'내용이 보존되지 않았습니다.', pathsPreserved:'관계 또는 방향이 보존되지 않았습니다.', noOverlap:'카드나 문구가 겹칩니다.', noOverflow:'내용이 표시 영역을 벗어났습니다.', noObscuring:'관계선이 내용을 가립니다.', membership:'경계 또는 그림 범위가 올바르지 않습니다.', endpoints:'관계 연결점이 카드 테두리 밖에 있습니다.', separated:'관계선이 겹칩니다.', boundaryLabelFits:'경계 이름이 겹치거나 범위를 벗어났습니다.', boundaryClear:'관계 문구가 경계선과 겹칩니다.', legendClear:'범례가 겹치거나 범위를 벗어났습니다.', routesInside:'관계선이 그림 범위를 벗어났습니다.', marksClear:'상자 위 표시가 규칙과 다릅니다.'};
    const issue = checks.issues[0];
    const failed = Object.entries(checks.checks).filter(([, ok]) => !ok).map(([name]) => reasons[name]);
    throw Object.assign(new Error(issue?.reason || failed.join(' ')),
        {code: 'VERIFICATION_FAILED', stage: 'verify', target: issue?.target || 'svg', unchecked: ['최종 SVG', '저장']});
  }
  return {svg, checks: {...checks.checks, fontVerified: true}};
}
