// Data-flow diagrams use a dedicated route for every directed relation.
import {colors, pinLight} from './colors.mjs';
export async function renderDataFlow(page, input, font) {
  await pinLight(page);
  await page.setViewport({width: 2400, height: 1600, deviceScaleFactor: 2});
  await page.setContent('<!doctype html><body></body>');
  const measured = await page.evaluate(async ({input, font}) => {
    const style = document.createElement('style');
    style.textContent = `body{font-family:${JSON.stringify(font)}} .sample{font-size:16px;font-weight:550}`;
    document.head.append(style);
    const sample = document.createElement('span'); sample.className = 'sample'; sample.textContent = '한글 측정 sample'; document.body.append(sample);
    await document.fonts.ready;
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    const wrapAt = (text, size, weight, max) => {
      ctx.font = `${weight} ${size}px ${JSON.stringify(font)}`;
      const lines = []; let line = '';
      for (const char of text) {
        if (line && ctx.measureText(line + char).width > max) { lines.push(line); line = ''; }
        line += char;
      }
      if (line) lines.push(line);
      return {lines, width: Math.ceil(Math.max(...lines.map(s => ctx.measureText(s).width), 1))};
    };
    const wrap = text => { const r = wrapAt(text, 16, 550, 220); return {lines: r.lines, width: r.width, height: r.lines.length * 22}; };
    const list = v => v === undefined ? [] : Array.isArray(v) ? v : [v];
    const wordWidth = (word, size, weight) => { ctx.font = `${weight} ${size}px ${JSON.stringify(font)}`; return Math.ceil(ctx.measureText(word).width); };
    const pill = wordWidth('미정', 14, 650) + 18, badges = Object.fromEntries(Object.entries({new: '새로', changed: '바뀜', removed: '없어짐'}).map(([k, v]) => [k, wordWidth(v, 14, 650) + 16]));
    return {pill, badges,
      // a node: its name, then the description lines (a text per item), then the reason; 14px lines 20px apart
      nodes: input.nodes.map(n => {
        const desc = list(n.description).map(t => wrapAt(t, 14, 500, 220)), why = n.undecided ? wrapAt(n.undecided, 14, 500, 220) : null;
        return {...wrap(n.name), desc: desc.map(d => d.lines), why: why ? why.lines : [], textWidth: Math.max(0, ...desc.map(d => d.width), why ? why.width : 0)};
      }),
      // a label: [미정 pill] words [change badge] in one bundle, the reason under the words
      labels: input.edges.map(e => {
        const m = wrap(e.label), why = e.undecided ? wrapAt(e.undecided, 14, 500, 220) : null, pillPart = why ? pill + 6 : 0, bundle = pillPart + m.width + (e.change ? 8 + badges[e.change] : 0);
        return {...m, labelWidth: m.width, whyLines: why ? why.lines : [], pillPart, bundle, width: Math.max(bundle, why ? why.width : 0), height: m.height + (why ? why.lines.length * 20 : 0)};
      }),
      legend: {undecided: wordWidth('아직 정하지 않음', 14, 500), new: wordWidth('이번에 새로 생김', 14, 500), changed: wordWidth('이번에 바뀜', 14, 500), removed: wordWidth('이번에 없어짐', 14, 500), direction: wordWidth('자료의 방향', 14, 500)},
      focus: input.focus ? wrap(input.focus) : null};
  }, {input, font});
  const session = await page.createCDPSession();
  try {
    await session.send('DOM.enable'); await session.send('CSS.enable');
    const {root} = await session.send('DOM.getDocument', {depth: -1});
    const {nodeId} = await session.send('DOM.querySelector', {nodeId: root.nodeId, selector: '.sample'});
    const {fonts} = await session.send('CSS.getPlatformFontsForNode', {nodeId});
    if (!fonts.length || fonts.some(f => f.familyName.toLowerCase() !== font.toLowerCase()))
      throw Object.assign(new Error(`글꼴을 사용할 수 없습니다: ${font}`), {code: 'FONT_UNAVAILABLE', stage: 'font', target: '.sample', unchecked: ['측정', '배치', '최종 SVG', '저장']});
  } finally { await session.detach(); }
  // Stable process order: remove cycle constraints when no unranked process is ready.
  const processes = input.nodes.filter(n => n.role === 'process'), remaining = [...processes], ordered = [];
  while (remaining.length) {
    const ready = remaining.find(n => !input.edges.some(e => e.to === n.id && remaining.some(x => x.id === e.from)));
    const chosen = ready || remaining[0]; ordered.push(chosen); remaining.splice(remaining.indexOf(chosen), 1);
  }
  const nodes = [...input.nodes.filter(n => n.role === 'subject'), ...ordered, ...input.nodes.filter(n => n.role === 'store')];
  const degree = new Map(nodes.map(n => [n.id, 0]));
  for (const e of input.edges) { degree.set(e.from, degree.get(e.from) + 1); degree.set(e.to, degree.get(e.to) + 1); }
  const labelHeight = Math.max(22, ...measured.labels.map(m => m.height));
  const gap = Math.max(300, ...measured.labels.map(m => m.width + 100));
  const trackIndex = new Map(), returnIndex = new Map();
  const indexes=input.edges.map((e,i)=>({i,a:nodes.findIndex(n=>n.id===e.from),b:nodes.findIndex(n=>n.id===e.to)}));
  // Outer intervals get the outer tracks, reducing avoidable crossings.
  indexes.filter(v=>Math.abs(v.a-v.b)!==1).sort((a,b)=>Math.abs(b.a-b.b)-Math.abs(a.a-a.b)||a.i-b.i).forEach(v=>{
    const tracks=v.a<v.b?trackIndex:returnIndex; tracks.set(v.i,tracks.size);
  });
  // First track line: a label stands above it, so there must be room for the label (no picture title above).
  const firstTrackY = trackIndex.size ? labelHeight + 20 : 50;
  const nodeY = firstTrackY + 20 + trackIndex.size * (labelHeight + 38) + (measured.focus?.height || 0);
  let x = 70;
  const placed = nodes.map(n => {
    const m = measured.nodes[input.nodes.indexOf(n)];
    // the two marks on the top edge stand 14px in from the sides with room between them
    const markNeed = (n.undecided !== undefined || n.change ? 28 : 0) + (n.undecided !== undefined ? measured.pill : 0) + (n.change ? measured.badges[n.change] : 0) + (n.undecided !== undefined && n.change ? 12 : 0);
    const extra = m.desc.reduce((a, d) => a + d.length, 0) + m.why.length, span = 22 * (m.lines.length - 1) + (extra ? 22 + 20 * (extra - 1) : 0);
    const width = Math.max(180, m.width + 44, m.textWidth + 44, markNeed, (degree.get(n.id) + 1) * 20);
    const height = Math.max(n.role === 'store' ? 125 : 100, span + 74 + (n.number ? 24 : 0));
    const p = {id: n.id, role: n.role, name: n.name, number: n.number, x, y: nodeY, width, height, lines: m.lines, desc: m.desc, why: m.why, span, ...(n.undecided !== undefined ? {undecided: true} : {}), ...(n.change ? {change: n.change} : {})};
    x += width + gap; return p;
  });
  const byId = new Map(placed.map(p => [p.id, p])), portX = new Map();
  for(const n of placed) for(const tracks of [trackIndex,returnIndex]) {
    const related=[...tracks.keys()].filter(i=>input.edges[i].from===n.id||input.edges[i].to===n.id);
    related.sort((i,j)=>{
      const a=input.edges[i], b=input.edges[j], incomingA=a.to===n.id, incomingB=b.to===n.id;
      if(incomingA!==incomingB) return incomingA?-1:1;
      const spanA=Math.abs(indexes[i].a-indexes[i].b),spanB=Math.abs(indexes[j].a-indexes[j].b);
      return (incomingA?spanA-spanB:spanB-spanA)||i-j;
    });
    related.forEach((i,k)=>portX.set(`${i}:${n.id}`,n.x+n.width*(k+1)/(related.length+1)));
  }
  let routes = input.edges.map((e, i) => {
    const a = byId.get(e.from), b = byId.get(e.to);
    const ax = portX.get(`${i}:${a.id}`) ?? a.x+a.width/2, bx = portX.get(`${i}:${b.id}`) ?? b.x+b.width/2, y = firstTrackY + (trackIndex.get(i) ?? 0) * (labelHeight + 38);
    const lo = Math.min(placed.indexOf(a), placed.indexOf(b));
    const left = placed[lo], right = placed[lo + 1];
    const anchorY = (n, px) => n.role === 'store' ? n.y + 12 - 12 * Math.sqrt(Math.max(0, 1 - ((px - n.x - n.width / 2) / (n.width / 2)) ** 2)) : n.y;
    return {ax, bx, ay: anchorY(a, ax), by: anchorY(b, bx), y, labelX: (left.x + left.width + right.x) / 2, ...measured.labels[i]};
  });
  // Relations between adjacent columns can use short, distinct horizontal tracks.
  const adjacentGroups = new Map();
  for (const [i,e] of input.edges.entries()) {
    const a=placed.indexOf(byId.get(e.from)), b=placed.indexOf(byId.get(e.to));
    if (Math.abs(a-b)!==1) continue;
    const key=Math.min(a,b), list=adjacentGroups.get(key)||[]; list.push(i); adjacentGroups.set(key,list);
  }
  for (const [key,list] of adjacentGroups) {
    const left=placed[key], right=placed[key+1];
    const h=Math.max(left.height,right.height,(list.length+1)*(labelHeight+30));
    left.height=h; right.height=h;
  }
  for (const [key,list] of adjacentGroups) {
    const left=placed[key], right=placed[key+1], h=Math.min(left.height,right.height);
    list.forEach((i,k)=>{
      const y=nodeY + h*(k+1)/(list.length+1), sx=left.x+left.width, ex=right.x;
      const forward=input.edges[i].from===left.id;
      routes[i]={d:forward?`M ${sx} ${y} H ${ex}`:`M ${ex} ${y} H ${sx}`,labelX:(sx+ex)/2,labelY:y,...measured.labels[i]};
    });
  }
  const bottom = nodeY + Math.max(...placed.map(p => p.height));
  const bottomAnchor = (n,px) => {
    if(n.role!=='store') return n.y+n.height;
    // Solve the cylinder's cubic bottom edge at the selected horizontal port.
    const fraction=(px-n.x)/n.width; let lo=0,hi=1;
    for(let i=0;i<40;i++) { const t=(lo+hi)/2; if(3*t*t-2*t*t*t<fraction) lo=t; else hi=t; }
    const t=(lo+hi)/2;
    return n.y+n.height-12+48*t*(1-t);
  };
  for(const [i,k] of returnIndex) {
    const e=input.edges[i], r=routes[i], a=byId.get(e.from), b=byId.get(e.to);
    r.ay=bottomAnchor(a,r.ax); r.by=bottomAnchor(b,r.bx);
    r.y=bottom+labelHeight+50+k*(labelHeight+38);
  }
  let width = Math.ceil(x - gap + 70), height = Math.ceil(bottom + (returnIndex.size ? labelHeight+50+(returnIndex.size-1)*(labelHeight+38)+70 : 110));
  // A shared subject on each side of independent processes is a parallel flow.
  const subjects = placed.filter(n => n.role === 'subject');
  const parallel = subjects.length === 2 && placed.length === processes.length + 2 &&
    processes.length > 0 && input.edges.every(e => {
      const a = byId.get(e.from), b = byId.get(e.to);
      return (a.role === 'subject' && b.role === 'process') || (b.role === 'subject' && a.role === 'process');
    }) && input.edges.every(e => input.edges.filter(f => f.from === e.from && f.to === e.to || f.from === e.to && f.to === e.from).length === 1);
  if (parallel) {
    const ps = ordered.map(n => byId.get(n.id)), [left,right] = subjects;
    const maxWidth = Math.max(...ps.map(n => n.width));
    const separation = Math.max(400, gap + input.edges.length * 18);
    const top = 70 + (measured.focus?.height || 0);
    const step = Math.max(...ps.map(n => n.height)) + labelHeight + 90;
    ps.forEach((n,i) => { n.x = 70 + left.width + separation; n.y = top + i * step; });
    left.x = 70; right.x = ps[0].x + maxWidth + separation;
    const mid = (ps[0].y + ps.at(-1).y + ps.at(-1).height) / 2;
    left.y = mid - left.height / 2; right.y = mid - right.height / 2;
    const used = new Map(subjects.map(n => [n.id, 0]));
    routes = input.edges.map((e,i) => {
      const a=byId.get(e.from), b=byId.get(e.to), subject=a.role==='subject'?a:b, proc=a.role==='process'?a:b;
      const onLeft=subject===left, fromSubject=a===subject;
      const k=used.get(subject.id)+1; used.set(subject.id,k);
      const sy=subject.y + subject.height * k / (degree.get(subject.id)+1);
      const py=proc.y+proc.height/2;
      const sx=onLeft?subject.x+subject.width:subject.x;
      const px=onLeft?proc.x:proc.x+proc.width;
      const lane=onLeft?sx+k*18:sx-k*18;
      const d=fromSubject?`M ${sx} ${sy} H ${lane} V ${py} H ${px}`:`M ${px} ${py} H ${lane} V ${sy} H ${sx}`;
      const labelX=onLeft?px-gap/2:px+gap/2;
      return {d, labelX, labelY:py, ...measured.labels[i]};
    });
    width = Math.ceil(right.x + right.width + 70);
    height = Math.ceil(ps.at(-1).y + ps.at(-1).height + 110);
  } else if (subjects.length === 1 && processes.length === 1 && placed.length === 3 &&
      placed.some(n => n.role === 'store') && input.edges.every(e => e.from === processes[0].id || e.to === processes[0].id)) {
    // Adjacent read/write relations have separate, short parallel tracks.
    const proc = byId.get(processes[0].id), left=subjects[0], right=placed.find(n=>n.role==='store');
    const counts = new Map([[left.id, 0], [right.id, 0]]);
    for (const e of input.edges) { const other=e.from===proc.id?e.to:e.from; counts.set(other, counts.get(other)+1); }
    const maxCount=Math.max(...counts.values());
    const h=Math.max(130, (maxCount+1)*(labelHeight+36));
    left.x=70; proc.x=left.x+left.width+gap; right.x=proc.x+proc.width+gap;
    for(const n of [left,proc,right]) { n.y=50+(measured.focus?.height||0); n.height=Math.max(n.height,h); }
    const used=new Map([[left.id,0],[right.id,0]]);
    routes=input.edges.map((e,i)=>{
      const other=byId.get(e.from===proc.id?e.to:e.from), k=used.get(other.id)+1; used.set(other.id,k);
      const y=proc.y+h*k/(counts.get(other.id)+1);
      const sx=other===left?other.x+other.width:proc.x+proc.width;
      const ex=other===left?proc.x:other.x;
      const fromLeft=e.from===(other===left?other.id:proc.id);
      return {d:fromLeft?`M ${sx} ${y} H ${ex}`:`M ${ex} ${y} H ${sx}`,labelX:(sx+ex)/2,labelY:y,...measured.labels[i]};
    });
    width=Math.ceil(right.x+right.width+70);height=Math.ceil(proc.y+Math.max(left.height,proc.height,right.height)+110);
  }
  let legendEnd = 352 + measured.legend.direction + 40;
  for (const c of ['new','changed','removed']) if (input.nodes.some(n => n.change === c) || input.edges.some(e => e.change === c)) legendEnd += measured.badges[c] + 8 + measured.legend[c] + 30;
  if (input.nodes.some(n => n.undecided !== undefined) || input.edges.some(e => e.undecided !== undefined)) legendEnd += measured.pill + 8 + measured.legend.undecided + 30;
  width = Math.max(width, 650, Math.ceil(legendEnd));
  if (width > 100000 || height > 100000) throw Object.assign(new Error('문구와 관계가 너무 커서 그림을 배치할 수 없습니다.'), {code: 'LIMIT_EXCEEDED', stage: 'layout', target: 'nodes/edges', unchecked: ['최종 SVG', '저장']});
  const svg = await page.evaluate(({input, font, placed, routes, width, height, focus, measured, colors}) => {
    const C = colors.C;
    const ns = 'http://www.w3.org/2000/svg';
    const el = (tag, attrs, parent) => {const e = document.createElementNS(ns, tag); for (const [k,v] of Object.entries(attrs)) e.setAttribute(k, String(v)); parent?.append(e); return e;};
    const svg = el('svg', {xmlns: ns, class: colors.root, width, height, viewBox: `0 0 ${width} ${height}`});
    el('title', {}, svg).textContent = input.title;
    el('rect', {x:0,y:0,width,height,fill:C.paper}, svg);
    const defs = el('defs', {}, svg), marker = el('marker', {id:'arrow',viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:7,markerHeight:7,orient:'auto'}, defs);
    el('style', {}, defs).textContent = colors.style;
    el('path', {d:'M 0 0 L 10 5 L 0 10 z',fill:C.line}, marker);
    if (input.edges.some(e => e.change === 'new')) el('path', {d:'M 0 0 L 10 5 L 0 10 z',fill:C.new}, el('marker', {id:'arrow-new',viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:7,markerHeight:7,orient:'auto'}, defs));
    const WHY = C.noteInk, GREEN = C.new, MUTED = C.muted, WORD = {new:'새로',changed:'바뀜',removed:'없어짐'};
    const text = (parent, x, y, content, attrs={}) => {const t=el('text',{x,y,'font-family':font,'font-size':16,fill:C.ink,...attrs},parent);t.textContent=content;return t;};
    if (input.focus) {
      const ps = placed.filter(n => n.role === 'process');
      if (ps.length) {
        const a={x:Math.min(...ps.map(n=>n.x)),y:Math.min(...ps.map(n=>n.y))}, maxX=Math.max(...ps.map(n=>n.x+n.width)), maxY=Math.max(...ps.map(n=>n.y+n.height));
        el('rect',{x:a.x-24,y:a.y-35,width:maxX-a.x+48,height:maxY-a.y+60,fill:'none',stroke:C.edge,'stroke-dasharray':'7 5'},svg);
        focus.lines.forEach((line,i) => text(svg,a.x-12,a.y-14-(focus.lines.length-1-i)*22,line,{'font-size':15}));
      }
    }
    // 24px pills: the change badge (green, or white with a grey border when removed) and the yellow 미정
    const pill = (parent, kind, x, y, w, attrs = {}) => {
      const g = el('g', attrs, parent), removed = kind === 'removed', undecided = kind === 'undecided';
      el('rect', {x, y, width: w, height: 24, rx: 12, fill: undecided ? C.note : removed ? C.paper : GREEN, ...(undecided ? {stroke: C.noteEdge, 'stroke-width': 1.5} : removed ? {stroke: C.edge} : {})}, g);
      text(g, x + w / 2, y + 16.48, undecided ? '미정' : WORD[kind], {'text-anchor': 'middle', 'font-size': 14, 'font-weight': 650, fill: undecided ? WHY : removed ? MUTED : C.onAccent});
    };
    // A wrapped 14px text is one <text> of tspans; each line but the last keeps its space so it reads as written, and a
    // centred line moves half a space right to stay centred.
    const space = (() => { const c = document.createElement('canvas').getContext('2d'); c.font = `500 14px ${JSON.stringify(font)}`; return c.measureText(' ').width; })();
    const wrapped = (parent, lines, x, y0, pitch, fill, attrs = {}) => {
      const t = el('text', {'font-family': font, 'font-size': 14, 'font-weight': 500, fill, 'text-anchor': 'middle', ...attrs}, parent);
      lines.forEach((line, k) => { const last = k === lines.length - 1; el('tspan', {x: last ? x : x + space / 2, y: y0 + k * pitch}, t).textContent = last ? line : `${line} `; });
    };
    input.edges.forEach((e,i)=>{
      const r=routes[i], removed = e.change === 'removed';
      el('path',{'data-edge-index':i,'data-from':e.from,'data-to':e.to,d:r.d || `M ${r.ax} ${r.ay} V ${r.y} H ${r.bx} V ${r.by}`,fill:'none',stroke:e.change === 'new' ? GREEN : C.line,'stroke-width':1.8,'marker-end':e.change === 'new' ? 'url(#arrow-new)' : 'url(#arrow)',...(removed ? {opacity:0.45} : {})},svg);
      // the label block stands on its line: the reason right above the line, the words above it, [미정] before and the badge after the words
      const block = el('g',{'data-edge-block-index':i},svg), line = r.labelY ?? r.y, whyN = r.whyLines.length, lastBase = line - 8 - whyN * 20, firstBase = lastBase - (r.lines.length - 1) * 22;
      const left = r.labelX - r.bundle / 2, textX = left + r.pillPart + r.labelWidth / 2;
      const label=el('text',{'data-edge-label-index':i,'font-family':font,'font-size':16,'font-weight':550,fill:removed ? MUTED : C.ink,'text-anchor':'middle',...(removed ? {'text-decoration':'line-through'} : {})},block);
      r.lines.forEach((l,j)=>{const span=el('tspan',{x:textX,y:firstBase+j*22},label);span.textContent=l;});
      if (whyN) wrapped(block, r.whyLines, r.labelX, line - 8 - (whyN - 1) * 20, 20, WHY, {'data-edge-why-index':i});
      if (whyN) pill(block, 'undecided', left, firstBase - 17.5, measured.pill, {'data-undecided-edge':i});
      if (e.change) pill(block, e.change, left + r.pillPart + r.labelWidth + 8, lastBase - 17.5, measured.badges[e.change], {'data-change-edge':i});
    });
    placed.forEach(n=>{
      const g=el('g',{'data-node-id':n.id},svg), common={fill:C.paper,stroke:n.change === 'new' ? GREEN : C.edge,'stroke-width':1.8,...(n.change === 'removed' ? {'stroke-dasharray':'3 4'} : {})};
      if(n.role==='store') {
        el('path',{d:`M ${n.x} ${n.y+12} V ${n.y+n.height-12} C ${n.x} ${n.y+n.height+4} ${n.x+n.width} ${n.y+n.height+4} ${n.x+n.width} ${n.y+n.height-12} V ${n.y+12}`,...common},g);
        el('ellipse',{cx:n.x+n.width/2,cy:n.y+12,rx:n.width/2,ry:12,...common},g);
      } else el('rect',{x:n.x,y:n.y,width:n.width,height:n.height,rx:n.role==='process'?18:0,...common},g);
      const start=n.y+n.height/2-n.span/2+(n.number?10:5), cx=n.x+n.width/2, struck=n.change === 'removed';
      if(n.number) text(g,cx,start-26,n.number,{'text-anchor':'middle','font-size':14,fill:C.muted});
      n.lines.forEach((line,i)=>text(g,cx,start+i*22,line,{'text-anchor':'middle','font-weight':550,...(struck ? {fill:MUTED,'text-decoration':'line-through'} : {})}));
      // under the name: the description (a text per item), then the reason in the 미정 colour
      let y=start+(n.lines.length-1)*22+22;
      for(const d of n.desc) { wrapped(g,d,cx,y,20,C.ink,{'data-node-desc':''}); y+=20*d.length; }
      if(n.why.length) wrapped(g,n.why,cx,y,20,WHY,{'data-node-why':''});
      // the marks straddle the top edge, 14px in: 미정 on the left, the change on the right
      if(n.undecided) pill(svg,'undecided',n.x+14,n.y-12,measured.pill,{'data-undecided-for':n.id});
      if(n.change) pill(svg,n.change,n.x+n.width-14-measured.badges[n.change],n.y-12,measured.badges[n.change],{'data-change-for':n.id});
    });
    const base=height-35;
    const legend=el('g',{'data-legend':''},svg), style={fill:C.paper,stroke:C.edge,'stroke-width':1.5};
    el('rect',{x:30,y:base-13,width:22,height:15,...style},legend);
    text(legend,60,base,'주체',{'font-size':14,fill:C.muted});
    el('rect',{x:115,y:base-13,width:22,height:15,rx:5,...style},legend);
    text(legend,145,base,'처리',{'font-size':14,fill:C.muted});
    el('path',{d:`M 202 ${base-10} V ${base-1} C 202 ${base+4} 224 ${base+4} 224 ${base-1} V ${base-10}`,...style},legend);
    el('ellipse',{cx:213,cy:base-10,rx:11,ry:3,...style},legend);
    text(legend,232,base,'저장소',{'font-size':14,fill:C.muted});
    el('path',{d:`M 315 ${base-5} H 342`,fill:'none',stroke:C.line,'stroke-width':1.8,'marker-end':'url(#arrow)'},legend);
    text(legend,352,base,'자료의 방향',{'font-size':14,fill:C.muted});
    // the marks of the picture, only the ones used: the change badges, 미정
    let lx = 352 + measured.legend.direction + 40;
    const used = [...['new','changed','removed'].filter(c => input.nodes.some(n => n.change === c) || input.edges.some(e => e.change === c)).map(c => [c, measured.badges[c], {new:'이번에 새로 생김',changed:'이번에 바뀜',removed:'이번에 없어짐'}[c], measured.legend[c]]),
      ...(input.nodes.some(n => n.undecided !== undefined) || input.edges.some(e => e.undecided !== undefined) ? [['undecided', measured.pill, '아직 정하지 않음', measured.legend.undecided]] : [])];
    for (const [kind, w, words, tw] of used) { pill(legend, kind, lx, base - 17, w); text(legend, lx + w + 8, base, words, {'font-size':14,fill:C.muted}); lx += w + 8 + tw + 30; }
    return new XMLSerializer().serializeToString(svg);
  }, {input,font,placed,routes,width,height,focus:measured.focus,measured,colors});
  await page.goto(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  await page.evaluate(() => document.fonts.ready);
  const finalSession = await page.createCDPSession();
  try {
    await finalSession.send('DOM.enable'); await finalSession.send('CSS.enable');
    const {root} = await finalSession.send('DOM.getDocument', {depth: -1});
    const {nodeIds} = await finalSession.send('DOM.querySelectorAll', {nodeId: root.nodeId, selector: 'text'});
    for (const nodeId of nodeIds) {
      const {fonts} = await finalSession.send('CSS.getPlatformFontsForNode', {nodeId});
      if (!fonts.length || fonts.some(f => f.familyName.toLowerCase() !== font.toLowerCase()))
        throw Object.assign(new Error(`최종 SVG에 요청한 글꼴을 사용할 수 없습니다: ${font}`), {code:'FONT_UNAVAILABLE', stage:'font', target:'최종 SVG 글자', unchecked:['최종 SVG', '저장']});
    }
  } finally { await finalSession.detach(); }
  const check = await page.evaluate(({input}) => {
    const svg=document.querySelector('svg'), nodes=[...svg.querySelectorAll('[data-node-id]')], edges=[...svg.querySelectorAll('path[data-edge-index]')], labels=[...svg.querySelectorAll('[data-edge-label-index]')], blocks=[...svg.querySelectorAll('[data-edge-block-index]')];   // a block: the label with its pill, badge and reason
    const box=e=>{const b=e.getBBox();return {x:b.x,y:b.y,w:b.width,h:b.height};};
    const overlap=(a,b)=>a.x<b.x+b.w && b.x<a.x+a.w && a.y<b.y+b.h && b.y<a.y+a.h;
    const issues=[];
    if(nodes.length!==input.nodes.length || edges.length!==input.edges.length || labels.length!==input.edges.length) issues.push('대상 또는 관계 수가 다릅니다.');
    for(const [i,e] of input.edges.entries()) {
      const p=edges[i], l=labels[i];
      if(!p || p.dataset.from!==e.from || p.dataset.to!==e.to || !p.getAttribute('marker-end') || l?.textContent.replace(/\s/g,'')!==e.label.replace(/\s/g,'')) issues.push(`관계 ${i}가 원본과 다릅니다.`);
    }
    const marker=svg.querySelector('marker#arrow');
    if(!marker?.querySelector('path,polygon,polyline')) issues.push('화살촉이 없습니다.');
    const segments = p => {
      const tokens=p.getAttribute('d').match(/[MHV]|-?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?/gi) || [];
      let x=0,y=0,i=0, out=[];
      while(i<tokens.length) {const op=tokens[i++], a=x,b=y;
        if(op==='M'){x=Number(tokens[i++]);y=Number(tokens[i++]);continue;}
        if(op==='H')x=Number(tokens[i++]);else if(op==='V')y=Number(tokens[i++]);else return [];
        out.push({x1:a,y1:b,x2:x,y2:y});
      } return out;
    };
    const all=edges.map(segments), intersects=(s,b) => s.x1===s.x2 ?
      s.x1>b.x && s.x1<b.x+b.w && Math.max(s.y1,s.y2)>b.y && Math.min(s.y1,s.y2)<b.y+b.h :
      s.y1>b.y && s.y1<b.y+b.h && Math.max(s.x1,s.x2)>b.x && Math.min(s.x1,s.x2)<b.x+b.w;
    for(const [i,p] of edges.entries()) {
      const parts=all[i]; if(!parts.length) {issues.push(`관계 ${i}의 경로가 올바르지 않습니다.`);continue;}
      const src=nodes.find(n=>n.dataset.nodeId===input.edges[i].from), dst=nodes.find(n=>n.dataset.nodeId===input.edges[i].to);
      const inBox=(point,node)=>{const b=box(node);return point.x>=b.x-1 && point.x<=b.x+b.w+1 && point.y>=b.y-1 && point.y<=b.y+b.h+1;};
      const onOutline=(point,node)=>[...node.querySelectorAll('rect,ellipse,path')].some(shape=>shape.isPointInStroke(new DOMPoint(point.x,point.y)));
      const start={x:parts[0].x1,y:parts[0].y1}, end={x:parts.at(-1).x2,y:parts.at(-1).y2};
      if(!src||!dst||!inBox(start,src)||!inBox(end,dst)||!onOutline(start,src)||!onOutline(end,dst)) issues.push(`관계 ${i}가 대상 테두리에 닿지 않습니다.`);
      for(const n of nodes) if(parts.some((s,k)=>!(n===src&&k===0)&&!(n===dst&&k===parts.length-1)&&intersects(s,box(n)))) issues.push(`관계 ${i}가 대상 ${n.dataset.nodeId}을 가립니다.`);
      for(const l of blocks) if(parts.some(s=>intersects(s,box(l)))) issues.push(`관계 ${i}가 자료 이름을 가립니다.`);
      for(const t of svg.querySelectorAll('text')) if(!labels.includes(t) && !nodes.some(n=>n.contains(t)) && parts.some(s=>intersects(s,box(t)))) issues.push(`관계 ${i}가 그림의 글자를 가립니다.`);
      if(p.getAttribute('marker-end')!==(input.edges[i].change==='new' ? 'url(#arrow-new)' : 'url(#arrow)') || p.getAttribute('marker-start')) issues.push(`관계 ${i}의 화살촉이 올바르지 않습니다.`);
      if((input.edges[i].change==='new')!==(getComputedStyle(p).stroke==='rgb(46, 125, 79)') || Math.abs(parseFloat(getComputedStyle(p).opacity)-(input.edges[i].change==='removed'?0.45:1))>0.02) issues.push(`관계 ${i}의 선 색이나 흐림이 변경 상태와 다릅니다.`);
    }
    for(let i=0;i<all.length;i++) for(let j=i+1;j<all.length;j++) for(const a of all[i]) for(const b of all[j]) {
      const av=a.x1===a.x2,bv=b.x1===b.x2;
      if(av===bv) {
        const same=av?Math.abs(a.x1-b.x1)<0.01:Math.abs(a.y1-b.y1)<0.01;
        const lo=av?Math.max(Math.min(a.y1,a.y2),Math.min(b.y1,b.y2)):Math.max(Math.min(a.x1,a.x2),Math.min(b.x1,b.x2));
        const hi=av?Math.min(Math.max(a.y1,a.y2),Math.max(b.y1,b.y2)):Math.min(Math.max(a.x1,a.x2),Math.max(b.x1,b.x2));
        if(same && lo<=hi) issues.push(`관계 ${i}, ${j}가 선을 공유하거나 닿습니다.`);
      } else {
        const v=av?a:b,h=av?b:a;
        const inside=(n,a,b)=>n>Math.min(a,b)+0.01 && n<Math.max(a,b)-0.01;
        const on=(n,a,b)=>n>=Math.min(a,b)-0.01 && n<=Math.max(a,b)+0.01;
        if(on(v.x1,h.x1,h.x2)&&on(h.y1,v.y1,v.y2)&&!(inside(v.x1,h.x1,h.x2)&&inside(h.y1,v.y1,v.y2))) issues.push(`관계 ${i}, ${j}가 선 끝에서 닿습니다.`);
      }
    }
    for(const node of nodes) {
      const shape=node.querySelector('rect') || node.querySelector('path');
      if(!shape) {issues.push(`대상 ${node.dataset.nodeId}의 도형이 없습니다.`);continue;}
      const b=box(shape);
      for(const t of node.querySelectorAll('text')) {const q=box(t); if(q.x<b.x || q.x+q.w>b.x+b.w || q.y<b.y || q.y+q.h>b.y+b.h) issues.push(`대상 ${node.dataset.nodeId}의 글자가 도형 밖으로 나갑니다.`);}
    }
    for(const e of [...nodes,...edges,...blocks,...svg.querySelectorAll('text,[data-undecided-for],[data-change-for]')]) { const b=box(e),v=svg.viewBox.baseVal; if(b.x < -1 || b.y < -1 || b.x+b.w>v.width+1 || b.y+b.h>v.height+1) issues.push('그림 내용이 잘립니다.'); }
    for(let i=0;i<blocks.length;i++) for(let j=i+1;j<blocks.length;j++) if(overlap(box(blocks[i]),box(blocks[j]))) issues.push(`관계 ${i}, ${j}의 자료 이름이 겹칩니다.`);
    for(const n of nodes) for(const l of blocks) if(overlap(box(n),box(l))) issues.push(`대상 ${n.dataset.nodeId}과 자료 이름이 겹칩니다.`);
    // the marks of a box straddle its top edge (12px above it) and stand clear of every other box, label block and line
    const marks=[...svg.querySelectorAll('[data-undecided-for],[data-change-for]')];
    if(marks.length!==input.nodes.reduce((n,x)=>n+(x.undecided!==undefined?1:0)+(x.change?1:0),0)) issues.push('상자 위 표시의 수가 입력과 다릅니다.');
    if(blocks.length!==input.edges.length || svg.querySelectorAll('[data-undecided-edge]').length!==input.edges.filter(e=>e.undecided!==undefined).length || svg.querySelectorAll('[data-change-edge]').length!==input.edges.filter(e=>e.change).length) issues.push('관계의 표시 수가 입력과 다릅니다.');
    for(const m of marks) {
      const b=box(m), id=m.dataset.undecidedFor ?? m.dataset.changeFor, own=nodes.find(n=>n.dataset.nodeId===id), ob=own && box(own);
      if(!own || Math.abs(b.y-(ob.y-12))>.6 || b.x<ob.x || b.x+b.w>ob.x+ob.w) issues.push(`대상 ${id}의 표시가 위 변에 걸쳐 있지 않습니다.`);
      for(const n of nodes) if(n!==own && overlap(b,box(n))) issues.push(`대상 ${id}의 표시가 대상 ${n.dataset.nodeId}와 겹칩니다.`);
      for(const l of blocks) if(overlap(b,box(l))) issues.push(`대상 ${id}의 표시가 자료 이름과 겹칩니다.`);
      for(const [i,parts] of all.entries()) if(parts.some(s=>intersects(s,b))) issues.push(`대상 ${id}의 표시가 관계 ${i}의 선과 겹칩니다.`);
    }
    return issues;
  },{input});
  if(check.length) throw Object.assign(new Error(check[0]),{code:'LAYOUT_FAILED',stage:'verification',target:'최종 SVG',unchecked:['저장']});
  return {svg, checks:{fontVerified:true,relationsVerified:true,labelsVerified:true}};
}
