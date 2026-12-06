import {gutters} from './erd-channel.mjs';

export function layoutErd(input, measured, variant = 0, work = {used: 0, limit: 250000}) {
  const spend = (stage = 'layout') => {
    (work.stages ||= {})[stage] = (work.stages[stage] || 0) + 1;
    if (++work.used > work.limit) throw Object.assign(new Error('배치 계산량 한도를 넘었습니다.'), {workLimit: true});
  };
  spend();
  return layoutWithSides(input, measured, variant, spend);
}

function layoutWithSides(input, measured, variant, spend) {
  const n = input.tables.length, index = new Map(input.tables.map((t, i) => [t.id, i]));
  const neighbors = input.tables.map(() => []);
  input.relations.forEach(r => {
    const a = index.get(r.from.table), b = index.get(r.to.table);
    if (a !== b) { neighbors[a].push(b); neighbors[b].push(a); }
  });
  const depth = Array(n).fill(-1), columns = [], layers = [], standalone = [];
  // Keep the existing highest-degree root choice, but collect disconnected tables separately.
  while (depth.includes(-1)) {
    const remaining = depth.map((d, i) => d === -1 ? i : -1).filter(i => i >= 0);
    const root = remaining.reduce((a, b) => neighbors[b].length > neighbors[a].length ? b : a);
    if (!neighbors[root].length) { depth[root] = -2; standalone.push(root); continue; }
    const queue = [root], levels = new Map([[root, 0]]); depth[root] = 0;
    for (let q = 0; q < queue.length; q++) for (const b of neighbors[queue[q]]) if (depth[b] === -1) {
      depth[b] = 0; levels.set(b, levels.get(queue[q]) + 1); queue.push(b);
    }
    const component = [];
    for (const i of queue) (component[levels.get(i)] ||= []).push(i);
    layers.push(...component);
  }
  const tableWidth = i => {
    const m = measured.tables[i], t = input.tables[i];
    // the two marks on the top edge stand 14px in from the sides, with room between; a column holds its name, the 미정 pill,
    // its type, NULL and its badge in one line, and its reason (under the name) must fit too
    const marks = (t.undecided ? measured.pill : 0) + (t.change ? measured.badges[t.change] : 0);
    return Math.ceil(Math.max(180, m.name + 32, m.textWidth + 32, marks ? marks + 40 : 0, ...m.rows.map((r,j) => Math.max(24 + r.keys * 33 + r.name + (r.pill ? r.pill + 8 : 0) + (r.type ? r.type + 24 : 0) + (r.nullable ? r.nullable + 16 : 0) + (t.columns[j].change ? measured.badges[t.columns[j].change] + 8 : 0), r.textWidth ? 24 + r.keys * 33 + r.textWidth + 12 : 0))));
  };
  // Size before choosing columns using all distinct end identities as an upper
  // bound for either side; the same dimensions are used for placement.
  const endKeys = input.tables.map(t => Array.from({length: (t.columns?.length || 0) + 1}, () => new Set()));
  for (const [ri,r] of input.relations.entries()) for (const [which,e,other] of [['from',r.from,r.to],['to',r.to,r.from]]) {
    const i=index.get(e.table), t=input.tables[i], row=t.columns?.findIndex(c => c.name === e.column) ?? -1;
    const fade=r.change === 'removed' || t.change === 'removed' || input.tables[index.get(other.table)].change === 'removed';
    endKeys[i][row+1].add(JSON.stringify([e.count,r.change || null,fade,e.table === other.table ? `${ri}:${which}` : null]));
  }
  const tables = input.tables.map((t,i) => {
    // a row is its main line (where the relation ends stand) and, when it has a description or a reason, 20px a line under it
    const head=measured.tables[i].head;
    const mains=(t.columns || []).map((_,j) => Math.max(30,(endKeys[i][j+1].size-1)*16+14));
    const under=j => measured.tables[i].rows[j].desc.length + measured.tables[i].rows[j].why.length;
    const rows=mains.map((main,j) => main + (under(j) ? 20*under(j) - 2 : 0));
    const height=rows.length ? head+rows.reduce((a,b) => a+b,0) : Math.max(head,endKeys[i][0].size*30);
    return {x:0,y:0,width:tableWidth(i),height,rows,mains,head};
  });
  const estimateHeight = i => tables[i].height + 70;
  const estimateWidth = i => tables[i].width;
  const rowHeights = cols => Array.from({length:Math.max(0,...cols.map(c => c.length))},(_,row) => Math.max(0,...cols.map(c => c[row] === undefined ? 0 : tables[c[row]].height)) + 70);
  // Split a very tall first layer around the root; candidate 1 moves leaves only.
  let left = [];
  if (variant > 0 && layers.length > 1 && layers[0].length === 1 && layers[1].reduce((sum,i) => sum+estimateHeight(i),0) > 2.2*(estimateWidth(layers[0][0])+360)) {
    const count = Math.floor(layers[1].length/2);
    const leaves = variant === 2 ? layers[1] : layers[1].filter(i => new Set(neighbors[i]).size === 1);
    left = leaves.slice(0,count);
    if (left.length) layers[1] = layers[1].filter(i => !left.includes(i));
  }
  // Try contiguous partitions by column count. Estimates include table sizes and a channel allowance.
  const partitions = [];
  const weights = layers.map(layer => layer.reduce((sum,i) => sum + estimateHeight(i), 0));
  for (let k = 1; k <= layers.length; k++) {
    const parts = [], total = weights.reduce((a,b) => a+b,0); let start = 0, used = 0;
    for (let c = 0; c < k; c++) {
      let end = start + 1, sum = weights[start];
      const target = (total - used) / (k - c);
      while (end < layers.length - (k - c - 1) && Math.abs(sum + weights[end] - target) < Math.abs(sum - target)) sum += weights[end++];
      parts.push(layers.slice(start,end).flat()); start = end; used += sum;
    }
    const w = 160 + parts.reduce((sum,part) => sum + Math.max(...part.map(estimateWidth)),0) + Math.max(0,k-1)*180;
    const aligned=parts.map((part,c) => c % 2 ? [...part].reverse() : part);
    const h = 180 + rowHeights(aligned).reduce((a,b) => a+b,0);
    const ratio = Math.max(w/h,h/w);
    partitions.push({parts, ratio, area:w*h});
  }
  partitions.sort((a,b) => (a.ratio > 2.2) - (b.ratio > 2.2) || a.area-b.area || a.ratio-b.ratio);
  if (layers.length) {
    const chosen = (variant === 0 ? partitions.find(p => p.parts.length === layers.length) : variant === 2 ? partitions.find(p => p.parts.length === (layers.length > 4 ? 2 : 1)) : partitions[0]).parts;
    const parts = chosen.map(part => [...part]);
    if (left.length && parts[0].length > layers[0].length) {
      const rest = parts[0].splice(layers[0].length);
      parts.splice(1,0,rest);
    }
    for (const [c,part] of parts.entries()) columns.push(c % 2 ? [...part].reverse() : [...part]);
  } else columns.push([]);
  // Independent tables fill the lowest column; open another if this is too tall.
  for (const i of standalone) {
    const height = col => col.reduce((sum,j) => sum + estimateHeight(j),0);
    let c = columns.reduce((best,col,j) => height(col) < height(columns[best]) ? j : best,0);
    const w = 160 + columns.reduce((sum,col) => sum + (col.length ? Math.max(...col.map(estimateWidth)) : estimateWidth(i)),0) + Math.max(0,columns.length-1)*180;
    if (180 + height(columns[c]) + estimateHeight(i) > 2.2*w && columns[c].length) { c=columns.length; columns.push([]); }
    columns[c].push(i);
  }
  if (left.length) columns.unshift(left);
  for (const [c,col] of columns.entries()) for (const i of col) depth[i]=c;
  const snake = layers.length + (left.length ? 1 : 0) > columns.length;
  if (snake) for (const [c,col] of columns.entries()) {
    // Walk the induced graph from a low-degree end so adjacent layers remain adjacent vertically.
    const pending = new Set(col), ordered = [];
    while (pending.size) {
      const degree = i => neighbors[i].filter(j => pending.has(j)).length;
      const starts = [...pending].filter(i => c > 0 && neighbors[i].some(j => depth[j] === c-1));
      let at = (starts.length ? starts : [...pending]).reduce((a,b) => degree(b) < degree(a) ? b : a);
      while (at !== undefined) {
        pending.delete(at); ordered.push(at);
        at = neighbors[at].find(j => pending.has(j));
      }
    }
    columns[c] = c % 2 ? ordered.reverse() : ordered;
  }
  // Move a leaf to the other side when that separates different conceptual ends.
  for (let i = 0; i < n; i++) {
    if (input.tables[i].columns?.length) continue;
    const ends = input.relations.flatMap(r => r.from.table === r.to.table ? [] : index.get(r.from.table) === i ? [{own:r.from, other:index.get(r.to.table)}] : index.get(r.to.table) === i ? [{own:r.to, other:index.get(r.from.table)}] : []);
    if (new Set(ends.map(e => e.own.count)).size < 2) continue;
    const sides = new Set(ends.map(e => depth[e.other] < depth[i] ? -1 : 1));
    if (sides.size !== 1) continue;
    const side = [...sides][0];
    const candidate = ends.find(e => neighbors[e.other].every(j => j === i) && ends.some(f => f.other !== e.other && f.own.count !== e.own.count));
    if (!candidate) continue;
    let target = depth[i] - side;
    if (target < 0) { columns.unshift([]); for (let j = 0; j < n; j++) depth[j]++; target = 0; }
    if (target === columns.length) columns.push([]);
    const old = depth[candidate.other];
    columns[old] = columns[old].filter(j => j !== candidate.other);
    columns[target].push(candidate.other); depth[candidate.other] = target;
  }
  for (let c = columns.length - 1; c >= 0; c--) if (!columns[c].length) {
    columns.splice(c, 1);
    for (let i = 0; i < n; i++) if (depth[i] > c) depth[i]--;
  }
  const sharedSide = (a,b) => (Math.min(columns[depth[a]].indexOf(a), columns[depth[a]].indexOf(b)) + depth[a]) % 2 ? -1 : 1;
  // Self loops choose the side containing fewer non-self endpoints between their rows.
  const sides = new Map();
  for (const [ri, r] of input.relations.entries()) {
    if (r.from.table !== r.to.table) continue;
    const i = index.get(r.from.table), cols = input.tables[i].columns || [];
    const row = e => cols.findIndex(c => c.name === e.column);
    const lo = Math.min(row(r.from), row(r.to)), hi = Math.max(row(r.from), row(r.to));
    const counts = [0, 0];
    for (const other of input.relations) {
      if (other.from.table === other.to.table) continue;
      for (const [own, remote] of [[other.from, other.to], [other.to, other.from]]) {
        if (index.get(own.table) !== i || row(own) <= lo || row(own) >= hi) continue;
        const j = index.get(remote.table);
        const side = depth[i] === depth[j] && snake ? (sharedSide(i,j) > 0 ? 1 : 0) : depth[i] <= depth[j] ? 1 : 0;
        counts[side]++;
      }
    }
    sides.set(`relations[${ri}]`, counts[0] < counts[1] ? -1 : 1);
  }
  const relationStyle = r => ({change:r.change, fade:r.change === 'removed' || input.tables[index.get(r.from.table)].change === 'removed' || input.tables[index.get(r.to.table)].change === 'removed'});
  // Pin is the single identity for slot counts, endpoints and shared entries.
  function endSlots() {
    const pins = new Map(), ends = input.relations.map(() => ({}));
    for (const [ri, r] of input.relations.entries()) for (const [which, e, other] of [['from', r.from, r.to], ['to', r.to, r.from]]) {
      spend('endSlots');
      const table = index.get(e.table), remote = index.get(other.table);
      const row = input.tables[table].columns?.findIndex(c => c.name === e.column) ?? -1;
      const side = table === remote ? sides.get(`relations[${ri}]`) : depth[table] === depth[remote] && snake ? sharedSide(table,remote) : depth[table] <= depth[remote] ? 1 : -1;
      const style = relationStyle(r), key = JSON.stringify([table, side, row, e.count, style.change || null, style.fade, table === remote ? `${ri}:${which}` : null]);
      if (!pins.has(key)) pins.set(key, {key, table, side, row, column:e.column, count:e.count, ...style, entries:[]});
      const pin = pins.get(key);
      pin.entries.push({ri, which}); ends[ri][which] = pin;
    }
    const slots = input.tables.map(t => (t.columns || []).map(() => [[], []]));
    const concepts = input.tables.map(() => [[], []]);
    for (const pin of pins.values()) (pin.row >= 0 ? slots[pin.table][pin.row] : concepts[pin.table])[pin.side > 0 ? 1 : 0].push(pin);
    return {pins,ends,slots,concepts};
  }
  const {pins,ends,slots,concepts}=endSlots();
  for (let c = 1; c < columns.length && !snake; c++) {
    const rank = i => {
      const refs = input.relations.flatMap(r => {
        const own = index.get(r.from.table) === i ? r.from : index.get(r.to.table) === i ? r.to : null;
        const other = own === r.from ? r.to : r.from;
        if (!own || depth[index.get(other.table)] !== c - 1) return [];
        const ti = index.get(other.table), row = input.tables[ti].columns?.findIndex(v => v.name === other.column) ?? 0;
        return [columns[c - 1].indexOf(ti) * 10000 + row * 30];
      });
      return refs.length ? Math.min(...refs) : Infinity;
    };
    columns[c].sort((a, b) => rank(a) - rank(b) || a - b);
  }
  const heights = rowHeights(columns);
  const firstConceptHeight = Math.max(0,...columns.map(col => tables[col[0]].rows.length ? 0 : tables[col[0]].height));
  for (const [column, col] of columns.entries()) {
    const first=tables[col[0]];
    let y = 30 + (!snake && !first.rows.length ? (firstConceptHeight-first.height)/2 : 0) + (snake ? 0 : variant === 0 ? 0 : column * (variant === 1 ? 19 : 31));
    for (const [row,i] of col.entries()) {
      const t = tables[i];
      t.y = y; y += snake ? heights[row] : t.height + 70;
    }
  }
  const relations = input.relations.map((r, i) => ({id: `relations[${i}]`, self: r.from.table === r.to.table, ...relationStyle(r), from:ends[i].from, to:ends[i].to}));
  for (const pin of pins.values()) {
    const t = tables[pin.table];
    pin.x = pin.side > 0 ? t.x + t.width : t.x;
    pin.y = pin.row < 0 ? t.y + t.height / 2 : t.y + t.head + t.rows.slice(0,pin.row).reduce((a,b) => a+b,0) + t.mains[pin.row]/2;
  }
  for (const pair of [...slots.flat(), ...concepts]) for (const list of pair) {
    if (list.every(pin => pin.entries.length === 1 && relations[pin.entries[0].ri].self)) {
      list.sort((a,b) => {
        const opposite = pin => { const e = pin.entries[0]; return relations[e.ri][e.which === 'from' ? 'to' : 'from'].y; };
        return opposite(b) - opposite(a);
      });
    }
    if (list.length > 1) list.forEach((pin, i) => { pin.y += (i - (list.length - 1) / 2) * (pin.row < 0 ? 30 : 16); });
  }
  const {routes, trunks, tags} = gutters({columns, depth, tables, pins, relations, input, measured, spend});
  const symbols = [...pins.values()].map(pin => ({...pin, entries:pin.entries.map(({ri,which}) => ({id:relations[ri].id,which}))}));
  const labels = [], badges = [];
  for (const [i, route] of routes.entries()) {
    const m = measured.labels[i], change = input.relations[i].change;
    if (!m && !change) continue;
    const found=tags.get(route.id);
    if (!found) throw new Error(`관계 이름 배정이 빠졌습니다: ${route.id}`);
    const labelWidth=m ? Math.ceil(m.width)+16 : 0, badgeWidth=change ? measured.badges[change] : 0, labelHeight=m ? m.rows*18+4+(m.pill ? 6 : 0) : 0;
    if (m) labels.push({x:found.x,y:found.y+(found.height-labelHeight)/2,width:labelWidth,height:labelHeight,id:route.id,lines:m.lines,tw:m.tw,pill:m.pill,whys:m.whys});
    if (change) badges.push({x:found.x+labelWidth+(m ? 8 : 0),y:found.y+(found.height-24)/2,width:badgeWidth,height:24,id:route.id,change});
  }
  const hasNull = input.tables.some(t => t.columns?.some(c => c.nullable));
  const counts = [...new Set(relations.flatMap(r => [r.from.count,r.to.count]))];
  const changes = ['new','changed','removed'].filter(change => input.tables.some(t => t.change === change || t.columns?.some(c => c.change === change)) || input.relations.some(r => r.change === change));
  const top = Math.min(...tables.map((t,i) => t.y - (input.tables[i].change || input.tables[i].undecided ? 12 : 0)), ...routes.flatMap(r => r.points.map(p => p[1])), ...trunks.flatMap(t => t.points.map(p => p[1])), ...symbols.map(s => s.y - 8), ...labels.map(l => l.y), ...badges.map(b => b.y));
  const shiftY = Math.max(0, 30 - top);
  if (shiftY) {
    for (const t of tables) t.y += shiftY;
    for (const route of [...routes, ...trunks]) for (const point of route.points) point[1] += shiftY;
    for (const trunk of trunks) for (const point of trunk.joins) point[1] += shiftY;
    for (const item of [...symbols, ...labels, ...badges]) item.y += shiftY;
  }
  const bottom = Math.max(...tables.map(t => t.y + t.height), ...routes.flatMap(r => r.points.map(p => p[1])), ...trunks.flatMap(t => t.points.map(p => p[1])), ...labels.map(l => l.y+l.height), ...badges.map(b => b.y+b.height));
  const right = Math.max(...tables.map(t => t.x+t.width), ...routes.flatMap(r => r.points.map(p => p[0])), ...trunks.flatMap(t => t.points.map(p => p[0])));
  const undecided = input.tables.some(t => t.undecided !== undefined || t.columns?.some(c => c.undecided !== undefined)) || input.relations.some(r => r.undecided !== undefined);
  return {tables, routes, trunks, symbols, labels, badges, changes, counts, hasNull, undecided, width: Math.ceil(Math.max(right + 80, 450)), height: bottom + 30, bottom};
}
