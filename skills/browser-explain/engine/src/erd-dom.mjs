export function erdDom() {
  const ns = 'http://www.w3.org/2000/svg';
  function measure({input, font, domSource, badgeSource}) {
    const ctx = document.createElement('canvas').getContext('2d');
    const {wrapText} = (0, eval)(`(${domSource})`)();
    const {badgeWidths} = (0, eval)(`(${badgeSource})`)();
    const width = (s, size, weight) => { ctx.font = `${weight} ${size}px ${JSON.stringify(font)}`; return ctx.measureText(s).width; };
    const list = v => v === undefined ? [] : Array.isArray(v) ? v : [v];
    // the words of a description or a reason: wrapped at 14px, widest line
    const words = (text, max) => { const w = wrapText(ctx, font, text, 14, 500, max); return {lines: w.lines, width: Math.ceil(Math.max(...w.lines.map(l => width(l, 14, 500))))}; };
    const pill = Math.ceil(width('미정', 14, 650)) + 18;
    return {pill, badges: badgeWidths(width), legendBadges: badgeWidths(width, 15), legend: Object.fromEntries(['0개 또는 1개','정확히 1개','0개 이상','1개 이상','NULL 비어 있어도 됨','이번에 새로 생김','이번에 바뀜','이번에 없어짐','아직 정하지 않음'].map(t => [t, Math.ceil(width(t, 15, 500))])),
      // a label block: [미정 pill] the words, under them the reason
      labels: input.relations.map(r => {
        if (r.label === undefined) return null;
        const w = wrapText(ctx, font, r.label, 14, 600, 240), tw = Math.ceil(w.width), why = r.undecided ? words(r.undecided, 200) : null;
        return {lines: w.lines, tw, whys: why ? why.lines : [], pill: why ? pill : 0, rows: w.lines.length + (why ? why.lines.length : 0), width: Math.max(why ? pill + 6 + tw : tw, why ? why.width : 0)};
      }),
      tables: input.tables.map(t => {
        // under the name: the description (a text of its own per item), then the reason; the header grows by 20px a line
        const desc = list(t.description).map(d => words(d, 260)), why = t.undecided ? words(t.undecided, 260) : null, extra = desc.reduce((n, d) => n + d.lines.length, 0) + (why ? why.lines.length : 0);
        return {name: width(t.name, 16, 650), desc: desc.map(d => d.lines), why: why ? why.lines : [], textWidth: Math.max(0, ...desc.map(d => d.width), why ? why.width : 0), head: extra ? 39 + 20 * extra : 40,
          rows: (t.columns || []).map(c => {
            // under the column name: its description (muted), then the reason; both wrapped to the same width
            const cw = c.undecided ? words(c.undecided, 240) : null, dw = c.description ? words(c.description, 240) : null;
            return {keys: (c.keys || []).length, name: width(c.name, 14, 500), type: c.type ? width(c.type, 14, 500) : 0, nullable: c.nullable ? width('NULL', 14, 600) : 0, desc: dw ? dw.lines : [], why: cw ? cw.lines : [], textWidth: Math.max(dw ? dw.width : 0, cw ? cw.width : 0), pill: cw ? pill : 0};
          })};
      })};
  }
  function build({input, geo, font, measured, badgeSource, colors}) {
    const C = colors.C;
    const el = (tag, attrs, parent) => { const node = document.createElementNS(ns, tag); for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v); if (parent) parent.appendChild(node); return node; };
    const svg = el('svg', {xmlns: ns, class: colors.root, width: geo.width, height: geo.height, viewBox: `0 0 ${geo.width} ${geo.height}`});
    el('title', {}, svg).textContent = input.title;
    el('style', {}, el('defs', {}, svg)).textContent = colors.style;
    el('rect', {x: 0, y: 0, width: geo.width, height: geo.height, fill: C.paper}, svg);
    const text = (parent, content, x, y, size, weight, fill, attrs = {}) => { const node = el('text', {x, y, 'font-family': font, 'font-size': size, 'font-weight': weight, fill, ...attrs}, parent); node.textContent = content; return node; };
    const line = (points, attrs) => el('path', {d: points.map(([x, y], i) => `${i ? 'L' : 'M'} ${x} ${y}`).join(' '), fill: 'none', stroke: C.line, 'stroke-width': 1.8, ...attrs}, svg);
    const style = r => ({...(r.change === 'new' ? {stroke:C.new} : {}), ...(r.fade ? {opacity:0.45} : {})});
    const drawBadge = (0, eval)(`(${badgeSource})`)().badgeDrawer({el, text, C});
    const badge = (parent, change, x, y, target, legend = false) => drawBadge(parent, change, x, y, (legend ? measured.legendBadges : measured.badges)[change], legend ? {target, size: 15, dy: 4.8} : {target});
    // the yellow "미정" pill, 24px like a change badge
    const WHY = C.noteInk;
    const pill = (parent, x, y, target, legend = false) => {
      const w = measured.pill, g = el('g', target ? {'data-undecided-badge':target} : {}, parent);
      el('rect', {x, y, width:w, height:24, rx:12, fill:C.note, stroke:C.noteEdge, 'stroke-width':1.5}, g);
      text(g, '미정', x+w/2, y+(legend ? 16.8 : 16.48), legend ? 15 : 14, 650, WHY, {'text-anchor':'middle'});
    };
    // A wrapped 14px text is one <text> of tspans; each line but the last keeps its space so it reads as written, and a
    // centred line moves half a space right to stay centred.
    const space = (() => { const c = document.createElement('canvas').getContext('2d'); c.font = `500 14px ${JSON.stringify(font)}`; return c.measureText(' ').width; })();
    const wrapped = (parent, lines, x, y0, pitch, anchor, fill, attrs = {}) => {
      const t = el('text', {'font-family': font, 'font-size': 14, 'font-weight': 500, fill, 'text-anchor': anchor, ...attrs}, parent);
      lines.forEach((line, k) => { const last = k === lines.length - 1; el('tspan', {x: anchor === 'middle' && !last ? x + space / 2 : x, y: y0 + k * pitch}, t).textContent = last ? line : `${line} `; });
    };
    for (const r of geo.routes) line(r.points, {'data-relation': r.id, ...style(r)});
    for (const t of geo.trunks) {
      line(t.points, {'data-trunk': '', 'data-relations': t.relations.join(' '), ...style(t)});
      for (const y of new Set(t.joins.map(p => p[1]))) el('circle', {cx:t.joins[0][0], cy:y, r:3.5, fill:t.change === 'new' ? C.new : C.line, ...(t.fade ? {opacity:0.45} : {})}, svg);
    }
    for (const s of geo.symbols) {
      const {x, y, side, count} = s;
      let g = svg;
      const entries = s.entries;
      for (const which of ['from','to']) {
        const ids = entries.filter(e => e.which === which).map(e => e.id);
        if (ids.length) g = el('g', {'data-end-symbol':'', 'data-relations':ids.join(' '), 'data-end':which, 'data-count':count, 'data-port':`${x},${y}`, 'data-end-table':input.tables[s.table].id, 'data-end-column':s.column ?? ''}, g);
      }
      g.setAttribute('stroke', s.change === 'new' ? C.new : C.line);
      g.setAttribute('stroke-width', '1.8'); g.setAttribute('fill', 'none');
      if (s.fade) g.setAttribute('opacity', '0.45');
      const mark = (d, attrs = {}) => el('path', {d, ...attrs}, g);
      if (count.endsWith('*')) mark(`M ${x} ${y-7} L ${x+side*14} ${y} L ${x} ${y+7} M ${x} ${y} H ${x+side*14}`, {'data-foot':''});
      else mark(`M ${x+side*9} ${y-7} V ${y+7}`);
      if (count.startsWith('0')) el('circle', {cx:x+side*25, cy:y, r:5, fill:C.paper}, g);
      else mark(`M ${x+side*25} ${y-7} V ${y+7}`);
    }
    for (const l of geo.labels) {
      const g = el('g', {'data-relation-label':l.id}, svg), cx = l.x + l.width / 2, bundle = l.pill ? l.pill + 6 + l.tw : l.tw;
      el('rect', {x:l.x,y:l.y,width:l.width,height:l.height,fill:C.paper}, g);
      // with a pill the first row is 24px tall (the pill) and the rows under it start 6px lower
      l.lines.forEach((line, i) => text(g,line,l.pill ? cx - bundle / 2 + l.pill + 6 + l.tw / 2 : cx,l.y+15+i*18+(l.pill ? (i ? 6 : 3) : 0),14,600,C.muted,{'text-anchor':'middle'}));
      if (l.pill) {
        const u = el('g', {'data-undecided-badge':l.id}, svg);
        pill(u, cx - bundle / 2, l.y + 2);
        wrapped(u, l.whys, cx, l.y + 15 + 18 * l.lines.length + 6, 18, 'middle', WHY, {'data-relation-why': l.id});
      }
    }
    for (const b of geo.badges) badge(svg, b.change, b.x, b.y, b.id);
    input.tables.forEach((table, i) => {
      const {x, y, width: w, height: h, head} = geo.tables[i], mt = measured.tables[i];
      const g = el('g', {'data-table-id': table.id}, svg);
      el('rect', {x, y, width: w, height: h, rx: 4, fill: C.paper, stroke: table.change === 'new' ? C.new : C.edge, 'stroke-width': table.change === 'new' ? 2 : 1.4, 'data-table-box': ''}, g);
      el('rect', {x: x + 1, y: y + 1, width: w - 2, height: table.columns?.length ? head - 1 : h - 2, rx: 3, fill: C.alt}, g);
      if (table.columns) el('path', {d: `M ${x} ${y + head} H ${x + w}`, stroke: C.soft, 'stroke-width': 1.2}, g);
      const nameY = y + 27 + (table.columns?.length ? 0 : (h - head) / 2);   // 27: clear of the marks on the top edge (they reach 12px below it)
      text(g, table.name, x + w / 2, nameY, 16, 650, table.change === 'removed' ? C.muted : C.ink, {'text-anchor': 'middle', 'data-table-name': '', ...(table.change === 'removed' ? {'text-decoration':'line-through'} : {})});
      // under the name: the description (a text per item), then the reason in the 미정 colour
      let lineY = nameY + 22;
      for (const d of mt.desc) { wrapped(g, d, x + w / 2, lineY, 20, 'middle', C.ink, {'data-table-desc': ''}); lineY += 20 * d.length; }
      if (mt.why.length) wrapped(g, mt.why, x + w / 2, lineY, 20, 'middle', WHY, {'data-table-why': ''});
      // the marks straddle the top edge, 14px in: 미정 on the left, the change on the right
      if (table.undecided) pill(g, x + 14, y - 12, `tables[${i}]`);
      if (table.change) badge(g, table.change, x + w - 14 - measured.badges[table.change], y - 12, `tables[${i}]`);
      (table.columns || []).forEach((column, j) => {
        const rh = geo.tables[i].rows[j], main = geo.tables[i].mains[j], top = y + head + geo.tables[i].rows.slice(0,j).reduce((a,b) => a+b,0), cy = top + main/2, row = el('g', {'data-column': `${table.id}.${column.name}`}, g);
        el('rect', {x:x + 1, y:top, width:1, height:rh, fill:'transparent'}, row);
        if (column.change && column.change !== 'removed') el('rect', {x, y:top, width:4, height:rh, fill:C.new, 'data-change-band':''}, row);
        if (column.change) badge(row, column.change, x+w-8-measured.badges[column.change], cy-12, `tables[${i}].columns[${j}]`);
        let left = x + 12;
        for (const key of column.keys || []) {
          const badge = el('g', {'data-key': key}, row);
          el('rect', {x: left, y: cy - 10, width: 30, height: 20, rx: 10, fill: C.alt, stroke: C.edge}, badge);
          text(badge, key, left + 15, cy + 4.5, 14, 650, C.ink, {'text-anchor': 'middle'});
          left += 33;
        }
        text(row, column.name, left, cy + 5, 14, 500, column.change === 'removed' ? C.muted : C.ink, {'data-column-name': '', ...(column.change === 'removed' ? {'text-decoration':'line-through'} : {})});
        // a column marked undecided: the pill right after its name, the reason in a line under the name
        const cm = mt.rows[j];
        if (column.undecided) pill(row, left + cm.name + 8, cy - 12, `tables[${i}].columns[${j}]`);
        // lines under the name, 20px each: the description in the muted colour, then the reason
        if (cm.desc.length) wrapped(row, cm.desc, left, top + main + 10, 20, 'start', C.muted, {'data-column-desc': ''});
        if (cm.why.length) wrapped(row, cm.why, left, top + main + 10 + 20 * cm.desc.length, 20, 'start', WHY, {'data-column-why': ''});
        let right = x + w - 12 - (column.change ? measured.badges[column.change] + 8 : 0);
        if (column.nullable) { text(row, 'NULL', right, cy + 4.5, 14, 600, C.muted, {'text-anchor': 'end', 'data-null': ''}); right -= measured.tables[i].rows[j].nullable + 16; }
        if (column.type) text(row, column.type, right, cy + 4.5, 14, 500, C.muted, {'text-anchor': 'end', 'data-column-type': ''});
      });
    });
    if (geo.hasNull || geo.counts.length || geo.changes.length || geo.undecided) {
      const g = el('g', {'data-legend': ''}, el('defs', {}, svg));
      const meanings = {'0..1':'0개 또는 1개', '1':'정확히 1개', '0..*':'0개 이상', '1..*':'1개 이상'};
      const item = (name, width) => el('symbol', {'data-legend-item':name, viewBox:`0 0 ${Math.ceil(width + 4)} 30`}, g);
      for (const count of geo.counts) {
        const symbol = item(`end-${count}`, 56 + measured.legend[meanings[count]]), cy = 15;
        el('path', {d:`M 2 ${cy} H 43`, fill:'none', stroke:C.line, 'stroke-width':1.8}, symbol);
        if (count.endsWith('*')) el('path', {d:`M 2 ${cy-7} L 16 ${cy} L 2 ${cy+7}`, fill:'none', stroke:C.line, 'stroke-width':1.8}, symbol);
        else el('path', {d:`M 11 ${cy-7} V ${cy+7}`, fill:'none', stroke:C.line, 'stroke-width':1.8}, symbol);
        if (count.startsWith('0')) el('circle', {cx:27, cy, r:5, fill:C.paper, stroke:C.line, 'stroke-width':1.8}, symbol);
        else el('path', {d:`M 27 ${cy-7} V ${cy+7}`, fill:'none', stroke:C.line, 'stroke-width':1.8}, symbol);
        text(symbol, meanings[count], 56, 20, 15, 500, C.muted);
      }
      if (geo.hasNull) text(item('null', measured.legend['NULL 비어 있어도 됨']), 'NULL 비어 있어도 됨', 2, 20, 15, 500, C.muted);
      for (const change of geo.changes) {
        const meaning = {new:'이번에 새로 생김', changed:'이번에 바뀜', removed:'이번에 없어짐'}[change];
        const symbol = item(`change-${change}`, measured.legendBadges[change] + 8 + measured.legend[meaning]);
        badge(symbol, change, 2, 3, undefined, true);
        text(symbol, meaning, 2 + measured.legendBadges[change] + 8, 20, 15, 500, C.muted);
      }
      if (geo.undecided) {
        const symbol = item('undecided', measured.pill + 8 + measured.legend['아직 정하지 않음']);
        pill(symbol, 2, 3, undefined, true);
        text(symbol, '아직 정하지 않음', 2 + measured.pill + 8, 20, 15, 500, C.muted);
      }
    }
    return svg;
  }
  function verify(svg, input) {
    const vb = svg.viewBox.baseVal, issues = [];
    const boxCache = new WeakMap();
    const box = el => {
      if (boxCache.has(el)) return boxCache.get(el);
      const b = el.getBBox(), matrix = svg.getScreenCTM().inverse().multiply(el.getScreenCTM());
      const points = [[b.x,b.y],[b.x+b.width,b.y],[b.x,b.y+b.height],[b.x+b.width,b.y+b.height]].map(([x,y]) => { const p = svg.createSVGPoint(); p.x=x; p.y=y; return p.matrixTransform(matrix); });
      const xs = points.map(p => p.x), ys = points.map(p => p.y), x = Math.min(...xs), y = Math.min(...ys);
      const result = {x, y, width:Math.max(...xs)-x, height:Math.max(...ys)-y};
      boxCache.set(el, result);
      return result;
    };
    const inside = (a, b) => a.x >= b.x - .5 && a.y >= b.y - .5 && a.x + a.width <= b.x + b.width + .5 && a.y + a.height <= b.y + b.height + .5;
    const canvas = {x: 0, y: 0, width: vb.width, height: vb.height};
    for (const t of [...svg.querySelectorAll('text')].filter(t => !t.closest('defs'))) if (parseFloat(getComputedStyle(t).fontSize) < 14) issues.push({target: t.textContent, message: '글자가 14px보다 작습니다.'});
    const tables = [...svg.querySelectorAll('g[data-table-id]')];
    for (const g of tables) {
      const b = box(g.querySelector('[data-table-box]'));
      for (const t of g.querySelectorAll('text')) if (!t.closest('[data-change-badge],[data-undecided-badge]') && !inside(box(t), b)) issues.push({target: g.getAttribute('data-table-id'), message: '글자가 테이블 밖에 있습니다.'});
    }
    for (let i = 0; i < tables.length; i++) for (let j = i + 1; j < tables.length; j++) {
      const a = box(tables[i].querySelector('[data-table-box]')), b = box(tables[j].querySelector('[data-table-box]'));
      if (!(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y)) issues.push({message: '테이블이 겹칩니다.'});
    }
    for (const e of [...svg.querySelectorAll('text,rect,path')].filter(e => !e.closest('defs'))) if (!inside(box(e), canvas)) issues.push({message: '그림이 캔버스 밖에 있습니다.'});
    for (const e of svg.querySelectorAll('[data-end-symbol]')) {
      if (!inside(box(e), canvas)) issues.push({message: '끝 기호가 캔버스 밖에 있습니다.'});
      const table = tables.find(t => t.getAttribute('data-table-id') === e.getAttribute('data-end-table'));
      const column = e.getAttribute('data-end-column'), [x,y] = e.getAttribute('data-port').split(',').map(Number);
      const bounds = table && box(table.querySelector('[data-table-box]'));
      const row = column && table && [...table.querySelectorAll('[data-column]')].find(r => r.getAttribute('data-column') === `${e.getAttribute('data-end-table')}.${column}`);
      const rb = row && box(row);
      const sameSide = !column && [...svg.querySelectorAll('[data-end-symbol]')].filter(other => other.getAttribute('data-end-table') === e.getAttribute('data-end-table') && Math.abs(Number(other.getAttribute('data-port').split(',')[0]) - x) < .5);
      if (!bounds || !Number.isFinite(x) || !Number.isFinite(y) || !(Math.abs(x-bounds.x)<.5 || Math.abs(x-bounds.x-bounds.width)<.5) ||
          (column ? !rb || y < rb.y || y > rb.y+rb.height : y <= bounds.y || y >= bounds.y+bounds.height || (sameSide.length === 1 && Math.abs(y-bounds.y-bounds.height/2)>.5)))
        issues.push({relations:e.getAttribute('data-relations').split(' '), message:'관계 끝이 지정된 컬럼 줄이나 테이블 변의 올바른 위치에 있지 않습니다.'});
    }
    const paths = [...svg.querySelectorAll('path[data-relation],path[data-trunk]')];
    const segments = p => {
      const root = svg.getScreenCTM(), matrix = root.inverse().multiply(p.getScreenCTM());
      const point = (x, y) => { const q = svg.createSVGPoint(); q.x = x; q.y = y; return q.matrixTransform(matrix); };
      let x = 0, y = 0; const pts = [];
      for (const [, cmd, rest] of p.getAttribute('d').matchAll(/([MLHV])([^MLHVZ]*)/g)) {
        const values = rest.trim().split(/[\s,]+/).filter(Boolean).map(Number);
        if (cmd === 'H') for (const v of values) { x = v; pts.push(point(x,y)); }
        else if (cmd === 'V') for (const v of values) { y = v; pts.push(point(x,y)); }
        else for (let i = 0; i < values.length; i += 2) { x = values[i]; y = values[i+1]; pts.push(point(x,y)); }
      }
      return pts.slice(1).map((b,i) => [pts[i],b]);
    };
    const allSegments = paths.map(p => ({p, segments:segments(p), ids:(p.getAttribute('data-relations') || p.getAttribute('data-relation')).split(' ')}));
    const overlap = (a,b,c,d) => Math.min(Math.max(a,b),Math.max(c,d)) - Math.max(Math.min(a,b),Math.min(c,d));
    for (const {p, segments:segs} of allSegments) for (const [a,b] of segs) for (const t of tables) {
      const v = box(t.querySelector('[data-table-box]'));
      if ((Math.abs(a.y-b.y)<.01 && a.y>v.y+.5 && a.y<v.y+v.height-.5 && overlap(a.x,b.x,v.x,v.x+v.width)>.5) ||
          (Math.abs(a.x-b.x)<.01 && a.x>v.x+.5 && a.x<v.x+v.width-.5 && overlap(a.y,b.y,v.y,v.y+v.height)>.5)) issues.push({relations:(p.getAttribute('data-relations') || p.getAttribute('data-relation')).split(' '), message:'관계선이 테이블을 통과합니다.'});
    }
    for (let i=0;i<allSegments.length;i++) for (let j=i+1;j<allSegments.length;j++) {
      const a=allSegments[i], b=allSegments[j];
      if (a.ids.some(id => b.ids.includes(id))) continue;
      for (const [p,q] of a.segments) for (const [r,s] of b.segments) {
        if ((Math.abs(p.y-q.y)<.01 && Math.abs(r.y-s.y)<.01 && Math.abs(p.y-r.y)<8 && overlap(p.x,q.x,r.x,s.x)>.5) ||
            (Math.abs(p.x-q.x)<.01 && Math.abs(r.x-s.x)<.01 && Math.abs(p.x-r.x)<8 && overlap(p.y,q.y,r.y,s.y)>.5)) issues.push({relations:[...a.ids, ...b.ids], message:'서로 다른 관계선이 8px 안에서 나란히 달립니다.'});
      }
    }
    const intersects = (a,b) => a.x < b.x+b.width && a.x+a.width > b.x && a.y < b.y+b.height && a.y+a.height > b.y;
    const hits = (v,a,b,pad = 1) => Math.min(a.x,b.x)-pad < v.x+v.width && Math.max(a.x,b.x)+pad > v.x && Math.min(a.y,b.y)-pad < v.y+v.height && Math.max(a.y,b.y)+pad > v.y;
    const symbols = [...svg.querySelectorAll('[data-end-symbol]')];
    const onSegment = (p, [a,b]) => (Math.abs(a.y-b.y)<.01 && Math.abs(p.y-a.y)<=1.5 && p.x>=Math.min(a.x,b.x)-1.5 && p.x<=Math.max(a.x,b.x)+1.5) || (Math.abs(a.x-b.x)<.01 && Math.abs(p.x-a.x)<=1.5 && p.y>=Math.min(a.y,b.y)-1.5 && p.y<=Math.max(a.y,b.y)+1.5);
    for (let i=0; i<input.relations.length; i++) {
      const id = `relations[${i}]`, own = allSegments.filter(p => p.ids.includes(id)).flatMap(p => p.segments);
      const ends = ['from','to'].map(which => symbols.find(e => e.getAttribute('data-end') === which && e.getAttribute('data-relations').split(' ').includes(id)));
      for (const [j, which] of ['from','to'].entries()) {
        const matches = symbols.filter(e => e.getAttribute('data-end') === which && e.getAttribute('data-relations').split(' ').includes(id));
        const e = ends[j], expected = input.relations[i][which];
        if (matches.length !== 1 || e.getAttribute('data-end-table') !== expected.table || e.getAttribute('data-end-column') !== (expected.column ?? '') || e.getAttribute('data-count') !== expected.count ||
            !!e.querySelector('[data-foot]') !== expected.count.endsWith('*') || !!e.querySelector('circle') !== expected.count.startsWith('0'))
          issues.push({relations:[id], message:'관계 끝이 입력의 테이블, 컬럼 또는 개수와 다릅니다.'});
      }
      const ports = ends.map(e => e && e.getAttribute('data-port').split(',').map(Number)).map(p => p && ({x:p[0],y:p[1]}));
      const seen = new Set(), todo = [];
      if (ports[0]) own.forEach((s,j) => { if (onSegment(ports[0],s)) { seen.add(j); todo.push(j); } });
      while (todo.length) { const s=own[todo.pop()]; own.forEach((t,j) => { if (!seen.has(j) && (s.some(p => onSegment(p,t)) || t.some(p => onSegment(p,s)))) { seen.add(j); todo.push(j); } }); }
      if (!ports[1] || ![...seen].some(j => onSegment(ports[1],own[j]))) issues.push({relations:[id],message:'관계선이 양 끝 기호에 이어지지 않습니다.'});
    }
    const title = svg.querySelector(':scope > text');
    if (title) {
      const b = box(title);
      if (tables.some(t => intersects(b,box(t.querySelector('[data-table-box]')))) || symbols.some(s => intersects(b,box(s))) || [...svg.querySelectorAll('[data-relation-label],[data-change-badge]')].some(e => intersects(b,box(e))) || allSegments.some(s => s.segments.some(([a,c]) => hits(b,a,c,0)))) issues.push({message:'제목이 다른 요소와 겹칩니다.'});
    }
    const labels = [...svg.querySelectorAll('[data-relation-label]')];
    for (const label of labels) {
      const id=label.getAttribute('data-relation-label'), b=box(label);
      if (!inside(b,canvas)) issues.push({target:id,message:'관계 이름이 캔버스 밖에 있습니다.'});
      if (tables.some(t => intersects(b,box(t.querySelector('[data-table-box]')))) ||
          [...svg.querySelectorAll('[data-end-symbol]')].some(e => intersects(b,box(e))) ||
          labels.some(other => other !== label && intersects(b,box(other)))) issues.push({target:id,message:'관계 이름이 다른 요소와 겹칩니다.'});
      if (allSegments.some(s => s.ids.some(other => other !== id) && s.segments.some(([a,c]) => hits(b,a,c)))) issues.push({target:id,message:'관계 이름이 다른 관계선과 겹칩니다.'});
      const own=allSegments.find(s => s.p.getAttribute('data-relation') === id);
      const carrier=own?.segments.findIndex(([a,c]) => Math.abs(a.y-c.y)<.01 && Math.abs(a.y-(b.y+b.height/2))<1.5 && Math.min(a.x,c.x)<=b.x && Math.max(a.x,c.x)>=b.x+b.width) ?? -1;
      if (carrier < 0) issues.push({target:id,message:'관계 이름이 자기 선 위에 있지 않습니다.'});
      else if (own.segments.some(([a,c],i) => i !== carrier && hits(b,a,c,2.001))) issues.push({target:id,message:'관계 이름이 자기 선의 꺾임에 너무 가깝습니다.'});
    }
    const badges = [...svg.querySelectorAll('[data-change-badge]')];
    const badgeOwners = new Map(badges.map(b => [b, b.closest('[data-table-id]')]));
    const outsideText = [...svg.querySelectorAll('text')].filter(t => !t.closest('[data-table-id]') && !t.closest('defs'));
    for (const badge of badges) {
      const id = badge.getAttribute('data-change-badge'), b = box(badge), owner = badgeOwners.get(badge);
      if (!inside(b, canvas)) issues.push({target:id, message:'변경 배지가 캔버스 밖에 있습니다.'});
      // a table's badge straddles its top edge (12px above it, 14px in from the right); a column's lies inside the table
      const tb = owner && box(owner.querySelector('[data-table-box]')), straddles = id.startsWith('tables[') && !id.includes('.columns');
      if (tables.some(t => t !== owner && intersects(b,box(t.querySelector('[data-table-box]'))) || t === owner && !inside(b, straddles ? {x: tb.x, y: tb.y - 12, width: tb.width, height: tb.height + 12} : tb))) issues.push({target:id, message:'변경 배지가 테이블과 겹치거나 테이블 밖에 있습니다.'});
      if (straddles && owner && (Math.abs(b.y - (tb.y - 12)) > .5 || Math.abs(b.x + b.width - (tb.x + tb.width - 14)) > .5)) issues.push({target:id, message:'변경 배지가 테이블 위 변 오른쪽 14px에 걸치지 않았습니다.'});
      if (badges.some(other => other !== badge && (!owner || !badgeOwners.get(other) || badgeOwners.get(other) === owner) && intersects(b,box(other))) || [...svg.querySelectorAll('[data-end-symbol]')].some(e => intersects(b,box(e))) || labels.some(l => intersects(b,box(l))) ||
          (owner ? [...owner.querySelectorAll('text'), ...outsideText] : [...svg.querySelectorAll('text')].filter(t => !t.closest('defs'))).some(t => !badge.contains(t) && intersects(b,box(t)))) issues.push({target:id, message:'변경 배지가 다른 표시와 겹칩니다.'});
      if (allSegments.some(s => s.ids.some(other => other !== id) && s.segments.some(([a,c]) => hits(b,a,c)))) issues.push({target:id, message:'변경 배지가 다른 관계선과 겹칩니다.'});
      if (id.startsWith('relations[')) {
        const own = allSegments.find(s => s.p.getAttribute('data-relation') === id);
        const carrier = own?.segments.findIndex(([a,c]) => Math.abs(a.y-c.y)<.01 && Math.abs(a.y-(b.y+b.height/2))<1.5 && Math.min(a.x,c.x)<=b.x && Math.max(a.x,c.x)>=b.x+b.width) ?? -1;
        if (carrier < 0 || own.segments.some(([a,c],i) => i !== carrier && hits(b,a,c,2.001))) issues.push({target:id, message:'변경 배지가 자기 선 위에 없거나 꺾임에 가깝습니다.'});
      }
    }
    return issues;
  }
  return {measure, trial: args => { const svg = build(args); document.body.appendChild(svg); try { return verify(svg, args.input); } finally { svg.remove(); } }, serialize: args => new XMLSerializer().serializeToString(build(args)), verify: args => verify(document.documentElement, args.input)};
}
