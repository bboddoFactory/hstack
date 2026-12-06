// Browser-side tools for flowcharts: measure the texts, serialize the SVG, check the finished SVG. The function is
// stringified and evaluated inside Chrome, so it must stay self-contained.
export function flowchartDom() {
  const ns = 'http://www.w3.org/2000/svg';

  function measure({input, font, domSource, legendText, badgeSource}) {
    const ctx = document.createElement('canvas').getContext('2d');
    const {wrapText} = (0, eval)(`(${domSource})`)();
    const {badgeWidths} = (0, eval)(`(${badgeSource})`)();
    const width = (s, size, weight) => { ctx.font = `${weight} ${size}px ${JSON.stringify(font)}`; return Math.ceil(ctx.measureText(s).width); };
    const lines = (s, size, weight, max) => wrapText(ctx, font, s, size, weight, max).lines.map(l => ({s: l, w: width(l, size, weight)}));
    const list = v => v === undefined ? [] : Array.isArray(v) ? v : [v];
    const pill = width('미정', 14, 650) + 18;
    return {
      pill,
      lanes: input.lanes.map(l => width(l.name, 16, 650)),
      // the words of a step: its name, then the description, then the reason it is undecided (a style each)
      steps: input.steps.map(s => {
        const max = s.kind === 'task' ? 166 : 420, name = s.name === undefined ? [] : lines(s.name, s.kind === 'task' ? 16 : 15, 550, max);
        return {
          number: s.number === undefined ? null : width(s.number, 14, 500),
          lines: [...name.map(l => ({...l, style: 'name'})), ...list(s.description).flatMap((t, k) => lines(t, 14, 500, max).map(l => ({...l, style: 'desc', group: `d${k}`}))),
            ...(s.undecided ? lines(s.undecided, 14, 500, max).map(l => ({...l, style: 'why', group: 'why'})) : [])],
        };
      }),
      // a label block: [미정 pill] the words, and under them the reason
      labels: input.edges.map(e => {
        if (e.label === undefined) return null;
        const ls = lines(e.label, 14, 600, 86), tw = Math.max(...ls.map(l => l.w)), whys = e.undecided ? lines(e.undecided, 14, 500, 160) : [];
        const bundle = e.undecided ? pill + 6 + tw : tw;
        return {lines: ls, tw, whys, pill: e.undecided ? pill : 0, rows: ls.length + whys.length, w: Math.max(bundle, ...whys.map(l => l.w))};
      }),
      notes: input.steps.map(s => { if (s.note === undefined) return null; const ls = lines(s.note, 14, 500, 200); return {lines: ls, w: Math.max(...ls.map(l => l.w))}; }),
      badges: badgeWidths(width),
      legend: Object.fromEntries(Object.entries(legendText).map(([k, t]) => [k, width(t, 15, 500)])),
    };
  }

  function build({geo, font, badgeSource, colors}) {
    const el = (tag, attrs, parent) => { const node = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v); if (parent) parent.appendChild(node); return node; };
    const text = (parent, content, x, y, size, weight, fill, attrs = {}) => { const node = el('text', {x, y, 'font-family': font, 'font-size': size, 'font-weight': weight, fill, ...attrs}, parent); node.textContent = content; return node; };
    const C = colors.C, LINE = C.line, INK = C.ink, MUTED = C.muted;
    const svg = el('svg', {xmlns: ns, class: colors.root, width: geo.width, height: geo.height, viewBox: `0 0 ${geo.width} ${geo.height}`});
    el('title', {}, svg).textContent = geo.title;

    const defs = el('defs', {}, svg);
    el('style', {}, defs).textContent = colors.style;
    el('rect', {x: 0, y: 0, width: geo.width, height: geo.height, fill: C.paper}, svg);
    const arrow = (id, fill) => el('path', {d: 'M0 0 L10 5 L0 10Z', fill}, el('marker', {id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto'}, defs));
    arrow('arrow', LINE);
    for (const color of new Set(geo.edges.filter(e => e.color).map(e => e.color))) arrow(`arrow-${color.replace(/\W/g, '')}`, color);
    const drawBadge = (0, eval)(`(${badgeSource})`)().badgeDrawer({el, text, C});
    // A wrapped 14px text is one <text> of tspans; each line but the last keeps its space, so the text reads as it was
    // written. A trailing space widens a centred line, so those lines move half a space right to stay centred.
    const space = (() => { const c = document.createElement('canvas').getContext('2d'); c.font = `500 14px ${JSON.stringify(font)}`; return c.measureText(' ').width; })();
    const wrapped = (parent, lines, anchor, fill, attrs) => {
      const t = el('text', {'font-family': font, 'font-size': 14, 'font-weight': 500, fill, 'text-anchor': anchor, ...attrs}, parent);
      lines.forEach((l, k) => { const last = k === lines.length - 1; el('tspan', {x: anchor === 'middle' && !last ? l.x + space / 2 : l.x, y: l.y}, t).textContent = last ? l.s : `${l.s} `; });
    };
    // the yellow "미정" pill (24px, like the change badges) and the words of the reason beside it
    const WHY = C.noteInk;
    const pill = (parent, x, y, w) => {
      el('rect', {x, y, width: w, height: 24, rx: 12, fill: C.note, stroke: C.noteEdge, 'stroke-width': 1.5}, parent);
      text(parent, '미정', x + w / 2, y + 16.48, 14, 650, WHY, {'text-anchor': 'middle'});
    };
    if (geo.legend.length) {
      const legend = el('g', {'data-legend': ''}, defs);
      for (const item of geo.legend) {
        const textX = item.badge ? 2 + item.badge + 10 : 46;
        const symbol = el('symbol', {'data-legend-item': item.name, viewBox: `0 0 ${textX + item.w + 4} 36`}, legend);
        const ring = {fill: C.paper, stroke: C.edge};
        if (item.name === 'start') el('circle', {cx: 18, cy: 18, r: 12, 'stroke-width': 1.8, ...ring}, symbol);
        if (item.name === 'end') el('circle', {cx: 18, cy: 18, r: 12, 'stroke-width': 4.5, ...ring}, symbol);
        if (item.name === 'decision') el('polygon', {points: '18,5 31,18 18,31 5,18', 'stroke-width': 1.8, ...ring}, symbol);
        if (item.name === 'parallel') { el('polygon', {points: '18,5 31,18 18,31 5,18', 'stroke-width': 1.8, ...ring}, symbol); el('path', {d: 'M 11 18 H 25 M 18 11 V 25', fill: 'none', stroke: LINE, 'stroke-width': 2.4}, symbol); }
        if (item.name === 'number') text(symbol, '12a', 18, 23, 14, 500, MUTED, {'text-anchor': 'middle'});
        if (item.name === 'loop') { el('path', {d: 'M 4 18 H 30', fill: 'none', stroke: C.loopOrange, 'stroke-width': 1.8}, symbol); el('path', {d: 'M 36 18 L 27 13.5 L 27 22.5Z', fill: C.loopOrange}, symbol); }
        if (item.name === 'note') el('path', {d: 'M 6 5 h 18 l 6 6 v 16 h -24 Z M 24 5 v 6 h 6', fill: C.paper, stroke: C.edge, 'stroke-width': 1.3}, symbol);
        if (item.name === 'undecided') pill(symbol, 2, 6, item.badge);
        else if (item.badge) drawBadge(symbol, item.name.slice(7), 2, 6, item.badge, {bare: true});
        text(symbol, item.text, textX, 23.5, 15, 500, MUTED);
      }
    }

    for (const lane of geo.lanes) {
      const g = el('g', {'data-lane': lane.id}, svg);
      el('rect', {'data-lane-area': '', x: lane.x, y: lane.y, width: lane.w, height: lane.h, fill: C.paper, stroke: C.soft, 'stroke-width': 1.5}, g);
      if (lane.head) {
        el('rect', {x: lane.x, y: lane.y, width: lane.w, height: lane.head, fill: C.alt, stroke: C.soft, 'stroke-width': 1.5}, g);
        text(g, lane.name, lane.nameX, lane.nameY, 16, 650, INK, {'data-lane-name': '', 'text-anchor': 'middle'});
      }
    }
    for (const e of geo.edges)
      el('path', {d: e.points.map(([x, y], i) => `${i ? 'L' : 'M'} ${x} ${y}`).join(' '), fill: 'none', stroke: e.color || LINE, 'stroke-width': 1.8, 'marker-end': e.color ? `url(#arrow-${e.color.replace(/\W/g, '')})` : 'url(#arrow)',
        'data-edge': e.i, 'data-from': e.from, 'data-to': e.to, 'data-edge-kind': e.kind, ...(e.kind === 'loop' ? {'data-track': e.track} : {}), ...(e.change === 'removed' ? {opacity: 0.45} : {})}, svg);
    for (const s of geo.steps) {
      const g = el('g', {'data-step': s.id, 'data-kind': s.kind}, svg), b = s.shape, style = {fill: C.paper, stroke: s.color || C.edge, 'stroke-width': s.stroke, 'data-step-shape': ''};
      if (b.type === 'circle') el('circle', {cx: b.cx, cy: b.cy, r: b.w / 2, ...style}, g);
      else if (b.type === 'diamond') el('polygon', {points: `${b.cx},${b.y} ${b.x + b.w},${b.cy} ${b.cx},${b.y + b.h} ${b.x},${b.cy}`, ...style}, g);
      else el('rect', {x: b.x, y: b.y, width: b.w, height: b.h, rx: 10, ...style}, g);
      if (s.kind === 'parallel') el('path', {d: `M ${b.cx - 11} ${b.cy} H ${b.cx + 11} M ${b.cx} ${b.cy - 11} V ${b.cy + 11}`, fill: 'none', stroke: LINE, 'stroke-width': 3}, g);
      if (s.bg) el('rect', {x: s.bg.x, y: s.bg.y, width: s.bg.w, height: s.bg.h, fill: C.paper}, g);
      if (s.number) text(g, s.number.s, s.number.x, s.number.y, 14, 500, MUTED, {'text-anchor': s.number.anchor, 'data-step-number': ''});
      const joined = new Map();   // a description or a reason is one text of tspans, wherever it wraps
      for (const n of s.names) {
        if (n.style === 'name') text(g, n.s, n.x, n.y, n.size, 550, s.struck ? MUTED : INK, {'text-anchor': n.anchor, 'data-step-name': '', ...(s.struck ? {'text-decoration': 'line-through'} : {})});
        else joined.set(n.group, [...(joined.get(n.group) || []), n]);
      }
      for (const lines of joined.values()) wrapped(g, lines.map(n => ({s: n.s, x: n.x, y: n.y})), lines[0].anchor, lines[0].style === 'why' ? WHY : INK, {[lines[0].style === 'why' ? 'data-step-why' : 'data-step-desc']: ''});
    }
    for (const s of geo.steps) if (s.note) {
      const n = s.note, g = el('g', {'data-note': s.id}, svg);
      el('path', {'data-note-link': s.id, d: `M ${n.link[0][0]} ${n.link[0][1]} L ${n.link[1][0]} ${n.link[1][1]}`, fill: 'none', stroke: LINE, 'stroke-width': 1.2, 'stroke-dasharray': '4 3'}, g);
      el('path', {'data-note-box': '', d: `M ${n.x} ${n.y} H ${n.x + n.w - 14} L ${n.x + n.w} ${n.y + 14} V ${n.y + n.h} H ${n.x} Z M ${n.x + n.w - 14} ${n.y} V ${n.y + 14} H ${n.x + n.w}`, fill: C.paper, stroke: C.edge, 'stroke-width': 1.2}, g);
      for (const l of n.lines) text(g, l.s, l.x, l.y, 14, 500, INK);
    }
    for (const s of geo.steps) {
      if (s.badge) drawBadge(svg, s.badge.change, s.badge.x, s.badge.y, s.badge.w, {target: `step:${s.id}`, height: s.badge.h});
      if (s.pill) pill(el('g', {'data-undecided-badge': `step:${s.id}`}, svg), s.pill.x, s.pill.y, s.pill.w);
    }
    for (const e of geo.edges) if (e.label) {
      const l = e.label, g = el('g', {'data-edge-label': e.i}, svg);
      el('rect', {x: l.x, y: l.y, width: l.w, height: l.h, fill: C.paper}, g);
      // with a pill the first row is 24px tall (the pill) and the rows under it start 7px lower
      l.lines.forEach((line, k) => text(g, line, l.textCx, l.y + 2 + 17 * k + 12.5 + (l.pill ? (k ? 7 : 5) : 0), 14, 600, l.color || MUTED, {'text-anchor': 'middle'}));
      if (l.pill) {
        const u = el('g', {'data-undecided-badge': `edge:${e.i}`}, svg);
        pill(u, l.pill.x, l.y + 2, l.pill.w);
        wrapped(u, l.whys.map((line, k) => ({s: line, x: l.x + l.w / 2, y: l.y + 2 + 17 * (l.lines.length + k) + 12.5 + 7})), 'middle', WHY, {'data-edge-why': e.i});
      }
    }
    for (const e of geo.edges) if (e.badge) drawBadge(svg, e.badge.change, e.badge.x, e.badge.y, e.badge.w, {target: `edge:${e.i}`, height: 22});
    return svg;
  }

  function verify(svg, input, readsSource, badgeSource) {
    const issues = [], add = (target, message) => issues.push({target, message});
    const vb = svg.viewBox.baseVal, canvas = {x: 0, y: 0, w: vb.width, h: vb.height};
    const box = el => {
      const b = el.getBBox(), m = svg.getScreenCTM().inverse().multiply(el.getScreenCTM());
      const ps = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].map(([x, y]) => { const p = svg.createSVGPoint(); p.x = x; p.y = y; return p.matrixTransform(m); });
      const x = Math.min(...ps.map(p => p.x)), y = Math.min(...ps.map(p => p.y));
      return {x, y, w: Math.max(...ps.map(p => p.x)) - x, h: Math.max(...ps.map(p => p.y)) - y};
    };
    const inside = (a, b) => a.x >= b.x - .5 && a.y >= b.y - .5 && a.x + a.w <= b.x + b.w + .5 && a.y + a.h <= b.y + b.h + .5;
    const overlaps = (a, b, pad = 0) => a.x < b.x + b.w - pad && b.x < a.x + a.w - pad && a.y < b.y + b.h - pad && b.y < a.y + a.h - pad;
    const live = sel => [...svg.querySelectorAll(sel)].filter(e => !e.closest('defs'));
    const named = (sel, attr, id) => live(sel).filter(e => e.getAttribute(attr) === id);
    const points = p => {
      const m = svg.getScreenCTM().inverse().multiply(p.getScreenCTM()), out = [];
      let x = 0, y = 0;
      for (const [, cmd, rest] of p.getAttribute('d').matchAll(/([MLHV])([^MLHVZ]*)/g)) {
        const v = rest.trim().split(/[\s,]+/).filter(Boolean).map(Number);
        const push = () => { const q = svg.createSVGPoint(); q.x = x; q.y = y; const r = q.matrixTransform(m); out.push([r.x, r.y]); };
        if (cmd === 'H') for (const a of v) { x = a; push(); }
        else if (cmd === 'V') for (const a of v) { y = a; push(); }
        else for (let k = 0; k < v.length; k += 2) { x = v[k]; y = v[k + 1]; push(); }
      }
      return out;
    };
    const overlap1 = (a0, a1, b0, b1) => Math.min(Math.max(a0, a1), Math.max(b0, b1)) - Math.max(Math.min(a0, a1), Math.min(b0, b1));

    for (const t of live('text')) if (parseFloat(getComputedStyle(t).fontSize) < 14) add(t.textContent, '글자가 14px보다 작습니다.');
    for (const e of live('text,rect,path,circle,polygon')) if (!inside(box(e), canvas)) add(e.tagName, '그림이 캔버스 밖에 있습니다.');

    // lanes in input order, side by side
    const lanes = live('g[data-lane]');
    if (lanes.map(g => g.getAttribute('data-lane')).join('\n') !== input.lanes.map(l => l.id).join('\n')) add('lanes', '레인이 입력의 순서와 다릅니다.');
    const area = id => { const g = named('g[data-lane]', 'data-lane', id)[0]; return g && box(g.querySelector('[data-lane-area]')); };
    lanes.forEach((g, k) => { if (k && box(g.querySelector('[data-lane-area]')).x < box(lanes[k - 1].querySelector('[data-lane-area]')).x + box(lanes[k - 1].querySelector('[data-lane-area]')).w - 1) add(g.getAttribute('data-lane'), '레인이 겹칩니다.'); });

    // steps: each once, in its lane, boxes hold their words, words stay clear of foreign shapes and of each other
    const shapes = new Map(), words = [];
    input.steps.forEach((s, i) => {
      const g = named('g[data-step]', 'data-step', s.id);
      if (g.length !== 1 || g[0].getAttribute('data-kind') !== s.kind) return add(`steps[${i}]`, '단계가 입력대로 한 번 그려지지 않았습니다.');
      const shape = box(g[0].querySelector('[data-step-shape]')), lane = area(s.lane);
      shapes.set(s.id, shape);
      if (!lane || shape.x < lane.x - .5 || shape.x + shape.w > lane.x + lane.w + .5) add(`steps[${i}]`, '단계가 자기 레인 밖에 있습니다.');
      for (const t of g[0].querySelectorAll('text')) {
        const b = box(t); words.push({b, owner: s.id, s: t.textContent});
        if (s.kind === 'task' && !inside(b, shape)) add(`steps[${i}]`, '글자가 상자 밖에 있습니다.');
        if (s.kind !== 'task' && b.x < shape.x + shape.w) add(`steps[${i}]`, '글자가 도형 오른쪽에 있지 않습니다.');
      }
    });
    const ids = input.steps.map(s => s.id);
    ids.forEach((id, k) => { if (k && shapes.has(id) && shapes.has(ids[k - 1]) && shapes.get(id).y + shapes.get(id).h <= shapes.get(ids[k - 1]).y + .5) add(id, '뒤 단계가 앞 단계보다 위에 그려졌습니다.'); });
    ids.forEach((a, i) => ids.slice(i + 1).forEach(b => { if (shapes.has(a) && shapes.has(b) && overlaps(shapes.get(a), shapes.get(b))) add(a, '단계가 겹칩니다.'); }));
    for (const t of live('text')) if (!t.closest('g[data-step]') && !t.closest('[data-edge-label]') && !t.closest('g[data-lane]') && !t.closest('[data-note]') && !t.closest('[data-change-badge]') && !t.closest('[data-undecided-badge]') && t.parentNode !== svg) add(t.textContent, '알 수 없는 글자입니다.');
    for (const t of live('g[data-lane] text')) words.push({b: box(t), owner: 'lane', s: t.textContent});
    for (const g of live('[data-edge-label]')) words.push({b: box(g), owner: `label:${g.getAttribute('data-edge-label')}`, s: g.textContent});
    const {exclusive, readsOf} = (0, eval)(`(${readsSource})`)();   // the layout's rule for words beside a line, the same function
    // notes: one box per noted task, to its right, 14px, tied by a dashed line (4 3) from the task's right side; change badges:
    // one per marked step or edge, a word of their own, green or grey
    const LINE_RGB = 'rgb(113, 128, 149)', {WORD} = (0, eval)(`(${badgeSource})`)(), GREEN_RGB = 'rgb(46, 125, 79)', MUTED_RGB = 'rgb(82, 97, 115)';
    const noted = input.steps.filter(s => s.note !== undefined), noteBoxes = [];
    if (live('g[data-note]').length !== noted.length) add('notes', '메모 수가 입력과 다릅니다.');
    for (const s of noted) {
      const g = named('g[data-note]', 'data-note', s.id)[0], shape = shapes.get(s.id);
      if (!g || !shape) { add(`steps[${input.steps.indexOf(s)}].note`, '메모가 입력대로 그려지지 않았습니다.'); continue; }
      const boxEl = g.querySelector('[data-note-box]'), link = g.querySelector('[data-note-link]'), b = box(boxEl), at = `steps[${input.steps.indexOf(s)}].note`;
      noteBoxes.push({id: s.id, b});
      if ([...g.querySelectorAll('text')].map(t => t.textContent).join('').replace(/\s+/g, '') !== s.note.replace(/\s+/g, '')) add(at, '메모 글이 입력과 다릅니다.');
      for (const t of g.querySelectorAll('text')) { words.push({b: box(t), owner: `note:${s.id}`, s: t.textContent}); if (parseFloat(getComputedStyle(t).fontSize) !== 14) add(at, '메모 글은 14px이어야 합니다.'); if (!inside(box(t), b)) add(at, '메모 글이 상자 밖에 있습니다.'); }
      if (b.x < shape.x + shape.w) add(at, '메모가 단계 오른쪽에 있지 않습니다.');
      if (getComputedStyle(boxEl).stroke !== LINE_RGB) add(at, '메모 테두리가 선 색이 아닙니다.');
      if (!link || !/^4[ ,]+3$/.test(link.getAttribute('stroke-dasharray') || '')) add(at, '메모 점선이 (4 3)이 아닙니다.');
      else { const pl = points(link); if (Math.abs(pl[0][0] - (shape.x + shape.w)) > 2.5 || pl[0][1] <= shape.y || pl[0][1] >= shape.y + shape.h || Math.abs(pl.at(-1)[0] - b.x) > 2.5) add(at, '메모 점선이 단계 오른쪽 변에서 메모까지 이어지지 않습니다.'); }
      for (const [id, o] of shapes) if (overlaps(b, o, 1)) add(at, `메모가 단계 위에 있습니다: ${id}`);
    }
    noteBoxes.forEach((a, i) => noteBoxes.slice(i + 1).forEach(o => { if (overlaps(a.b, o.b, 1)) add(`steps[${input.steps.findIndex(s => s.id === a.id)}].note`, '메모끼리 겹칩니다.'); }));
    const badgeOf = target => live('[data-change-badge]').filter(g => g.getAttribute('data-change-badge') === target);
    const pillOf = target => live('[data-undecided-badge]').filter(g => g.getAttribute('data-undecided-badge') === target);
    const undecided = [...input.steps.map((s, i) => [`steps[${i}]`, `step:${s.id}`, s.undecided]), ...input.edges.map((e, i) => [`edges[${i}]`, `edge:${i}`, e.undecided])];
    if (live('[data-undecided-badge]').length !== undecided.filter(u => u[2] !== undefined).length) add('undecided', '미정 표시 수가 입력과 다릅니다.');
    for (const [at, target, why] of undecided) {
      const found = pillOf(target);
      if (why === undefined) { if (found.length) add(at, '미정이 아닌데 미정 표시가 있습니다.'); continue; }
      if (found.length !== 1 || !found[0].textContent.startsWith('미정')) { add(at, '미정 표시가 입력대로 한 번 그려지지 않았습니다.'); continue; }
      if (target.startsWith('edge:')) { if (found[0].textContent.replace(/\s+/g, '') !== ('미정' + why).replace(/\s+/g, '')) add(at, '미정 이유가 입력과 다릅니다.'); }
      else {
        const g = named('g[data-step]', 'data-step', target.slice(5))[0], reason = g && [...g.querySelectorAll('[data-step-why]')].map(t => t.textContent).join('');
        if (reason === undefined || reason.replace(/\s+/g, '') !== why.replace(/\s+/g, '')) add(at, '미정 이유가 입력과 다릅니다.');
        if (g && getComputedStyle(g.querySelector('[data-step-why]') || g).fill !== 'rgb(103, 67, 11)') add(at, '미정 이유의 글자색이 미정 글자색이 아닙니다.');
      }
      if (getComputedStyle(found[0].querySelector('rect')).fill !== 'rgb(255, 245, 223)') add(at, '미정 알약 바탕이 규칙과 다릅니다.');
      if (getComputedStyle(found[0].querySelector('rect')).stroke !== 'rgb(160, 123, 54)') add(at, '미정 알약 테두리가 규칙과 다릅니다.');
      if (target.startsWith('step:')) words.push({b: box(found[0]), owner: target.slice(5), s: found[0].textContent});   // an edge's pill stands inside its label's box
    }
    const marked = [...input.steps.map((s, i) => [`steps[${i}]`, `step:${s.id}`, s.change]), ...input.edges.map((e, i) => [`edges[${i}]`, `edge:${i}`, e.change])];
    if (live('[data-change-badge]').length !== marked.filter(m => m[2]).length) add('badges', '변경 배지 수가 입력과 다릅니다.');
    for (const [at, target, change] of marked) {
      const found = badgeOf(target);
      if (!change) { if (found.length) add(at, '변경 표시가 없는데 배지가 있습니다.'); continue; }
      if (found.length !== 1 || found[0].textContent.trim() !== WORD[change]) { add(at, '변경 배지가 입력대로 한 번 그려지지 않았습니다.'); continue; }
      words.push({b: box(found[0]), owner: target.startsWith('step:') ? target.slice(5) : `badge:${target}`, s: found[0].textContent});   // a step's badge may sit on its own step
      if (getComputedStyle(found[0].querySelector('rect')).fill !== (change === 'removed' ? 'rgb(255, 255, 255)' : GREEN_RGB)) add(at, '변경 배지 색이 규칙과 다릅니다.');
    }
    input.steps.forEach((s, i) => {
      const g = named('g[data-step]', 'data-step', s.id)[0];
      if (!g) return;
      const stroke = getComputedStyle(g.querySelector('[data-step-shape]')).stroke, name = g.querySelector('[data-step-name]');
      if ((s.change === 'new') !== (stroke === GREEN_RGB)) add(`steps[${i}]`, s.change === 'new' ? '새 단계의 테두리가 초록이 아닙니다.' : '새 단계가 아닌데 테두리가 초록입니다.');
      if (name && (s.change === 'removed') !== (getComputedStyle(name).textDecorationLine.includes('line-through') && getComputedStyle(name).fill === MUTED_RGB)) add(`steps[${i}]`, '없어지는 단계의 이름이 보조색 + 취소선이 아닙니다.');
    });
    words.forEach((w, i) => {
      for (const [id, shape] of shapes) if (id !== w.owner && overlaps(w.b, shape, 1)) add(w.s, '글자가 다른 단계 위에 있습니다.');
      for (const o of words.slice(i + 1)) if (overlaps(w.b, o.b, 1)) add(w.s, `글자가 다른 글자와 겹칩니다: ${o.s}`);
    });

    // edges: each once, from its own step to its own step, right angles, clear of shapes and words
    const onBorder = (p, b, t = 2.5) => p[0] >= b.x - t && p[0] <= b.x + b.w + t && p[1] >= b.y - t && p[1] <= b.y + b.h + t &&
      (Math.abs(p[0] - b.x) <= t || Math.abs(p[0] - b.x - b.w) <= t || Math.abs(p[1] - b.y) <= t || Math.abs(p[1] - b.y - b.h) <= t);
    const horizontal = ([a, b]) => Math.abs(a[1] - b[1]) < .5, vertical = ([a, b]) => Math.abs(a[0] - b[0]) < .5;
    const through = ([a, b], r, pad = .5) => horizontal([a, b])
      ? a[1] > r.y + pad && a[1] < r.y + r.h - pad && overlap1(a[0], b[0], r.x + pad, r.x + r.w - pad) > 0
      : a[0] > r.x + pad && a[0] < r.x + r.w - pad && overlap1(a[1], b[1], r.y + pad, r.y + r.h - pad) > 0;
    const drawn = input.edges.map((e, i) => {
      const found = named('path[data-edge]', 'data-edge', String(i));
      if (found.length !== 1) { add(`edges[${i}]`, '연결이 입력대로 한 번 그려지지 않았습니다.'); return null; }
      const p = found[0], pts = points(p), segs = pts.slice(1).map((q, k) => [pts[k], q]).filter(([a, b]) => a[0] !== b[0] || a[1] !== b[1]);
      if (p.getAttribute('data-from') !== e.from || p.getAttribute('data-to') !== e.to) add(`edges[${i}]`, '연결의 출발·도착이 입력과 다릅니다.');
      if (!(p.getAttribute('marker-end') || '').startsWith('url(')) add(`edges[${i}]`, '화살촉이 없습니다.');
      if (!segs.length || !segs.every(s => horizontal(s) || vertical(s))) add(`edges[${i}]`, '선이 직각이 아닙니다.');
      if (!shapes.has(e.from) || !shapes.has(e.to) || !pts.length || !onBorder(pts[0], shapes.get(e.from)) || !onBorder(pts.at(-1), shapes.get(e.to))) add(`edges[${i}]`, '선이 입력의 출발·도착 단계 도형에 닿지 않습니다.');
      for (const s of segs) {
        for (const [id, shape] of shapes) if (through(s, shape)) add(`edges[${i}]`, `선이 단계를 지납니다: ${id}`);
        for (const w of words) if (w.owner !== `label:${i}` && through(s, w.b, 1)) add(`edges[${i}]`, `선이 글자를 지납니다: ${w.s}`);
        for (const n of noteBoxes) if (through(s, n.b)) add(`edges[${i}]`, `선이 메모를 지납니다: ${n.id}`);
      }
      return {e, segs};
    });
    drawn.forEach((a, i) => drawn.slice(i + 1).forEach((b, k) => {
      if (!a || !b || a.e.from === b.e.from || a.e.to === b.e.to) return;
      for (const s of a.segs) for (const t of b.segs)
        if ((horizontal(s) && horizontal(t) && Math.abs(s[0][1] - t[0][1]) < 3 && overlap1(s[0][0], s[1][0], t[0][0], t[1][0]) > 1.5) ||
            (vertical(s) && vertical(t) && Math.abs(s[0][0] - t[0][0]) < 3 && overlap1(s[0][1], s[1][1], t[0][1], t[1][1]) > 1.5)) add(`edges[${i}]`, `서로 다른 연결이 나란히 달립니다: edges[${i + 1 + k}]`);
    }));

    // loops (an edge to an earlier step): leave the step on its left, climb a track left of every step, enter the target on
    // its left going right; the colour follows the track (inner first) and is worn by line, arrowhead and arrival label
    const TRACKS = ['rgb(194, 65, 12)', 'rgb(123, 47, 190)', 'rgb(23, 32, 44)'];
    const order = new Map(input.steps.map((s, k) => [s.id, k]));
    const leftmost = Math.min(Infinity, ...[...shapes.values()].map(b => b.x));
    const risers = [];
    input.edges.forEach((e, i) => {
      const found = named('path[data-edge]', 'data-edge', String(i))[0];
      if (!found) return;
      const loop = order.get(e.to) < order.get(e.from), want = loop ? 'loop' : 'forward';
      if (found.getAttribute('data-edge-kind') !== want) add(`edges[${i}]`, '연결 종류(앞으로/되돌림)가 입력의 순서와 다릅니다.');
      const stroke = getComputedStyle(found).stroke, mark = document.getElementById(((found.getAttribute('marker-end') || '').match(/#([^)]+)\)/) || [])[1] || ''), head = mark && mark.querySelector('path,polygon');
      const fresh = e.change === 'new', fade = getComputedStyle(found).opacity;
      if (Math.abs(parseFloat(fade) - (e.change === 'removed' ? 0.45 : 1)) > 0.02) add(`edges[${i}]`, '선의 흐림이 변경 상태와 다릅니다.');
      if (fresh && stroke !== GREEN_RGB) add(`edges[${i}]`, '새 연결의 선이 초록이 아닙니다.');
      if (!loop) { if (stroke !== (fresh ? GREEN_RGB : LINE_RGB)) add(`edges[${i}]`, fresh ? '새 연결의 선이 초록이 아닙니다.' : '앞으로 가는 선의 색이 선 색이 아닙니다.'); if (!head || getComputedStyle(head).fill !== stroke) add(`edges[${i}]`, '화살촉 색이 선과 다릅니다.'); return; }
      const t = Number(found.getAttribute('data-track'));
      if (stroke !== (fresh ? GREEN_RGB : TRACKS[t % 3])) add(`edges[${i}]`, fresh ? '새 반복선이 초록이 아닙니다.' : '반복선의 색이 트랙 순서와 다릅니다.');
      if (!head || getComputedStyle(head).fill !== stroke) add(`edges[${i}]`, '반복선의 화살촉 색이 선과 다릅니다.');
      const pts = points(found), src = shapes.get(e.from), dst = shapes.get(e.to), segs = pts.slice(1).map((q, k) => [pts[k], q]).filter(([a, b]) => a[0] !== b[0] || a[1] !== b[1]);
      if (!src || !dst || !segs.length) return;
      if (Math.abs(pts[0][0] - src.x) > 2.5) add(`edges[${i}]`, '반복선이 출발 단계의 왼쪽에서 나오지 않습니다.');
      const rise = segs.filter(vertical).sort((a, b) => Math.abs(b[0][1] - b[1][1]) - Math.abs(a[0][1] - a[1][1]))[0];
      if (!rise || rise[0][0] >= leftmost) add(`edges[${i}]`, '반복선의 통로가 모든 단계보다 왼쪽에 있지 않습니다.');
      else risers.push({i, t, x: rise[0][0], y0: Math.min(rise[0][1], rise[1][1]), y1: Math.max(rise[0][1], rise[1][1])});
      const into = segs.at(-1), label = named('[data-edge-label]', 'data-edge-label', String(i))[0], top = !horizontal(into);   // top: a small shape that also sends a loop out takes it at its top vertex
      if (label && getComputedStyle(label.querySelector('text')).fill !== stroke) add(`edges[${i}].label`, '도착 라벨의 색이 반복선과 다릅니다.');
      if (!top && (!(into[0][0] < into[1][0]) || Math.abs(into[1][0] - dst.x) > 2.5 || into[1][1] <= dst.y || into[1][1] >= dst.y + dst.h)) add(`edges[${i}]`, '반복선이 대상 단계의 왼쪽으로 들어가지 않습니다.');
      // the arrival label stands on the last level piece only this loop runs along (the loops into one small shape each have one
      // before they meet), just above it, between the climbing line and the target
      if (label && rise) {
        const b = box(label), others = drawn.filter((o, k) => o && k !== i).flatMap(o => o.segs), mine = drawn[i].segs.flatMap(sg => exclusive(sg, others)).filter(horizontal).at(-1);
        if (!mine) add(`edges[${i}].label`, '반복선에 자기만 쓰는 도착 가로 토막이 없습니다.');
        else {
          const y = mine[0][1], x0 = Math.min(mine[0][0], mine[1][0]), x1 = Math.max(mine[0][0], mine[1][0]);
          if (b.y + b.h > y + 1 || y - (b.y + b.h) > 10 || b.x >= x1 || b.x + b.w <= x0 || b.x < rise[0][0] - 1 || b.x + b.w > (top ? dst.x + dst.w / 2 : dst.x) + 1) add(`edges[${i}].label`, '도착 라벨이 자기 도착 토막 바로 위, 통로와 대상 사이에 있지 않습니다.');
        }
      }
    });
    for (const a of risers) for (const b of risers) if (a.t > b.t && Math.min(a.y1, b.y1) >= Math.max(a.y0, b.y0) && a.x >= b.x - .5) add(`edges[${a.i}]`, '겹치는 반복선 중 바깥 트랙이 더 안쪽에 있습니다.');

    // the left side is for loops (design 5): a forward way out never shares a stem with a loop leaving the same step, or a grey
    // line seems to split off a coloured one (lines of different steps are held apart by the general rule above; a loop and a
    // forward line coming into one target merge at its stem, as arrivals do)
    input.edges.forEach((e, i) => input.edges.forEach((o, j) => {
      if (e.from !== o.from || !(order.get(o.to) < order.get(o.from)) || order.get(e.to) < order.get(e.from) || !drawn[i] || !drawn[j]) return;
      for (const s of drawn[i].segs) for (const t of drawn[j].segs)
        if ((horizontal(s) && horizontal(t) && Math.abs(s[0][1] - t[0][1]) < 3 && overlap1(s[0][0], s[1][0], t[0][0], t[1][0]) > 1.5) ||
            (vertical(s) && vertical(t) && Math.abs(s[0][0] - t[0][0]) < 3 && overlap1(s[0][1], s[1][1], t[0][1], t[1][1]) > 1.5)) add(`edges[${i}]`, `앞으로 가는 선이 반복선과 같은 줄기를 달립니다: edges[${j}]`);
    }));

    // what a label or a badge says about one line must read as that line's (flowchart-reads.mjs, the layout's own rule)
    const lines = drawn.map((d, k) => d && {i: k, from: d.e.from, segs: d.segs, color: getComputedStyle(named('path[data-edge]', 'data-edge', String(k))[0]).stroke, loop: order.get(d.e.to) < order.get(d.e.from)}).filter(Boolean);
    const reads = (i, b) => readsOf(lines.find(l => l.i === i), lines).verdict(b);

    // a badge sits beside the step it marks, or reads as its line's
    const near = (a, r) => Math.hypot(Math.max(0, r.x - (a.x + a.w), a.x - (r.x + r.w)), Math.max(0, r.y - (a.y + a.h), a.y - (r.y + r.h)));
    for (const [at, target, change] of marked) {
      const g = change && badgeOf(target)[0];
      if (!g) continue;
      const b = box(g), isStep = target.startsWith('step:'), id = target.slice(target.indexOf(':') + 1);
      if (isStep) { if (!(shapes.has(id) && near(b, shapes.get(id)) <= 12)) add(at, '변경 배지가 자기 단계 옆에 있지 않습니다.'); continue; }   // (a 24px pill on the top edge is 0 away)
      if (!drawn[Number(id)]) continue;
      const verdict = reads(Number(id), b);
      if (!verdict.ok) add(at, `변경 배지가 자기 선의 것으로 읽히지 않습니다: ${verdict.why}`);
      const label = order.get(input.edges[Number(id)].to) < order.get(input.edges[Number(id)].from) && named('[data-edge-label]', 'data-edge-label', id)[0];
      if (label && near(b, box(label)) > 12) add(at, '새 반복선 등 되돌림 연결의 배지가 도착 라벨 옆에 있지 않습니다.');
    }

    // labels: each given label once, and it reads as its own line's
    input.edges.forEach((e, i) => {
      const found = named('[data-edge-label]', 'data-edge-label', String(i));
      if (e.label === undefined) { if (found.length) add(`edges[${i}]`, '입력에 없는 라벨이 있습니다.'); return; }
      if (found.length !== 1 || found[0].textContent.replace(/\s+/g, '') !== e.label.replace(/\s+/g, '')) return add(`edges[${i}].label`, '라벨이 입력대로 한 번 그려지지 않았습니다.');
      if (!drawn[i]) return;
      const verdict = reads(i, box(found[0]));
      if (!verdict.ok) add(`edges[${i}].label`, `라벨이 자기 선의 것으로 읽히지 않습니다: ${verdict.why}`);
    });
    return issues;
  }

  return {measure, serialize: args => new XMLSerializer().serializeToString(build(args)), verify: args => verify(document.documentElement, args.input, args.readsSource, args.badgeSource)};
}
