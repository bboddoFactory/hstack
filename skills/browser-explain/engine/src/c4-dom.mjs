// Browser-side tools for C4 diagrams. The function is stringified and evaluated inside Chrome, so it
// must stay self-contained: it can only use browser globals and what it receives as arguments.
export function domTools() {
  const ns = 'http://www.w3.org/2000/svg';
  const compact = s => s.replace(/\s/g, '');
  const wrapText = (ctx, font, text, size, weight, max) => {
    ctx.font = `${weight} ${size}px ${JSON.stringify(font)}`;
    const width = s => ctx.measureText(s).width, lines = [];
    let line = '';
    const flush = () => { if (line) { lines.push(line); line = ''; } };
    for (const word of String(text).split(/\s+/).filter(Boolean)) {
      const trial = line ? `${line} ${word}` : word;
      if (width(trial) <= max) { line = trial; continue; }
      flush();
      if (width(word) <= max) { line = word; continue; }
      for (const ch of Array.from(word)) { if (line && width(line + ch) > max) flush(); line += ch; }
    }
    flush();
    if (!lines.length) lines.push('');
    return {lines, width: Math.max(...lines.map(width))};
  };

  // ----- measurement: wrapped lines and widths for every text the drawing will show -----
  async function measure({font, texts, wrap}) {
    await document.fonts.ready;
    const ctx = document.createElement('canvas').getContext('2d');
    const wrapped = (text, size, weight, max) => wrapText(ctx, font, text, size, weight, max);
    const join = parts => ({lines: parts.flatMap(p => p.lines), width: Math.max(0, ...parts.map(p => p.width))});
    const pill = Math.ceil(wrapped('미정', 14, 650, 100000).width) + 18;
    const badges = Object.fromEntries(Object.entries({new: '새로', changed: '바뀜', removed: '없어짐'}).map(([k, v]) => [k, Math.ceil(wrapped(v, 14, 650, 100000).width) + 16]));
    return {
      coreWidth: wrapped('핵심', 14, 650, 100000).width, pill, badges,
      nodes: texts.nodes.map(n => ({
        kind: wrapped(n.kind, 14, 500, wrap.node), name: wrapped(n.name, 21, 650, wrap.node),
        resp: join(n.resp.map(r => wrapped(r, 17, 500, wrap.node))), why: n.why ? wrapped(n.why, 14, 500, wrap.node) : {lines: [], width: 0},
      })),
      labels: texts.labels.map(l => {
        const main = wrapped(l.label, 15, 500, wrap.label), tech = l.tech ? wrapped(l.tech, 14, 500, wrap.label) : {lines: [], width: 0}, why = l.why ? wrapped(l.why, 14, 500, wrap.label) : {lines: [], width: 0};
        // one bundle [미정 pill] label [change badge]; the whole label block is as wide as its widest part
        const pillPart = l.why ? pill + 6 : 0, bundle = pillPart + main.width + (l.change ? 8 + badges[l.change] : 0);
        return {lines: main.lines, tech: tech.lines, whyLines: why.lines, labelWidth: main.width, pillPart, bundle, width: Math.max(bundle, tech.width, why.width)};
      }),
      boundary: wrapped(texts.boundary, 16, 650, wrap.boundary),
      legend: texts.legend.map(item => ({...item, ...wrapped(item.text, 15, 500, 100000)})),
    };
  }

  // ----- drawing -----
  function build({geo, input, font}) {
    const {C, style, root} = geo.colors;
    const el = (tag, attrs, parent) => {
      const e = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
      parent?.append(e);
      return e;
    };
    const lines = (parent, x, rows, attrs) => {
      // the text carries its rows' colour when they share one, else the ink: an unpainted text would be black
      const own = rows.length && rows[0].fill !== undefined && rows.every(r => r.fill === rows[0].fill) ? rows[0].fill : C.ink;
      const t = el('text', {'font-family': font, fill: own, ...attrs}, parent);
      for (const r of rows) {
        const s = el('tspan', {x: r.x ?? x, y: r.y, ...(r.size ? {'font-size': r.size, fill: r.fill} : {})}, t);
        s.textContent = r.text;
      }
      return t;
    };
    // A pill (24px): 핵심 (blue), 미정 (yellow), a change badge (green, or white with a grey border when removed)
    const WORD = {core: '핵심', undecided: '미정', new: '새로', changed: '바뀜', removed: '없어짐'};
    const pill = (parent, m, attrs = {}) => {
      const g = el('g', attrs, parent), key = m.kind === 'change' ? m.change : m.kind;
      const fill = {core: C.core, undecided: C.note, new: C.new, changed: C.new, removed: C.paper}[key];
      const stroke = {core: C.core, undecided: C.noteEdge, removed: C.edge}[key];
      el('rect', {x: m.x, y: m.y, width: m.w, height: 24, rx: 12, fill, ...(stroke ? {stroke, 'stroke-width': 1.5} : {})}, g);
      lines(g, m.x + m.w / 2, [{text: WORD[key], y: m.y + 12 + 0.32 * 14}], {'font-size': 14, 'font-weight': 650, fill: {core: C.onAccent, undecided: C.noteInk, new: C.onAccent, changed: C.onAccent, removed: C.muted}[key], 'text-anchor': 'middle'});
      return g;
    };
    const markAttrs = (m, id) => m.kind === 'core' ? {'data-core-for': id} : m.kind === 'undecided' ? {'data-undecided-for': id} : {'data-change-for': id};
    const svg = el('svg', {xmlns: ns, class: root, width: geo.width, height: geo.height, viewBox: `0 0 ${geo.width} ${geo.height}`});
    el('title', {}, svg).textContent = input.title;
    const defs = el('defs', {}, svg);
    el('style', {}, defs).textContent = style;
    const marker = el('marker', {id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto'}, defs);
    el('path', {d: 'M0 0 L10 5 L0 10Z', fill: C.line}, marker);
    const resultMarker = el('marker', {id: 'result-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto'}, marker.parentNode);
    el('path', {d: 'M0 0 L10 5 L0 10Z', fill: C.result}, resultMarker);
    const newMarker = el('marker', {id: 'arrow-new', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto'}, marker.parentNode);
    el('path', {d: 'M0 0 L10 5 L0 10Z', fill: C.new}, newMarker);   // a new line, request or result, is green
    el('rect', {x: 0, y: 0, width: geo.width, height: geo.height, fill: C.paper}, svg);
    const b = geo.boundary;
    el('rect', {'data-boundary-id': b.id, x: b.x, y: b.y, width: b.w, height: b.h, rx: 7, fill: 'none', stroke: C.edge, 'stroke-width': 1.5, 'stroke-dasharray': '7 5'}, svg);
    lines(svg, b.title.x, b.title.lines, {'font-size': 16, 'font-weight': 650, fill: C.ink, 'text-anchor': 'start'});
    const shape = {fill: C.paper, stroke: C.edge, 'stroke-width': 1.5};
    for (const n of geo.nodes) {
      // a core box has the blue border; else a new one the green border (2px), a removed one a dashed border
      const g = el('g', {'data-node-id': n.id}, svg), fill = {...shape, fill: n.fill, ...(n.core ? {stroke: C.core, 'stroke-width': 2.5} : n.change === 'new' ? {stroke: C.new, 'stroke-width': 2} : n.change === 'removed' ? {'stroke-dasharray': '3 4'} : {})};
      if (n.cylinder) {
        const rx = n.w / 2, ry = n.ry;
        el('path', {d: `M ${n.x} ${n.y + ry} V ${n.y + n.h - ry} A ${rx} ${ry} 0 0 0 ${n.x + n.w} ${n.y + n.h - ry} V ${n.y + ry}`, ...fill}, g);
        el('ellipse', {cx: n.x + rx, cy: n.y + ry, rx, ry, ...fill}, g);
      } else el('rect', {x: n.x, y: n.y, width: n.w, height: n.h, rx: 7, ...fill}, g);
      for (const t of n.texts) {
        if (!t.lines.length) continue;
        const struck = t.id === 'name' && n.change === 'removed';   // a removed box: its name in the muted colour, struck through
        lines(g, n.x + n.w / 2, t.lines, {'font-size': t.size, 'font-weight': t.weight, fill: struck ? C.muted : t.fill, 'text-anchor': 'middle', ...(struck ? {'text-decoration': 'line-through'} : {}), ...(t.id === 'why' ? {'data-node-why': ''} : {})});
      }
    }
    geo.edges.forEach((e, i) => {
      el('path', {'data-edge-index': i, 'data-from': e.from, 'data-to': e.to, 'data-kind': e.kind, ...(e.pair === undefined ? {} : {'data-pair': e.pair}), d: e.points.map((p, k) => `${k ? 'L' : 'M'} ${p.x} ${p.y}`).join(' '),
        fill: 'none', stroke: e.change === 'new' ? C.new : e.kind === 'result' ? C.result : C.line, 'stroke-width': 1.8, ...(e.kind === 'result' ? {'stroke-dasharray': '8 5'} : {}), ...(e.change === 'removed' ? {opacity: 0.45} : {}),
        'marker-end': e.change === 'new' ? 'url(#arrow-new)' : e.kind === 'result' ? 'url(#result-arrow)' : 'url(#arrow)'}, svg);
    });
    geo.edges.forEach((e, i) => {
      // the label block: the words (with the technology), the 미정 pill before them, the change badge after them, the reason under
      const g = el('g', {'data-edge-block-index': i}, svg);
      lines(g, e.label.x, e.label.lines, {'data-edge-label-index': i, 'font-size': 15, 'font-weight': 500, fill: C.ink, 'text-anchor': 'middle', ...(e.change === 'removed' ? {'text-decoration': 'line-through'} : {})});
      if (e.label.pill) pill(g, e.label.pill, {'data-undecided-edge': i});
      if (e.label.why.length) lines(g, e.label.x, e.label.why, {'data-edge-why-index': i, 'font-size': 14, 'font-weight': 500, 'text-anchor': 'middle'});
      if (e.label.badge) pill(g, e.label.badge, {'data-change-edge': i});
    });
    for (const n of geo.nodes) for (const m of n.marks) pill(svg, m, markAttrs(m, n.id));
    const legend = el('g', {'data-legend': ''}, marker.parentNode);
    for (const item of geo.legend) {
      const l = {...item, x: 2, y: 16, textX: 40, baseline: 16 + 0.32 * 15};
      const symbol = el('symbol', {'data-legend-item': l.kind, viewBox: `0 0 ${l.width + 4} 32`}, legend);
      if (l.kind === 'boundary') el('rect', {x: l.x, y: l.y - 8, width: 26, height: 16, rx: 4, fill: 'none', stroke: C.edge, 'stroke-width': 1.5, 'stroke-dasharray': '5 3'}, symbol);
      else if (l.kind === 'arrow') el('path', {d: `M ${l.x} ${l.y} H ${l.x + 26}`, fill: 'none', stroke: C.line, 'stroke-width': 1.8, 'marker-end': 'url(#arrow)'}, symbol);
      else if (l.kind === 'request' || l.kind === 'result') el('path', {d: `M ${l.x} ${l.y} H ${l.x + 26}`, fill: 'none', stroke: l.kind === 'result' ? C.result : C.line, 'stroke-width': 1.8, ...(l.kind === 'result' ? {'stroke-dasharray': '8 5'} : {}), 'marker-end': l.kind === 'result' ? 'url(#result-arrow)' : 'url(#arrow)'}, symbol);
      else if (l.kind === 'core') { pill(symbol, {kind: 'core', x: l.x, y: l.y - 12, w: geo.coreWidth}); continue; }
      else if (l.kind === 'undecided') { pill(symbol, {kind: 'undecided', x: l.x, y: l.y - 12, w: geo.pill}); lines(symbol, 2 + geo.pill + 8, [{text: l.text, y: l.baseline}], {'font-size': 15, 'font-weight': 500, fill: C.ink, 'text-anchor': 'start'}); continue; }
      else if (l.kind.startsWith('change-')) { pill(symbol, {kind: 'change', change: l.kind.slice(7), x: l.x, y: l.y - 12, w: l.badge}); lines(symbol, 2 + l.badge + 8, [{text: l.text, y: l.baseline}], {'font-size': 15, 'font-weight': 500, fill: C.ink, 'text-anchor': 'start'}); continue; }
      else {
        el('path', {d: `M ${l.x + 2} ${l.y - 5} V ${l.y + 5} A 11 4 0 0 0 ${l.x + 24} ${l.y + 5} V ${l.y - 5}`, ...shape}, symbol);
        el('ellipse', {cx: l.x + 13, cy: l.y - 5, rx: 11, ry: 4, ...shape}, symbol);
      }
      lines(symbol, l.textX, [{text: l.text, y: l.baseline}], {'font-size': 15, 'font-weight': 500, fill: C.ink, 'text-anchor': 'start'});
    }
    return svg;
  }

  // ----- final inspection of the drawn geometry (works on a live or reloaded SVG) -----
  function check({svg, geo, input}) {
    const issues = [];
    const add = (target, message) => { if (issues.length < 16) issues.push({target, message}); };
    const v = svg.viewBox.baseVal;
    const box = e => { const b = e.getBBox(); return {x: b.x, y: b.y, w: b.width, h: b.height}; };
    const overlap = (a, b, p = 0) => a.x < b.x + b.w + p && b.x < a.x + a.w + p && a.y < b.y + b.h + p && b.y < a.y + a.h + p;
    const inside = (p, b, pad) => p.x > b.x - pad && p.x < b.x + b.w + pad && p.y > b.y - pad && p.y < b.y + b.h + pad;
    const nodeEls = [...svg.querySelectorAll('[data-node-id]')], labelEls = [...svg.querySelectorAll('[data-edge-label-index]')];
    const blockEls = [...svg.querySelectorAll('[data-edge-block-index]')];   // a label with its pill, badge and reason
    const list = v => v === undefined ? [] : Array.isArray(v) ? v : [v];
    const edgeEls = [...svg.querySelectorAll('path[data-edge-index]')], boundaryEl = svg.querySelector('rect[data-boundary-id]');
    const nodeBy = new Map(nodeEls.map(n => [n.dataset.nodeId, n])), labelBy = new Map(labelEls.map(l => [Number(l.dataset.edgeLabelIndex), l]));
    const edgeBy = new Map(edgeEls.map(e => [Number(e.dataset.edgeIndex), e]));
    if (nodeEls.length !== input.nodes.length || nodeBy.size !== input.nodes.length) add('nodes', '대상 수나 ID가 입력과 다릅니다.');
    if (edgeEls.length !== input.edges.length || edgeBy.size !== input.edges.length) add('edges', '관계선 수나 번호가 입력과 다릅니다.');
    if (labelEls.length !== input.edges.length || labelBy.size !== input.edges.length) add('labels', '관계 이름 수나 번호가 입력과 다릅니다.');
    if (!boundaryEl || boundaryEl.dataset.boundaryId !== input.boundary.id || getComputedStyle(boundaryEl).strokeDasharray === 'none') add('boundary', '점선 경계가 입력과 다릅니다.');
    if (issues.length) return issues;
    const arrow = svg.querySelector('marker#arrow');
    if (!arrow?.querySelector('path,polygon,polyline') || !(arrow.querySelector('path')?.getAttribute('d') || '').trim()) add('arrow', '화살촉이 없습니다.');
    if (input.edges.some(e => e.kind === 'result') && !(svg.querySelector('marker#result-arrow path')?.getAttribute('d') || '').trim()) add('result-arrow', '결과선 화살촉이 없습니다.');
    const bb = box(boundaryEl), texts = [...svg.querySelectorAll('text')].filter(t => !t.closest('defs'));
    const textBoxes = texts.map(t => ({t, b: box(t)}));
    for (const e of [...nodeEls, ...labelEls, ...texts, boundaryEl]) {
      const b = box(e);
      if (b.x < 0 || b.y < 0 || b.x + b.w > v.width + 0.1 || b.y + b.h > v.height + 0.1) add(e.dataset.nodeId || e.textContent.slice(0, 20) || 'svg', '그림 내용이 잘립니다.');
    }
    for (const t of texts) if (parseFloat(getComputedStyle(t).fontSize) < 14) add(t.textContent.slice(0, 20), '글자가 14px보다 작습니다.');

    // nodes: content, shape, boundary membership
    for (const n of input.nodes) {
      const g = nodeBy.get(n.id), text = compact(g.textContent), b = box(g);
      for (const s of [n.name, ...list(n.description), ...(n.technology ? [n.technology] : []), ...(n.undecided ? [n.undecided] : [])]) if (!text.includes(compact(s))) add(n.id, `대상 문구가 빠졌습니다: ${s}`);
      if (['app', 'store'].includes(n.role) && !n.technology && !text.includes('미정')) add(n.id, '정하지 않은 기술을 미정으로 표시하지 않았습니다.');
      const hull = g.querySelector('rect') || g.querySelector('path');
      if (!hull) { add(n.id, '대상 도형이 없습니다.'); continue; }
      if (n.role === 'store' && !g.querySelector('ellipse')) add(n.id, '저장소가 원통이 아닙니다.');
      const hb = box(hull);
      for (const t of g.querySelectorAll('text')) {
        const q = box(t);
        if (q.x < hb.x + 6 || q.x + q.w > hb.x + hb.w - 6 || q.y < hb.y + 6 || q.y + q.h > hb.y + hb.h - 6) add(n.id, '글자가 도형 밖으로 나가거나 테두리에 붙습니다.');
      }
      const contained = b.x > bb.x && b.y > bb.y && b.x + b.w < bb.x + bb.w && b.y + b.h < bb.y + bb.h;
      const apart = b.x + b.w <= bb.x || b.x >= bb.x + bb.w || b.y + b.h <= bb.y || b.y >= bb.y + bb.h;
      if (['system', 'app', 'store'].includes(n.role) ? !contained : !apart) add(n.id, '책임 경계 안팎이 역할과 다릅니다.');
    }
    const nodeBoxes = input.nodes.map(n => box(nodeBy.get(n.id)));
    for (let i = 0; i < nodeBoxes.length; i++) for (let j = i + 1; j < nodeBoxes.length; j++)
      if (overlap(nodeBoxes[i], nodeBoxes[j], 8)) add(input.nodes[i].id, `대상이 ${input.nodes[j].id}와 겹치거나 너무 가깝습니다.`);

    // relations: identity, direction, label text
    const blockBy = new Map(blockEls.map(l => [Number(l.dataset.edgeBlockIndex), l]));
    const labelBoxes = input.edges.map((_, i) => box(blockBy.get(i) || labelBy.get(i)));
    // each undecided relation has one pill and its reason, each changed one one badge; none without
    input.edges.forEach((e, i) => {
      const block = blockBy.get(i), pills = block ? block.querySelectorAll('[data-undecided-edge]').length : 0, badges = block ? block.querySelectorAll('[data-change-edge]').length : 0;
      if (pills !== (e.undecided === undefined ? 0 : 1)) add(`edges[${i}]`, '관계의 미정 표시가 입력과 다릅니다.');
      if (badges !== (e.change === undefined ? 0 : 1)) add(`edges[${i}]`, '관계의 변경 배지가 입력과 다릅니다.');
      if (e.undecided !== undefined && compact(block?.querySelector('[data-edge-why-index]')?.textContent || '') !== compact(e.undecided)) add(`edges[${i}]`, '관계의 미정 이유가 입력과 다릅니다.');
    });
    const segments = input.edges.map((e, i) => {
      const p = edgeBy.get(i), nums = (p.getAttribute('d').match(/-?\d+(?:\.\d+)?/g) || []).map(Number), pts = [];
      for (let k = 0; k + 1 < nums.length; k += 2) pts.push({x: nums[k], y: nums[k + 1]});
      const segs = pts.slice(1).map((q, k) => ({x1: pts[k].x, y1: pts[k].y, x2: q.x, y2: q.y}));
      if (p.dataset.from !== e.from || p.dataset.to !== e.to) add(`edges[${i}]`, '관계 방향이 입력과 다릅니다.');
      if (p.dataset.kind !== e.kind || p.dataset.pair !== (e.pair === undefined ? undefined : String(e.pair))) add(`edges[${i}]`, '관계 종류나 짝이 입력과 다릅니다.');
      if (p.getAttribute('marker-end') !== (e.change === 'new' ? 'url(#arrow-new)' : e.kind === 'result' ? 'url(#result-arrow)' : 'url(#arrow)') || p.getAttribute('marker-start')) add(`edges[${i}]`, '화살촉이 올바르지 않습니다.');
      if ((e.change === 'new') !== (getComputedStyle(p).stroke === 'rgb(46, 125, 79)')) add(`edges[${i}]`, e.change === 'new' ? '새 관계선이 초록이 아닙니다.' : '새 관계가 아닌데 선이 초록입니다.');
      if (Math.abs(parseFloat(getComputedStyle(p).opacity) - (e.change === 'removed' ? 0.45 : 1)) > 0.02) add(`edges[${i}]`, '선의 흐림이 변경 상태와 다릅니다.');
      if (!segs.length || segs.some(s => s.x1 !== s.x2 && s.y1 !== s.y2)) add(`edges[${i}]`, '관계선이 직각 경로가 아닙니다.');
      if (compact(labelBy.get(i).textContent) !== compact(e.label + (e.technology || ''))) add(`edges[${i}]`, '관계 이름이 입력과 다릅니다.');
      return segs;
    });
    // each wire ends on the real outline of its own nodes and never runs through any card
    const outlineDistance = (node, p) => {
      let best = Infinity;
      for (const s of node.querySelectorAll('rect,path,ellipse')) {
        if (getComputedStyle(s).stroke === 'none') continue;
        const len = s.getTotalLength();
        for (let at = 0; at <= len; at += 0.5) { const q = s.getPointAtLength(at); best = Math.min(best, Math.hypot(q.x - p.x, q.y - p.y)); }
      }
      return best;
    };
    input.edges.forEach((e, i) => {
      const path = edgeBy.get(i), len = path.getTotalLength(), ends = [path.getPointAtLength(0), path.getPointAtLength(len)];
      [e.from, e.to].forEach((id, k) => {
        const node = nodeBy.get(id), b = box(node);
        if (!inside(ends[k], b, 1) || outlineDistance(node, ends[k]) > 1.5) add(`edges[${i}]`, `관계선 ${k ? '끝' : '시작'}이 ${id}의 실제 테두리에 닿지 않습니다.`);
      });
      const internal = [e.from, e.to].every(id => ['system', 'app', 'store'].includes(input.nodes.find(n => n.id === id)?.role));
      if (internal) {
        if (segments[i].some(s => !inside({x: s.x1, y: s.y1}, bb, 0.5) || !inside({x: s.x2, y: s.y2}, bb, 0.5))) add(`edges[${i}]`, '경계 안 두 대상 사이 관계선이 경계 밖으로 나갑니다.');
        const l = labelBoxes[i];
        if (l.x < bb.x || l.y < bb.y || l.x + l.w > bb.x + bb.w || l.y + l.h > bb.y + bb.h) add(`edges[${i}].label`, '경계 안 두 대상 사이 관계 문구가 경계 밖으로 나갑니다.');
      }
      for (const n of input.nodes) {
        const b = box(nodeBy.get(n.id)), own = n.id === e.from || n.id === e.to;
        for (let d = own ? 4 : 0; d <= (own ? len - 4 : len); d += 2) {
          if (inside(path.getPointAtLength(d), b, own ? -1 : 3)) { add(`edges[${i}]`, `관계선이 대상 ${n.id}를 가리거나 너무 가깝게 지납니다.`); break; }
        }
      }
      // wires may cross the dashed line but must not run along it
      for (const s of segments[i]) {
        const horizontal = s.y1 === s.y2, lo = Math.min(horizontal ? s.x1 : s.y1, horizontal ? s.x2 : s.y2), hi = Math.max(horizontal ? s.x1 : s.y1, horizontal ? s.x2 : s.y2);
        const edges = horizontal ? [[bb.y, bb.x, bb.x + bb.w], [bb.y + bb.h, bb.x, bb.x + bb.w]] : [[bb.x, bb.y, bb.y + bb.h], [bb.x + bb.w, bb.y, bb.y + bb.h]];
        const at = horizontal ? s.y1 : s.x1;
        if (edges.some(([line, a, b]) => Math.abs(at - line) < 6 && lo < b && hi > a)) { add(`edges[${i}]`, '관계선이 점선 경계를 따라 겹칩니다.'); break; }
      }
    });
    // the marks of a box (핵심, 미정, the change badge) straddle its top edge and stand clear of every other box, label and wire
    const marks = [...svg.querySelectorAll('[data-core-for],[data-undecided-for],[data-change-for]')];
    const ownerOf = m => m.dataset.coreFor ?? m.dataset.undecidedFor ?? m.dataset.changeFor;
    const expected = input.nodes.reduce((n, x) => n + (x.core ? 1 : 0) + (x.undecided !== undefined ? 1 : 0) + (x.change ? 1 : 0), 0);
    if (marks.length !== expected) add('marks', '상자 위 표시의 수가 입력과 다릅니다.');
    for (const n of input.nodes) {
      const own = marks.filter(m => ownerOf(m) === n.id), nb = box(nodeBy.get(n.id));
      for (const m of own) {
        const b = box(m);
        if (Math.abs(b.y - (nb.y - 12)) > 0.6 || b.x < nb.x || b.x + b.w > nb.x + nb.w) add(n.id, '상자 위 표시가 위 변에 걸쳐 있지 않습니다.');
      }
      const left = own.filter(m => !m.dataset.changeFor).sort((a, c) => box(a).x - box(c).x);
      left.forEach((m, k) => { const b = box(m); if (k === 0 ? Math.abs(b.x - (nb.x + 14)) > 0.6 : box(left[k - 1]).x + box(left[k - 1]).w + 6 > b.x + 0.6) add(n.id, '왼쪽 표시(핵심, 미정)의 자리가 규칙과 다릅니다.'); });
      const right = own.find(m => m.dataset.changeFor);
      if (right && Math.abs(box(right).x + box(right).w - (nb.x + nb.w - 14)) > 0.6) add(n.id, '변경 배지가 위 변 오른쪽 14px에 걸쳐 있지 않습니다.');
      if (left.length && right && box(left.at(-1)).x + box(left.at(-1)).w > box(right).x) add(n.id, '상자 위 표시끼리 겹칩니다.');
    }
    for (const badge of marks) {
      const b = box(badge);
      for (const n of input.nodes) if (n.id !== ownerOf(badge) && overlap(b, box(nodeBy.get(n.id)), 2)) add(n.id, '상자 위 표시가 다른 대상과 겹칩니다.');
      for (let i = 0; i < labelBoxes.length; i++) if (overlap(b, labelBoxes[i], 2)) add(`edges[${i}].label`, '상자 위 표시가 관계 문구와 겹칩니다.');
      for (let i = 0; i < segments.length; i++) for (const s of segments[i]) if (overlap(b, {x: Math.min(s.x1, s.x2), y: Math.min(s.y1, s.y2), w: Math.abs(s.x2-s.x1), h: Math.abs(s.y2-s.y1)}, 4)) add(`edges[${i}]`, '상자 위 표시가 관계선과 겹칩니다.');
    }
    // wires: no shared or touching stretches (crossings are fine)
    for (let i = 0; i < segments.length; i++) for (let j = i + 1; j < segments.length; j++) for (const a of segments[i]) for (const b of segments[j]) {
      const av = a.x1 === a.x2, bv = b.x1 === b.x2, eps = 0.01;
      if (av === bv) {
        const same = av ? Math.abs(a.x1 - b.x1) < eps : Math.abs(a.y1 - b.y1) < eps;
        const lo = av ? Math.max(Math.min(a.y1, a.y2), Math.min(b.y1, b.y2)) : Math.max(Math.min(a.x1, a.x2), Math.min(b.x1, b.x2));
        const hi = av ? Math.min(Math.max(a.y1, a.y2), Math.max(b.y1, b.y2)) : Math.min(Math.max(a.x1, a.x2), Math.max(b.x1, b.x2));
        if (same && lo <= hi) add(`edges[${i}]`, `관계 ${i + 1}과 ${j + 1}의 선이 겹치거나 닿습니다.`);
      } else {
        const vs = av ? a : b, hs = av ? b : a;
        const within = (n, p, q) => n > Math.min(p, q) + eps && n < Math.max(p, q) - eps, on = (n, p, q) => n >= Math.min(p, q) - eps && n <= Math.max(p, q) + eps;
        if (on(vs.x1, hs.x1, hs.x2) && on(hs.y1, vs.y1, vs.y2) && !(within(vs.x1, hs.x1, hs.x2) && within(hs.y1, vs.y1, vs.y2))) add(`edges[${i}]`, `관계 ${i + 1}과 ${j + 1}의 선이 끝에서 닿습니다.`);
      }
    }
    // labels: no overlap with each other or with cards
    for (let i = 0; i < labelBoxes.length; i++) {
      for (let j = i + 1; j < labelBoxes.length; j++) if (overlap(labelBoxes[i], labelBoxes[j], 2)) add(`edges[${i}].label`, `관계 ${i + 1}과 ${j + 1}의 이름이 겹칩니다.`);
      input.nodes.forEach((n, k) => { if (overlap(labelBoxes[i], nodeBoxes[k], 2)) add(`edges[${i}].label`, `관계 ${i + 1}의 이름이 대상 ${n.id}와 겹칩니다.`); });
    }
    // every drawn stroke (wires, dashed boundary, card borders, cylinder rim) against every text
    const strokes = [...svg.querySelectorAll('path,rect,line,polyline,ellipse')].filter(e => !e.closest('defs') && getComputedStyle(e).stroke !== 'none');
    const describeShape = s => s.dataset.edgeIndex !== undefined ? `edges[${s.dataset.edgeIndex}]` : s.dataset.boundaryId !== undefined ? `boundary ${s.dataset.boundaryId}` : s.closest('[data-node-id]')?.dataset.nodeId || '범례';
    for (const s of strokes) {
      if (typeof s.getTotalLength !== 'function') continue;
      const sb = box(s), near = textBoxes.filter(t => {
        const badge = t.t.closest('[data-core-for],[data-undecided-for],[data-change-for]');
        if (badge && (s === badge.querySelector('rect') || s.closest('[data-node-id]')?.dataset.nodeId === ownerOf(badge))) return false;
        const edgePill = t.t.closest('[data-undecided-edge],[data-change-edge]');
        if (edgePill && s === edgePill.querySelector('rect')) return false;
        return overlap(sb, t.b, 4);
      });
      if (!near.length) continue;
      const len = s.getTotalLength(), hit = new Set();
      for (let d = 0; d <= len; d += 1.5) {
        const p = s.getPointAtLength(d);
        for (const t of near) if (!hit.has(t) && inside(p, t.b, 3)) { hit.add(t); add(describeShape(s), `선이 글자 "${t.t.textContent.slice(0, 24)}"를 가리거나 너무 가깝습니다.`); }
      }
    }
    return issues;
  }

  return {
    wrapText,
    measure,
    trial(args) {
      const svg = build(args);
      document.body.replaceChildren(svg);
      const issues = check({...args, svg});
      document.body.replaceChildren();
      return issues;
    },
    serialize: args => new XMLSerializer().serializeToString(build(args)),
    verify: args => check({...args, svg: document.documentElement}),
  };
}
