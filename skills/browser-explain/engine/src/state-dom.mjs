// Runs inside the browser (the function is stringified and evaluated there, so it must stay self-contained):
// measure texts, draw the SVG from the geometry, and check the reopened SVG against the original input.
export function stateDom() {
  const ns = 'http://www.w3.org/2000/svg';
  const PARTS = {sender: [14, 500], event: [15, 550], guard: [15, 550], action: [15, 550]};
  const LEGEND = {initial: '시작 점. 이 점이 가리키는 상태에서 시작한다', final: '끝 상태. 여기서 끝난다', 'change-new': '이번에 새로 생김', 'change-changed': '이번에 바뀜', 'change-removed': '이번에 없어짐', undecided: '아직 정하지 않음', guard: '대괄호 안은 조건. 맞을 때만 넘어간다', action: '슬래시 뒤는 동작. 넘어가면서 하는 일'};
  const SAMPLE = {guard: '[조건]', action: '/ 동작'};
  const MAX_LABEL = 300;

  function measure({input, font, badgeSource}) {
    const ctx = document.createElement('canvas').getContext('2d');
    const width = (s, size, weight) => { ctx.font = `${weight} ${size}px ${JSON.stringify(font)}`; return ctx.measureText(s).width; };
    const {badgeWidths} = (0, eval)(`(${badgeSource})`)(), badgeAt = badgeWidths(width), badgeW = change => change ? badgeAt[change] : 0;
    // The "미정" pill: the word's width rounded up, plus 18 (24 high, DESIGN.md 「그림 위 표시」).
    const pillW = Math.ceil(width('미정', 14, 650)) + 18;
    const labels = input.transitions.map(t => {
      const tokens = [];
      const words = (part, text) => {
        const w = text.split(/\s+/).filter(Boolean);
        if (part === 'sender' && w.length > 1) w.splice(-2, 2, `${w.at(-2)} ${w.at(-1)}`);
        if (part === 'action' && w.length > 1) w.splice(0, 2, `${w[0]} ${w[1]}`);
        for (const word of w) {
          const [size, weight] = PARTS[part];
          if (width(word, size, weight) <= MAX_LABEL) { tokens.push({part, text: word}); continue; }
          let chunk = '';
          for (const ch of Array.from(word)) { if (chunk && width(chunk + ch, size, weight) > MAX_LABEL) { tokens.push({part, text: chunk}); chunk = ''; } chunk += ch; }
          if (chunk) tokens.push({part, text: chunk});
        }
      };
      if (t.sender !== undefined) words('sender', `${t.sender} ›`);
      if (t.event !== undefined) words('event', t.event);
      if (t.guard !== undefined) words('guard', `[${t.guard}]`);
      if (t.action !== undefined) words('action', `/ ${t.action}`);
      if (!tokens.length) return t.change ? {lines: [], w: 0, h: 20, badge: badgeW(t.change), pill: 0, whyW: 0} : null;
      const lines = [[]];
      let lineW = 0;
      for (const tok of tokens) {
        const [size, weight] = PARTS[tok.part], w = width(tok.text, size, weight), sp = width(' ', size, weight);
        if (lines.at(-1).length && lineW + sp + w > MAX_LABEL) { lines.push([]); lineW = 0; }
        lineW += (lines.at(-1).length ? sp : 0) + w;
        lines.at(-1).push(tok);
      }
      // Consecutive words of one part make one run; a run ends with a space so the visible words stay apart.
      const out = lines.map(line => line.reduce((runs, tok) => { const last = runs.at(-1); if (last && last.part === tok.part) last.text += ` ${tok.text}`; else runs.push({...tok}); return runs; }, []));
      out.forEach((runs, li) => runs.forEach((run, ri) => { if (li < out.length - 1 || ri < runs.length - 1) run.text += ' '; run.w = width(run.text, ...PARTS[run.part]); }));
      // A pill makes the first row 24 high; the reason is one more row under the words.
      const pill = t.undecided === undefined ? 0 : pillW, whyW = t.undecided === undefined ? 0 : Math.ceil(width(t.undecided.trim(), 14, 500));
      return {lines: out, w: Math.ceil(Math.max(...out.map(runs => runs.reduce((s, r) => s + r.w, 0)))) + 2, h: (pill ? 24 : 20) + (out.length - 1) * 20 + (pill ? 20 : 0), badge: badgeW(t.change), pill, whyW};
    });
    return {
      pillW,
      states: input.states.map(s => ({nameW: Math.ceil(width(s.name.trim(), 20, 600)), valueW: s.value === undefined ? 0 : Math.ceil(width(s.value.trim(), 15, 500)),
        desc: (s.description === undefined ? [] : [].concat(s.description)).map(d => Math.ceil(width(d.trim(), 14, 500))),
        whyW: s.undecided === undefined ? 0 : Math.ceil(width(s.undecided.trim(), 14, 500)), badge: badgeW(s.change)})),
      labels,
      legendBadges: badgeWidths(width, 15),
      legend: Object.fromEntries(Object.entries(LEGEND).map(([k, v]) => [k, {meaning: Math.ceil(width(v, 15, 500)), sample: SAMPLE[k] ? Math.ceil(width(SAMPLE[k], 15, 550)) : 0}])),
    };
  }

  function build({input, geo, measured, font, badgeSource, colors}) {
    const C = colors.C;
    const el = (tag, attrs, parent) => { const node = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v); if (parent) parent.appendChild(node); return node; };
    const text = (parent, content, x, y, size, weight, fill, attrs = {}) => { const node = el('text', {x, y, 'font-family': font, 'font-size': size, 'font-weight': weight, fill, ...attrs}, parent); node.textContent = content; return node; };
    const svg = el('svg', {xmlns: ns, class: colors.root, width: geo.width, height: geo.height, viewBox: `0 0 ${geo.width} ${geo.height}`, 'data-page-flow': ''});
    // The title is the picture's accessible name; nothing draws it (the page the picture sits in has the heading).
    el('title', {}, svg).textContent = input.title;
    const defs = el('defs', {}, svg);
    el('style', {}, defs).textContent = colors.style;
    el('rect', {x: 0, y: 0, width: geo.width, height: geo.height, fill: C.paper}, svg);
    const marker = el('marker', {id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto'}, defs);
    el('path', {d: 'M 0 0 L 10 5 L 0 10 Z', fill: C.line}, marker);
    if (input.transitions.some(t => t.change === 'new')) {
      const green = el('marker', {id: 'arrow-new', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto'}, defs);
      el('path', {d: 'M 0 0 L 10 5 L 0 10 Z', fill: C.new}, green);
    }
    const {WORD, badgeDrawer} = (0, eval)(`(${badgeSource})`)(), drawBadge = badgeDrawer({el, text, C});
    // The yellow "미정" pill, 24 high with 14px words (15px in the legend), DESIGN.md 「그림 위 표시」.
    const pill = (parent, x, y, legend = false) => {
      el('rect', {x, y, width: measured.pillW, height: 24, rx: 12, fill: C.note, stroke: C.noteEdge, 'stroke-width': 1.5}, parent);
      text(parent, '미정', x + measured.pillW / 2, y + (legend ? 16.8 : 16.48), legend ? 15 : 14, 650, C.noteInk, {'text-anchor': 'middle'});
    };
    const gone = new Set(input.states.filter(s => s.change === 'removed').map(s => s.id));

    const route = pts => `M ${pts[0].join(' ')} ` + pts.slice(1).map(p => `L ${p.join(' ')}`).join(' ');
    // A new line is green with a green arrowhead; a removed line, and any line touching a removed state, fades.
    geo.lines.forEach((pts, i) => {
      const t = input.transitions[i], fade = t.change === 'removed' || gone.has(t.from) || (!t.final && gone.has(t.to));
      el('path', {d: route(pts), fill: 'none', stroke: t.change === 'new' ? C.new : C.line, 'stroke-width': 1.8, 'marker-end': t.change === 'new' ? 'url(#arrow-new)' : 'url(#arrow)',
        'data-transition': i, 'data-from': t.from, ...(t.final ? {} : {'data-to': t.to}), 'data-head': pts.at(-1).join(','), ...(fade ? {opacity: .45} : {})}, svg);
    });
    const startGone = gone.has(input.initial) ? {opacity: .45} : {};
    el('circle', {cx: geo.dot.cx, cy: geo.dot.cy, r: geo.dot.r, fill: C.ink, 'data-initial': '', ...startGone}, svg);
    el('path', {d: route(geo.initArrow), fill: 'none', stroke: C.line, 'stroke-width': 1.8, 'marker-end': 'url(#arrow)', 'data-initial-arrow': '', 'data-to': input.initial, 'data-head': geo.initArrow.at(-1).join(','), ...startGone}, svg);

    input.states.forEach((s, i) => {
      const b = geo.states[i], g = el('g', {'data-state': s.id}, svg), cx = b.x + b.w / 2, mid = {'text-anchor': 'middle'};
      // New: green 2px border. Removed: dashed border, name in the muted ink and struck through (not faded).
      el('rect', {x: b.x, y: b.y, width: b.w, height: b.h, rx: 16, fill: C.paper, stroke: s.change === 'new' ? C.new : C.edge, 'stroke-width': s.change === 'new' ? 2 : 1.4, 'data-state-box': '',
        ...(s.change === 'removed' ? {'stroke-dasharray': '3 4'} : {})}, g);
      // The name is centred in the box; under it the value, the description lines (one each) and the reason it is undecided.
      text(g, s.name.trim(), cx, b.nameY, 20, 600, s.change === 'removed' ? C.muted : C.ink, {...mid, 'data-state-name': '', ...(s.change === 'removed' ? {'text-decoration': 'line-through'} : {})});
      if (s.value !== undefined) text(g, s.value.trim(), cx, b.valueY, 15, 500, C.muted, {...mid, 'data-state-value': ''});
      (s.description === undefined ? [] : [].concat(s.description)).forEach((line, k) => text(g, line.trim(), cx, b.descY[k], 14, 500, C.ink, {...mid, 'data-state-description': ''}));
      if (s.undecided !== undefined) text(g, s.undecided.trim(), cx, b.whyY, 14, 500, C.noteInk, {...mid, 'data-undecided-reason': `states[${i}]`});
      // Both marks straddle the top edge: "미정" 14px in from the left corner, the change badge 14px in from the right.
      if (s.undecided !== undefined) pill(el('g', {'data-undecided-badge': `states[${i}]`}, g), b.x + 14, b.y - 12);
      if (measured.states[i].badge) drawBadge(g, s.change, b.x + b.w - 14 - measured.states[i].badge, b.y - 12, measured.states[i].badge, {target: `states[${i}]`});
    });

    // A final state: a ring with a filled dot; its own line ends on top of it (the line has no data-to).
    for (const f of geo.finals) {
      const g = el('g', {'data-final': f.i}, svg);
      el('circle', {cx: f.cx, cy: f.cy, r: f.r, fill: C.paper, stroke: C.edge, 'stroke-width': 1.4}, g);
      el('circle', {cx: f.cx, cy: f.cy, r: f.r - 5.5, fill: C.ink}, g);
    }

    for (const l of geo.labels) {
      const t = input.transitions[l.i], change = t.change, struck = change === 'removed';
      // The first row is 24 high when a "미정" pill leads it, else 20; the badge and the pill are centred on it.
      const row0 = l.pill ? 24 : 20, c0 = l.y + 3 + row0 / 2;
      // A badge goes right of the words on the first line; a marked line with no words gets the badge alone.
      const putBadge = () => { if (l.badge) drawBadge(svg, change, l.lines.length ? l.x + l.wx + l.textW + 8 : l.x + (l.w - l.badge) / 2, c0 - 12, l.badge, {target: `transitions[${l.i}]`}); };
      if (!l.lines.length) { putBadge(); continue; }
      const g = el('g', {'data-transition-label': l.i}, svg);
      el('rect', {x: l.x, y: l.y, width: l.w, height: l.h, fill: C.paper}, g);
      l.lines.forEach((runs, li) => {
        const line = el('text', {x: l.x + l.wx, y: (li ? l.y + 3 + row0 + (li - 1) * 20 + 10 : c0) + 5, 'font-family': font, 'font-size': 15, fill: C.ink}, g);
        for (const run of runs) {
          const [size, weight] = PARTS[run.part];
          const span = el('tspan', {'data-part': run.part, 'font-size': size, 'font-weight': weight, fill: run.part === 'sender' || struck ? C.muted : C.ink, ...(struck ? {'text-decoration': 'line-through'} : {})}, line);
          span.textContent = run.text;
        }
      });
      if (l.pill) {
        pill(el('g', {'data-undecided-badge': `transitions[${l.i}]`}, svg), l.x + 7, l.y + 3);
        text(svg, t.undecided.trim(), l.x + l.wx, l.y + 3 + row0 + (l.lines.length - 1) * 20 + 15, 14, 500, C.noteInk, {'data-undecided-reason': `transitions[${l.i}]`});
      }
      putBadge();
    }

    const legend = el('g', {'data-legend': ''}, el('defs', {}, svg));
    const item = (name, w) => el('symbol', {'data-legend-item': name, viewBox: `0 0 ${Math.ceil(w) + 4} 30`}, legend);
    const initial = item('initial', 26 + measured.legend.initial.meaning);
    el('circle', {cx: 9, cy: 15, r: 7, fill: C.ink}, initial);
    text(initial, LEGEND.initial, 26, 20, 15, 500, C.muted);
    if (geo.finals.length) {
      const final = item('final', 26 + measured.legend.final.meaning);
      el('circle', {cx: 9, cy: 15, r: 8, fill: C.paper, stroke: C.edge, 'stroke-width': 1.4}, final);
      el('circle', {cx: 9, cy: 15, r: 4.5, fill: C.ink}, final);
      text(final, LEGEND.final, 26, 20, 15, 500, C.muted);
    }
    for (const name of ['guard', 'action']) if (geo.legend[name]) {
      const w = measured.legend[name], symbol = item(name, w.sample + 10 + w.meaning);
      text(symbol, SAMPLE[name], 2, 20, 15, 550, C.ink);
      text(symbol, LEGEND[name], 2 + w.sample + 10, 20, 15, 500, C.muted);
    }
    for (const change of Object.keys(WORD)) if ([...input.states, ...input.transitions].some(x => x.change === change)) {
      const bw = measured.legendBadges[change], symbol = item(`change-${change}`, bw + 8 + measured.legend[`change-${change}`].meaning);
      drawBadge(symbol, change, 2, 3, bw, {size: 15, dy: 4.8});
      text(symbol, LEGEND[`change-${change}`], 2 + bw + 8, 20, 15, 500, C.muted);
    }
    if ([...input.states, ...input.transitions].some(x => x.undecided !== undefined)) {
      const symbol = item('undecided', measured.pillW + 8 + measured.legend.undecided.meaning);
      pill(symbol, 2, 3, true);
      text(symbol, LEGEND.undecided, 2 + measured.pillW + 8, 20, 15, 500, C.muted);
    }
    return svg;
  }

  // The reopened SVG against the input it was drawn from.
  function verify({input, badgeSource, colors}) {
    const C = colors.C, svg = document.documentElement, issues = [], {WORD} = (0, eval)(`(${badgeSource})`)();
    const add = (target, message) => issues.push({target, message});
    const compact = s => (s ?? '').replace(/\s+/g, '');
    const vb = svg.viewBox.baseVal;
    const box = e => {
      const b = e.getBBox(), m = svg.getScreenCTM().inverse().multiply(e.getScreenCTM());
      const pts = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]].map(([x, y]) => { const p = svg.createSVGPoint(); p.x = x; p.y = y; return p.matrixTransform(m); });
      const x = Math.min(...pts.map(p => p.x)), y = Math.min(...pts.map(p => p.y));
      return {x, y, w: Math.max(...pts.map(p => p.x)) - x, h: Math.max(...pts.map(p => p.y)) - y};
    };
    const points = p => {
      const m = svg.getScreenCTM().inverse().multiply(p.getScreenCTM()), out = [];
      let x = 0, y = 0;
      for (const [, cmd, rest] of p.getAttribute('d').matchAll(/([MLHV])([^MLHVZ]*)/g)) {
        const v = rest.trim().split(/[\s,]+/).filter(Boolean).map(Number);
        const put = () => { const q = svg.createSVGPoint(); q.x = x; q.y = y; const r = q.matrixTransform(m); out.push([r.x, r.y]); };
        if (cmd === 'H') for (const a of v) { x = a; put(); } else if (cmd === 'V') for (const a of v) { y = a; put(); }
        else for (let i = 0; i < v.length; i += 2) { x = v[i]; y = v[i + 1]; put(); }
      }
      return out;
    };
    const inside = (p, b, pad) => p[0] > b.x + pad && p[0] < b.x + b.w - pad && p[1] > b.y + pad && p[1] < b.y + b.h - pad;
    const onEdge = (p, b, tol = 2) => p[0] >= b.x - tol && p[0] <= b.x + b.w + tol && p[1] >= b.y - tol && p[1] <= b.y + b.h + tol && !inside(p, b, tol);
    const overlap = (a, b, pad = 0) => a.x < b.x + b.w - pad && b.x < a.x + a.w - pad && a.y < b.y + b.h - pad && b.y < a.y + a.h - pad;
    const segs = pts => pts.slice(1).map((b, i) => [pts[i], b]).filter(([a, b]) => a[0] !== b[0] || a[1] !== b[1]);
    const crosses = ([a, b], r, pad) => Math.min(a[0], b[0]) < r.x + r.w - pad && Math.max(a[0], b[0]) > r.x + pad && Math.min(a[1], b[1]) < r.y + r.h - pad && Math.max(a[1], b[1]) > r.y + pad;
    const within = (a, b) => a.x >= b.x - .5 && a.y >= b.y - .5 && a.x + a.w <= b.x + b.w + .5 && a.y + a.h <= b.y + b.h + .5;
    const q = (sel, root = document) => [...root.querySelectorAll(sel)].filter(e => !e.closest('defs'));

    // The arrowhead has to be the triangle this engine draws, as drawn: shown at a positive size, its tip (the one
    // vertex away from the other two) on the line's side. orient auto turns +x along the line's end, so the tip must
    // be the right-most vertex and the marker's reference point (refX) must sit at it; a mirrored triangle has the
    // same box but its tip on the far side. Any other shape is not an arrowhead this engine draws.
    const arrowhead = (path, target) => {
      const ref = /^url\(#([^)]+)\)$/.exec(path.getAttribute('marker-end') || ''), mk = ref && document.getElementById(ref[1]);
      if (!mk || mk.tagName !== 'marker') return add(target, '화살촉 marker가 없습니다.');
      const shape = mk.querySelector('path,polygon,polyline');
      const spec = shape ? (shape.getAttribute('d') || shape.getAttribute('points') || '').trim() : '';
      if (!spec || !(shape.getBBox().width > 0)) return add(target, '화살촉 도형이 비어 있습니다.');
      const nums = (spec.match(/-?\d*\.?\d+/g) || []).map(Number), tri = [];
      for (let k = 0; k + 1 < nums.length; k += 2) tri.push([nums[k], nums[k + 1]]);
      if (tri.length !== 3) return add(target, '화살촉이 삼각형이 아닙니다.');
      const wide = a => tri.filter(p => Math.abs(p[0] - a) < 1e-6).length, tip = tri.find(p => wide(p[0]) === 1);
      if (!tip || tri.some(p => p !== tip && p[0] >= tip[0])) return add(target, '화살촉의 꼭짓점이 선 끝 쪽을 향하지 않습니다.');
      if (mk.getAttribute('orient') !== 'auto' || Math.abs(Number(mk.getAttribute('refX')) - tip[0]) > 3 || Number(mk.getAttribute('refX')) > tip[0]) add(target, '화살촉이 선 끝 쪽을 향하지 않습니다.');
      if (!(Number(mk.getAttribute('markerWidth')) > 0) || !(Number(mk.getAttribute('markerHeight')) > 0)) add(target, '화살촉 표시 크기가 0입니다.');
    };
    if (!svg.hasAttribute('data-page-flow')) add('svg', '페이지 흐름 표시(data-page-flow)가 없습니다.');
    for (const t of document.querySelectorAll('text')) if (parseFloat(getComputedStyle(t).fontSize) < 14) add(t.textContent, '글자가 14px보다 작습니다.');
    // No frame and no drawn title: the title is only the picture's accessible name, and everything lies inside the picture.
    const frame = {x: 0, y: 0, w: vb.width, h: vb.height};
    const titleEl = [...svg.children].find(e => e.tagName === 'title');
    if (!titleEl || titleEl.textContent !== input.title) add('title', '그림의 접근성 이름(title)이 입력과 다릅니다.');
    if (q('[data-frame], [data-frame-tag], [data-frame-kind]').length) add('frame', '프레임이나 이름표가 그려져 있습니다.');
    for (const t of q('text')) if (!within(box(t), frame)) add(t.textContent, '글자가 그림 밖에 있습니다.');

    const states = new Map();
    input.states.forEach((s, i) => {
      const gs = q('g[data-state]').filter(g => g.getAttribute('data-state') === s.id);
      const target = `states[${i}]`;
      if (gs.length !== 1) return add(target, `상태 상자가 ${gs.length}개입니다.`);
      const rect = gs[0].querySelector('rect[data-state-box]'), name = gs[0].querySelector('[data-state-name]'), value = gs[0].querySelector('[data-state-value]');
      const descs = [...gs[0].querySelectorAll('[data-state-description]')], wantDesc = s.description === undefined ? [] : [].concat(s.description);
      if (descs.length !== wantDesc.length || descs.some((d, k) => d.textContent.trim() !== wantDesc[k].trim())) add(target, '상태 description이 입력과 다릅니다.');
      if (rect) for (const d of descs) if (!within(box(d), box(rect))) add(target, '상태 description이 자기 상자 밖에 있습니다.');
      if (!rect || rect.getAttribute('rx') !== '16') add(target, '상자 모서리가 16이 아닙니다.');
      if (!name || name.textContent.trim() !== s.name.trim()) add(target, '상태 이름이 입력과 다릅니다.');
      if ((s.value === undefined) !== !value || (value && value.textContent.trim() !== s.value.trim())) add(target, '상태 value가 입력과 다릅니다.');
      if (rect && name && !within(box(name), box(rect))) add(target, '상태 이름이 자기 상자 밖에 있습니다.');
      if (rect && value && !within(box(value), box(rect))) add(target, '상태 value가 자기 상자 밖에 있습니다.');
      if (rect) { states.set(s.id, box(rect)); if (!within(box(rect), frame)) add(target, '상자가 그림 밖에 있습니다.'); }
    });
    if (q('g[data-state]').length !== input.states.length) add('states', '상태 상자 수가 입력과 다릅니다.');
    const ids = [...states.keys()];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (overlap(states.get(ids[i]), states.get(ids[j]), -8)) add(`${ids[i]},${ids[j]}`, '상태 상자가 8px 안으로 가깝습니다.');
    // One bullseye (ring and filled dot) per final transition.
    const finals = new Map(), finalEls = q('g[data-final]');
    if (finalEls.length !== input.transitions.filter(t => t.final).length) add('finals', '과녁 수가 final 전이 수와 다릅니다.');
    input.transitions.forEach((t, i) => {
      if (!t.final) return;
      const target = `transitions[${i}].final`, gs = finalEls.filter(g => g.getAttribute('data-final') === String(i));
      if (gs.length !== 1) return add(target, `과녁이 ${gs.length}개입니다.`);
      const rings = [...gs[0].querySelectorAll('circle')].map(c => parseFloat(c.getAttribute('r'))).sort((a, b) => b - a);
      if (rings.length !== 2 || !(rings[0] > rings[1] && rings[1] > 0)) add(target, '과녁은 바깥 원과 안쪽 점, 둘이어야 합니다.');
      const b = box(gs[0]);
      if (!within(b, frame)) add(target, '과녁이 그림 밖에 있습니다.');
      for (const [sid, r] of states) if (overlap(b, r, -8)) add(target, `과녁이 ${sid} 상자에 8px 안으로 가깝습니다.`);
      for (const [fi, o] of finals) if (overlap(b, o, -8)) add(target, `과녁이 transitions[${fi}]의 과녁에 8px 안으로 가깝습니다.`);
      finals.set(i, b);
    });

    const lines = [];
    const dot = q('circle[data-initial]');
    const arrow = q('path[data-initial-arrow]');
    if (dot.length !== 1 || arrow.length !== 1) add('initial', '시작 점과 화살표가 하나씩 있어야 합니다.');
    else {
      const pts = points(arrow[0]), init = states.get(input.initial), head = (arrow[0].getAttribute('data-head') || '').split(',').map(Number);
      if (arrow[0].getAttribute('data-to') !== input.initial || !init || !onEdge(head, init) || Math.abs(head[1] - init.y) > 2 || Math.abs(head[0] - pts.at(-1)[0]) > .5 || Math.abs(head[1] - pts.at(-1)[1]) > .5) add('initial', '시작 화살표가 시작 상태 위 변으로 들어가지 않습니다.');
      if (box(dot[0]).y + box(dot[0]).h > init.y) add('initial', '시작 점이 시작 상태보다 아래에 있습니다.');
      const db = box(dot[0]);
      if (Math.abs(pts[0][0] - (db.x + db.w / 2)) > 1.5 || Math.abs(pts[0][1] - (db.y + db.h)) > 1.5) add('initial', '시작 화살표가 시작 점 아래 가운데에서 나가지 않습니다.');
      arrowhead(arrow[0], 'initial');
      lines.push({id: 'initial', pts});
    }
    input.transitions.forEach((t, i) => {
      const target = `transitions[${i}]`, ps = q('path[data-transition]').filter(p => p.getAttribute('data-transition') === String(i));
      if (ps.length !== 1) return add(target, `전이 선이 ${ps.length}개입니다.`);
      const p = ps[0], pts = points(p), from = states.get(t.from), to = t.final ? null : states.get(t.to), mark = t.final ? finals.get(i) : null;
      if (p.getAttribute('data-from') !== t.from || (t.final ? p.hasAttribute('data-to') : p.getAttribute('data-to') !== t.to)) add(target, '선의 출발·도착 표시가 입력과 다릅니다.');
      if (p.getAttribute('marker-start')) add(target, '화살촉이 시작 쪽에 있습니다.');
      arrowhead(p, target);
      if (/[^MLHV\s\d.,-]/.test(p.getAttribute('d'))) add(target, '직선 토막(M/L/H/V)만 쓸 수 있습니다.');
      if (!from || !(t.final ? mark : to) || pts.length < 2) return add(target, '선을 읽을 수 없습니다.');
      const head = (p.getAttribute('data-head') || '').split(',').map(Number), end = pts.at(-1);
      if (!onEdge(pts[0], from)) add(target, '선이 출발 상태의 변에서 시작하지 않습니다.');
      if (t.final) { if (Math.abs(head[1] - mark.y) > 3 || Math.abs(head[0] - (mark.x + mark.w / 2)) > 1.5) add(target, '화살촉이 자기 과녁 위에 닿지 않습니다.'); }
      else if (!onEdge(head, to)) add(target, '화살촉이 도착 상태의 변에 닿지 않습니다.');
      if (!t.final && t.from === t.to) {   // a loop: out of the right side, back into the same side, two bends
        const right = from.x + from.w;
        if (Math.abs(pts[0][0] - right) > 1.5 || Math.abs(head[0] - right) > 2) add(target, '자기 전이 선이 상자 오른쪽 변에서 나가 같은 변으로 들어오지 않습니다.');
        if (!(pts[0][1] > from.y && pts[0][1] < from.y + from.h && head[1] > from.y && head[1] < from.y + from.h)) add(target, '자기 전이의 두 끝이 상자 높이 안에 있지 않습니다.');
        if (pts.length !== 4 || pts.some(a => a[0] < right - 1.5)) add(target, '자기 전이 선이 오른쪽 직각 고리가 아닙니다.');
      }
      if (Math.abs(head[0] - end[0]) > .5 || Math.abs(head[1] - end[1]) > .5) add(target, '화살촉 끝이 선의 마지막 점이 아닙니다.');
      for (const [a, b] of segs(pts)) if (Math.abs(a[0] - b[0]) > .5 && Math.abs(a[1] - b[1]) > .5) { add(target, '직각이 아닌 토막이 있습니다.'); break; }
      for (const [id, r] of states) if (segs(pts).some(s => crosses(s, r, 1))) add(target, `선이 ${id} 상자를 통과합니다.`);
      for (const [fi, r] of finals) if (segs(pts).some(s => crosses(s, r, 1))) add(target, `선이 transitions[${fi}]의 과녁을 통과합니다.`);
      if (!within({x: Math.min(...pts.map(a => a[0])), y: Math.min(...pts.map(a => a[1])), w: Math.max(...pts.map(a => a[0])) - Math.min(...pts.map(a => a[0])), h: Math.max(...pts.map(a => a[1])) - Math.min(...pts.map(a => a[1]))}, frame)) add(target, '선이 그림 밖에 있습니다.');
      lines.push({id: i, pts});
    });
    if (q('path[data-transition]').length !== input.transitions.length) add('transitions', '전이 선 수가 입력과 다릅니다.');
    for (let a = 0; a < lines.length; a++) for (let b = a + 1; b < lines.length; b++)
      for (const [p, r] of segs(lines[a].pts)) for (const [s, u] of segs(lines[b].pts)) {
        const av = Math.abs(p[0] - r[0]) < .5, bv = Math.abs(s[0] - u[0]) < .5;
        if (av !== bv) continue;
        const [k, j] = av ? [0, 1] : [1, 0];
        const shared = Math.min(Math.max(p[j], r[j]), Math.max(s[j], u[j])) - Math.max(Math.min(p[j], r[j]), Math.min(s[j], u[j]));
        if (Math.abs(p[k] - s[k]) < 8 && shared > 0) issues.push({target: `${lines[a].id},${lines[b].id}`, message: '서로 다른 선이 8px 안에서 나란히 달립니다.', at: [p, r, s, u].map(v => v.map(Math.round))});
      }

    // No other line runs across a loop.
    const meets = ([p, r], [s, u]) => {
      const pv = Math.abs(p[0] - r[0]) < .5, sv = Math.abs(s[0] - u[0]) < .5;
      if (pv === sv) return false;
      const [v, h] = pv ? [[p, r], [s, u]] : [[s, u], [p, r]];
      return v[0][0] > Math.min(h[0][0], h[1][0]) - .5 && v[0][0] < Math.max(h[0][0], h[1][0]) + .5 && h[0][1] > Math.min(v[0][1], v[1][1]) - .5 && h[0][1] < Math.max(v[0][1], v[1][1]) + .5;
    };
    const isLoop = t => t && !t.final && t.from === t.to;
    for (const loop of lines) if (isLoop(input.transitions[loop.id])) for (const other of lines)
      if (other !== loop && segs(other.pts).some(a => segs(loop.pts).some(b => meets(a, b)))) add(`${other.id},${loop.id}`, '다른 선이 자기 전이의 고리를 가로지릅니다.');

    const labels = q('[data-transition-label]');
    input.transitions.forEach((t, i) => {
      const target = `transitions[${i}]`, want = [['sender', t.sender === undefined ? '' : `${t.sender} ›`], ['event', t.event ?? ''], ['guard', t.guard === undefined ? '' : `[${t.guard}]`], ['action', t.action === undefined ? '' : `/ ${t.action}`]].filter(([, s]) => s);
      const gs = labels.filter(g => g.getAttribute('data-transition-label') === String(i));
      if (!want.length) { if (gs.length) add(target, '라벨이 없어야 하는데 있습니다.'); return; }
      if (gs.length !== 1) return add(target, `라벨이 ${gs.length}개입니다.`);
      const g = gs[0], parts = [...g.querySelectorAll('[data-part]')];
      const seen = [...new Set(parts.map(p => p.getAttribute('data-part')))];
      if (seen.join() !== want.map(([k]) => k).join()) add(target, '라벨 부분의 종류나 순서가 입력과 다릅니다.');
      for (const [k, s] of want) if (compact(parts.filter(p => p.getAttribute('data-part') === k).map(p => p.textContent).join('')) !== compact(s)) add(target, `라벨의 ${k} 글자가 입력과 다릅니다.`);
      if (compact(g.textContent) !== compact(want.map(([, s]) => s).join(''))) add(target, '라벨 글자가 입력과 다릅니다.');
    });
    if (labels.length !== input.transitions.filter(t => ['sender', 'event', 'guard', 'action'].some(k => t[k] !== undefined)).length) add('labels', '라벨 수가 입력과 다릅니다.');
    for (const g of labels) {
      const b = box(g), id = g.getAttribute('data-transition-label');
      if (!within(b, frame)) add(`transitions[${id}]`, '라벨이 그림 밖에 있습니다.');
      const own = lines.find(l => String(l.id) === id);
      // A label sits on its line; a loop's label stands right beside the loop's far side.
      const touches = !own ? false : isLoop(input.transitions[id])
        ? segs(own.pts).some(([a, c]) => Math.abs(a[0] - c[0]) < .5 && b.x - a[0] >= 0 && b.x - a[0] <= 12 && Math.min(a[1], c[1]) < b.y + b.h && Math.max(a[1], c[1]) > b.y)
        : segs(own.pts).some(sg => crosses(sg, b, 0));
      if (!touches) add(`transitions[${id}]`, '라벨이 자기 선 위에 있지 않습니다.');
      for (const [fi, r] of finals) if (overlap(b, r)) add(`transitions[${id}]`, `라벨이 transitions[${fi}]의 과녁과 겹칩니다.`);
      for (const [sid, r] of states) if (overlap(b, r)) add(`transitions[${id}]`, `라벨이 ${sid} 상자와 겹칩니다.`);
      for (const o of labels) if (o !== g && overlap(b, box(o))) add(`transitions[${id}]`, '라벨이 다른 라벨과 겹칩니다.');
      for (const l of lines) if (String(l.id) !== id && segs(l.pts).some(s => crosses(s, b, 0))) add(`transitions[${id}]`, '라벨이 다른 선과 겹칩니다.');
    }

    // Change badges: one per marked state and transition, saying the input's word, each in its own place.
    const marked = [...input.states.map((s, i) => [`states[${i}]`, s.change]), ...input.transitions.map((t, i) => [`transitions[${i}]`, t.change])].filter(([, c]) => c);
    const badgeEls = q('[data-change-badge]');
    if (badgeEls.length !== marked.length) add('badges', '변경 배지 수가 입력의 change 수와 다릅니다.');
    const badgeBox = new Map();
    for (const [target, change] of marked) {
      const gs = badgeEls.filter(g => g.getAttribute('data-change-badge') === target);
      if (gs.length !== 1) { add(target, `변경 배지가 ${gs.length}개입니다.`); continue; }
      if (gs[0].textContent.trim() !== WORD[change]) add(target, '변경 배지 글자가 입력의 change와 다릅니다.');
      badgeBox.set(target, box(gs[0]));
    }
    // "Undecided" pills and their reasons: one pill and one reason line per marked state and transition.
    const undecidedOf = [...input.states.map((s, i) => [`states[${i}]`, s.undecided]), ...input.transitions.map((t, i) => [`transitions[${i}]`, t.undecided])].filter(([, why]) => why !== undefined);
    const pillEls = q('[data-undecided-badge]'), reasonEls = q('[data-undecided-reason]');
    if (pillEls.length !== undecidedOf.length) add('undecided', '미정 알약 수가 입력의 undecided 수와 다릅니다.');
    if (reasonEls.length !== undecidedOf.length) add('undecided', '미정 이유 수가 입력의 undecided 수와 다릅니다.');
    const pillBox = new Map(), reasonBox = new Map();
    for (const [target, why] of undecidedOf) {
      const ps = pillEls.filter(g => g.getAttribute('data-undecided-badge') === target), rs = reasonEls.filter(g => g.getAttribute('data-undecided-reason') === target);
      if (ps.length !== 1 || rs.length !== 1) { add(target, `미정 알약 ${ps.length}개, 이유 ${rs.length}개입니다.`); continue; }
      const rect = ps[0].querySelector('rect');
      if (ps[0].textContent.trim() !== '미정') add(target, '미정 알약의 글자가 미정이 아닙니다.');
      if (!rect || rect.getAttribute('fill') !== C.note || rect.getAttribute('stroke') !== C.noteEdge) add(target, '미정 알약의 색이 규칙과 다릅니다.');
      if (compact(rs[0].textContent) !== compact(why)) add(target, '미정 이유가 입력과 다릅니다.');
      if (rs[0].getAttribute('fill') !== C.noteInk) add(target, '미정 이유의 글자색이 미정 글자색이 아닙니다.');
      if (box(ps[0]).h < 23.5 || box(ps[0]).h > 24.5) add(target, '미정 알약의 높이가 24가 아닙니다.');
      pillBox.set(target, box(ps[0])); reasonBox.set(target, box(rs[0]));
    }
    // What stands on a state's top edge (the pills and the badges), where the lines come in: no line touches one, not
    // even the line that ends in that state (an arrowhead is about 13 wide, so a line passing within 6px counts).
    const onTop = [...pillBox, ...badgeBox].filter(([target]) => target.startsWith('states'));
    for (const [target, b] of onTop) for (const l of lines) if (segs(l.pts).some(sg => crosses(sg, b, -6))) add(target, `선 ${l.id}이 상태 위 변의 표시에 닿습니다.`);
    for (const [target, b] of onTop) {
      const k = Number(target.match(/\d+/)[0]), rect = states.get(input.states[k].id), isPill = pillBox.get(target) === b, other = isPill ? badgeBox.get(target) : pillBox.get(target);
      if (!rect) continue;
      if (Math.abs(b.y + b.h / 2 - rect.y) > 2) add(target, '상태의 표시가 위 변에 걸쳐 있지 않습니다.');
      if (isPill ? Math.abs(b.x - (rect.x + 14)) > 2 : Math.abs(b.x + b.w - (rect.x + rect.w - 14)) > 2) add(target, `상태의 ${isPill ? '미정 알약이 왼쪽' : '변경 배지가 오른쪽'} 모서리에서 14px 자리에 있지 않습니다.`);
      if (!isPill && Math.abs(b.h - 24) > 1) add(target, '상태의 변경 배지 높이가 24가 아닙니다.');
      if (other && overlap(b, other)) add(target, '상태의 미정 알약과 변경 배지가 겹칩니다.');
      for (const [sid, r] of states) if (sid !== input.states[k].id && overlap(b, r)) add(target, `상태의 표시가 ${sid} 상자와 겹칩니다.`);
    }
    // A state's reason sits inside its own box.
    input.states.forEach((s, i) => {
      const b = reasonBox.get(`states[${i}]`), rect = states.get(s.id);
      if (b && rect && !within(b, rect)) add(`states[${i}]`, '미정 이유가 자기 상자 밖에 있습니다.');
    });
    for (const [target, b] of badgeBox) {
      const [kind, k] = [target.startsWith('states') ? 'state' : 'transition', Number(target.match(/\d+/)[0])];
      if (!within(b, frame)) add(target, '변경 배지가 그림 밖에 있습니다.');
      for (const [sid, r] of states) if (overlap(b, r) && !(kind === 'state' && sid === input.states[k].id)) add(target, `변경 배지가 ${sid} 상자와 겹칩니다.`);
      for (const [fi, r] of finals) if (overlap(b, r)) add(target, `변경 배지가 transitions[${fi}]의 과녁과 겹칩니다.`);
      for (const [other, o] of badgeBox) if (other < target && overlap(b, o)) add(target, `변경 배지가 ${other}의 배지와 겹칩니다.`);
      for (const g of labels) if (kind === 'state' || g.getAttribute('data-transition-label') !== String(k)) if (overlap(b, box(g))) add(target, '변경 배지가 라벨과 겹칩니다.');
      if (kind === 'state') continue;
      // A transition's badge: no line runs through it. (A badge alone on a label spot sits on its own line, which then must touch it.)
      const own = lines.find(l => String(l.id) === String(k)), alone = !labels.some(g => g.getAttribute('data-transition-label') === String(k));
      for (const l of lines) if (!(alone && l === own) && segs(l.pts).some(sg => crosses(sg, b, 0))) add(target, `선 ${l.id}이 변경 배지를 지납니다.`);
      const loop = isLoop(input.transitions[k]);   // a loop's badge stands beside the loop like its label
      if (alone && !(own && (loop
        ? segs(own.pts).some(([p, r]) => Math.abs(p[0] - r[0]) < .5 && b.x - p[0] >= 0 && b.x - p[0] <= 16 && Math.min(p[1], r[1]) < b.y + b.h && Math.max(p[1], r[1]) > b.y)
        : segs(own.pts).some(sg => crosses(sg, b, 0))))) add(target, '변경 배지가 자기 선 위에 있지 않습니다.');
      const parts = labels.filter(g => g.getAttribute('data-transition-label') === String(k)).flatMap(g => [...g.querySelectorAll('[data-part]')].map(box));
      if (!alone) {
        const right = Math.max(...parts.map(p => p.x + p.w)), top = Math.min(...parts.map(p => p.y)), bottom = Math.max(...parts.map(p => p.y + p.h)), mid = b.y + b.h / 2;
        if (b.x < right || !(mid > top && mid < bottom)) add(target, '전이 배지가 라벨 글 오른쪽 같은 줄에 있지 않습니다.');
      }
    }
    // A transition's pill leads the words on their line; its reason is one line under the words; both lie in its label.
    input.transitions.forEach((t, i) => {
      const target = `transitions[${i}]`, p = pillBox.get(target), r = reasonBox.get(target);
      if (!p || !r) return;
      const g = labels.find(e => e.getAttribute('data-transition-label') === String(i));
      if (!g) return add(target, '미정 알약이 붙을 라벨이 없습니다.');
      const parts = [...g.querySelectorAll('[data-part]')].map(box), lb = box(g);
      const left = Math.min(...parts.map(a => a.x)), top = Math.min(...parts.map(a => a.y)), bottom = Math.max(...parts.map(a => a.y + a.h)), first = parts.filter(a => a.y < top + 8);
      if (p.x + p.w > left + .5) add(target, '미정 알약이 라벨 글자 앞에 있지 않습니다.');
      if (Math.abs(p.y + p.h / 2 - (first[0].y + first[0].h / 2)) > 4) add(target, '미정 알약이 라벨 첫 줄에 있지 않습니다.');
      if (r.y < bottom - 1) add(target, '미정 이유가 라벨 글자 아래에 있지 않습니다.');
      if (!within(p, lb) || !within(r, lb)) add(target, '미정 알약이나 이유가 자기 라벨 밖에 있습니다.');
    });

    const wantLegend = ['initial', ...(finals.size ? ['final'] : []), ...(input.transitions.some(t => t.guard !== undefined) ? ['guard'] : []), ...(input.transitions.some(t => t.action !== undefined) ? ['action'] : []),
      ...Object.keys(WORD).filter(c => marked.some(([, m]) => m === c)).map(c => `change-${c}`), ...(undecidedOf.length ? ['undecided'] : [])];
    const gotLegend = [...document.querySelectorAll('defs [data-legend] symbol[data-legend-item]')].map(s => s.getAttribute('data-legend-item'));
    if (wantLegend.join() !== gotLegend.join()) add('legend', '범례 항목이 입력에 쓰인 표시와 다릅니다.');
    // Two arrowheads on one level looking at each other with no state between would read as a transition that is not there.
    const tips = lines.filter(l => l.id !== 'initial').map(l => ({id: l.id, a: l.pts.at(-2), b: l.pts.at(-1)})).filter(t => Math.abs(t.a[1] - t.b[1]) < .5);
    for (const p of tips) for (const q of tips) if (String(p.id) < String(q.id) && Math.abs(p.b[1] - q.b[1]) <= 4) {
      const pd = Math.sign(p.b[0] - p.a[0]), qd = Math.sign(q.b[0] - q.a[0]);
      if (pd === qd || !((pd > 0 && p.b[0] < q.b[0]) || (pd < 0 && p.b[0] > q.b[0]))) continue;
      const lo = Math.min(p.b[0], q.b[0]), hi = Math.max(p.b[0], q.b[0]);
      if (![...states.values()].some(r => r.x >= lo - 2 && r.x + r.w <= hi + 2 && r.y <= p.b[1] && r.y + r.h >= p.b[1])) add(`${p.id},${q.id}`, '두 화살촉이 사이에 상자 없이 한 직선 위에서 마주 봅니다.');
    }

    // What was drawn, counted from the SVG itself.
    const drawn = lines.filter(l => l.id !== 'initial');
    const bends = pts => { const d = segs(pts).map(([a, b]) => Math.abs(a[1] - b[1]) < .5 ? 'h' : 'v'); return d.filter((v, i) => i && v !== d[i - 1]).length; };
    let crossings = 0, smallSteps = 0;
    for (const l of drawn) {
      const sg = segs(l.pts);
      sg.forEach(([a, b], i) => { if (i > 0 && i < sg.length - 1 && Math.abs(a[1] - b[1]) < .5 && Math.abs(a[0] - b[0]) < 16) smallSteps++; });
    }
    for (let a = 0; a < drawn.length; a++) for (let b = a + 1; b < drawn.length; b++)
      for (const [p, r] of segs(drawn[a].pts)) for (const [s, u] of segs(drawn[b].pts)) {
        const pv = Math.abs(p[0] - r[0]) < .5, sv = Math.abs(s[0] - u[0]) < .5;
        if (pv === sv) continue;
        const [v, h] = pv ? [[p, r], [s, u]] : [[s, u], [p, r]];
        if (v[0][0] > Math.min(h[0][0], h[1][0]) + .5 && v[0][0] < Math.max(h[0][0], h[1][0]) - .5 && h[0][1] > Math.min(v[0][1], v[1][1]) + .5 && h[0][1] < Math.max(v[0][1], v[1][1]) - .5) crossings++;
      }
    return {issues, stats: {crossings, maxBends: Math.max(0, ...drawn.map(l => bends(l.pts))), smallSteps}};
  }

  return {measure, serialize: args => new XMLSerializer().serializeToString(build(args)), verify};
}
