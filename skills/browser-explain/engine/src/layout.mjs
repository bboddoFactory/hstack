// Component layout: the boundary holds three columns (interface | coordinator | executors).
// Every outside target attaches to exactly one inside component and sits on that component's free side:
//   interface   -> to its left   (callers), stacked on the interface's centre line
//   executor    -> to its right  (services it calls), stacked on that executor's own row group
//   coordinator -> below the boundary (stores it reads), in one row
// A target's line is straight when it faces its component. Otherwise it bends through a "lane" (a vertical
// channel next to the boundary) chosen so that lines never cross.
const LANE = 18;       // distance between neighbouring lanes
const STEP = 24;       // widest spread of line ends along one card edge

// `count` points spread around 0 along a card edge of length `size`
const spread = (count, size) => {
  const step = count > 1 ? Math.min(STEP, Math.max(6, (size - 40) / (count - 1))) : 0;
  return Array.from({length: count}, (_, k) => (k - (count - 1) / 2) * step);
};

// Lane number per line (0 = nearest the card the lines leave from; null = straight, no lane). Lines that bend
// upward nest with the highest target innermost, lines that bend downward with the lowest, so none cross.
const laneOf = items => {
  const lane = items.map(() => null);
  const ids = items.map((_, k) => k);
  const rank = (list, key) => list.sort((a, b) => key(a) - key(b)).forEach((id, r) => { lane[id] = r; });
  rank(ids.filter(k => items[k].ey < items[k].s - .5), k => items[k].ey);
  rank(ids.filter(k => items[k].ey > items[k].s + .5), k => -items[k].ey);
  return {lane, count: Math.max(0, ...lane.map(v => v === null ? 0 : v + 1))};
};

export function layout(input, sizes) {
  const ui = input.nodes.find((n) => n.role === 'interface');
  const coord = input.nodes.find((n) => n.role === 'coordinator');
  const executors = input.nodes.filter((n) => n.role === 'executor');
  const byId = new Map(input.nodes.map((n) => [n.id, n]));
  const size = n => sizes.nodes[n.id];
  const labelOf = i => sizes.labels[i];
  // per edge: the outside target and the inside component it attaches to (validate allows exactly one), or null
  const outside = input.edges.map((e, index) => {
    const a = byId.get(e.from), b = byId.get(e.to);
    return a.inside === null ? {index, ext: a, inner: b, toExt: false} :
           b.inside === null ? {index, ext: b, inner: a, toExt: true} : null;
  });
  const attached = inner => outside.filter(o => o && o.inner === inner);
  const innerEdges = input.edges.map((e, i) => outside[i] ? null : i).filter(i => i !== null);
  const category = (edge) =>
      [byId.get(edge.from).role, byId.get(edge.to).role].includes('interface') ? 'interface' : 'coordinator';
  const widest = (type) => Math.max(
      0, ...innerEdges.map((i) => category(input.edges[i]) === type ? labelOf(i).width : 0));
  const widestOf = list => Math.max(0, ...list.map(o => labelOf(o.index).width));
  const gapOf = list => Math.max(40, ...list.map(o => labelOf(o.index).height + 30));
  const stack = list => list.reduce((h, o) => h + size(o.ext).height, 0) + Math.max(0, list.length - 1) * gapOf(list);
  // vertical centres of a stack of outside targets, the stack centred on `middle`
  const centres = (list, middle) => {
    let y = middle - stack(list) / 2;
    return list.map(o => { const h = size(o.ext).height, c = y + h / 2; y += h + gapOf(list); return c; });
  };

  // ---- rows. Up to four executors stand one per row. With more, an executor that has no outside target may share a row
  // with a neighbour that has one: it takes the inner column (next to the coordinator) and the neighbour the outer column
  // (next to its outside targets), so a long list does not become one tall column. Order down the page stays the list order.
  const right = new Map(executors.map(n => [n.id, attached(n)]));
  const pairing = executors.length > 4;
  const rows = [];
  executors.forEach(n => {
    const row = rows.at(-1), plain = right.get(n.id).length === 0;
    if (pairing && row && plain && row.outer && !row.inner) row.inner = n;
    else if (pairing && row && !plain && row.inner && !row.outer) row.outer = n;
    else rows.push(pairing && plain ? {inner: n} : {outer: n});
  });
  rows.forEach(r => { if (!r.outer) { r.outer = r.inner; r.inner = null; } });   // a lone executor stands in the outer column
  const cellsOf = r => [r.outer, r.inner].filter(Boolean);
  const hasInner = rows.some(r => r.inner);
  const related = n => input.edges.map((e, i) => [e, i]).filter(([e]) => e.from === n.id || e.to === n.id).map(([, i]) => i);
  // A row is as tall as its executor's outside targets stacked, so each target stands level with its executor. Only when
  // rows are paired may a tall group reach into the rows beside it (see the groups below).
  const rowHeights = rows.map(r => Math.max(...cellsOf(r).map(n =>
    Math.max(size(n).height, hasInner ? 0 : stack(right.get(n.id)), Math.max(0, ...related(n).map(i => labelOf(i).height)) * 2 + 40))) + 45);
  const total = rowHeights.reduce((a, b) => a + b, 0);
  const left = attached(ui), bottom = attached(coord);
  const middleHeight = Math.max(size(ui).height, size(coord).height, stack(left));
  const extra = Math.max(0, (middleHeight - total) / 2);
  const top = 100 + Math.max(0, (sizes.boundaryHeight || 0) - 30) + extra;
  const center = top + total / 2;
  const rowCenter = new Map(), rowTops = [];
  let y = top;
  rows.forEach((r, k) => { rowTops.push(y); cellsOf(r).forEach(n => rowCenter.set(n.id, y + rowHeights[k] / 2)); y += rowHeights[k]; });

  // Outside targets on the right, top to bottom in row order. Each group is centred on its executor; a group that
  // would touch the one above is pushed down (order kept), so a tall group may reach into the rows beside it.
  const groups = rows.map(r => r.outer).filter(n => right.get(n.id).length);
  const rightLines = new Map();   // edge index -> {s: line end on the executor, ey: line end on the target, lane}
  let floor = 45, rightBottom = 0;
  groups.forEach(n => {
    const list = right.get(n.id), cy = rowCenter.get(n.id), ends = centres(list, cy), starts = spread(list.length, size(n).height);
    list.forEach((o, k) => {
      const h = size(o.ext).height, ey = Math.max(ends[k] - h / 2, floor) + h / 2;
      floor = ey + h / 2 + (k + 1 < list.length ? gapOf(list) : 45);
      rightBottom = ey + h / 2;
      rightLines.set(o.index, {s: cy + starts[k], ey, lane: null});
    });
  });
  // one lane numbering for all right-hand lines, so lines of different executors never cross either
  const rightOrder = groups.flatMap(n => right.get(n.id).map(o => o.index));
  const rightLanes = laneOf(rightOrder.map(i => rightLines.get(i)));
  rightOrder.forEach((i, k) => { rightLines.get(i).lane = rightLanes.lane[k]; });
  const rightLaneCount = rightLanes.count;
  const leftLines = new Map(), leftEnds = centres(left, center), leftStarts = spread(left.length, size(ui).height);
  const leftLanes = laneOf(left.map((_, k) => ({s: center + leftStarts[k], ey: leftEnds[k]})));
  left.forEach((o, k) => leftLines.set(o.index, {s: center + leftStarts[k], ey: leftEnds[k], lane: leftLanes.lane[k]}));

  // ---- horizontal
  const leftWidth = Math.max(0, ...left.map(o => size(o.ext).width));
  const boundaryX = left.length ? 35 + leftWidth + Math.max(60, widestOf(left) + 70 + leftLanes.count * LANE) : 35;
  const xui = boundaryX + 35;
  const xc = xui + size(ui).width + Math.max(70, widest('interface') + 40);
  const laneWidth = 25 + executors.length * 20;
  const xInner =
      xc + size(coord).width + Math.max(90, laneWidth + widest('coordinator') + 30);
  const executorWidth = Math.max(...executors.map((n) => size(n).width));
  // A line to an outer cell that has an inner cell beside it runs level in the gap between rows, then drops beside its card.
  const dropLabel = Math.max(0, ...rows.filter(r => r.inner).flatMap(r =>
    related(r.outer).filter(i => !outside[i]).map(i => labelOf(i).width)));
  const xOuter = hasInner ? xInner + executorWidth + dropLabel + 65 : xInner;
  // executor id -> {x, turn: y where its line from the coordinator runs level, drop: x where it drops to the card, or null}
  const cell = new Map();
  rows.forEach((r, k) => {
    if (!r.inner) { cell.set(r.outer.id, {x: xOuter, turn: rowCenter.get(r.outer.id), drop: null}); return; }
    cell.set(r.inner.id, {x: xInner, turn: rowCenter.get(r.inner.id), drop: null});
    // above the row when the outer executor comes before the inner one in the list, else below it: turns stay in list order
    const above = executors.indexOf(r.outer) < executors.indexOf(r.inner);
    cell.set(r.outer.id, {x: xOuter, turn: above ? rowTops[k] + 7 : rowTops[k] + rowHeights[k] - 7, drop: xOuter - dropLabel - 40});
  });
  const boundaryRight = xOuter + executorWidth + 20;
  const rightList = groups.flatMap(n => right.get(n.id));
  const xx = boundaryRight + rightLaneCount * LANE + Math.max(50, widestOf(rightList) + 40);
  const leftEdge = 35 + leftWidth;   // the left column's cards end here
  const nodes = Object.create(null);
  const set = (n, x, cy) => {
    const s = size(n);
    nodes[n.id] = {x, y: cy - s.height / 2, width: s.width, height: s.height};
  };
  set(ui, xui, center);
  set(coord, xc, center);
  executors.forEach(n => set(n, cell.get(n.id).x, rowCenter.get(n.id)));
  left.forEach((o, k) => set(o.ext, leftEdge - size(o.ext).width, leftEnds[k]));
  rightList.forEach(o => set(o.ext, xx, rightLines.get(o.index).ey));
  const boundary = {
    x: boundaryX,
    y: 45,
    width: boundaryRight - boundaryX,
    height: top - 45 + total + 55 + extra
  };

  // ---- below the boundary: the coordinator's targets in one row; each line drops, runs level, drops again
  const bb = boundary.y + boundary.height;
  const bottomLines = new Map();
  let bottomRight = 0, bottomEnd = bb;
  if (bottom.length) {
    const gap = Math.max(60, widestOf(bottom) + 30), widths = bottom.map(o => size(o.ext).width);
    const rowWidth = widths.reduce((a, b) => a + b, 0) + (bottom.length - 1) * gap;
    const centreX = xc + size(coord).width / 2;
    const rowLeft = Math.max(35, centreX - rowWidth / 2);
    const offsets = spread(bottom.length, size(coord).width);
    let x = rowLeft;
    const lines = bottom.map((o, k) => {
      const tx = x + widths[k] / 2, from = centreX + offsets[k];
      x += widths[k] + gap;
      return {tx, from: Math.abs(tx - from) < .5 ? tx : from};
    });
    // lines moving right turn higher the further right they go; lines moving left, the further left
    const goingRight = lines.map((l, k) => k).filter(k => lines[k].tx > lines[k].from);
    const goingLeft = lines.map((l, k) => k).filter(k => lines[k].tx < lines[k].from);
    const level = k => goingRight.includes(k) ? goingRight.length - 1 - goingRight.indexOf(k) : goingLeft.indexOf(k);
    const levels = Math.max(1, goingRight.length, goingLeft.length);
    const extTop = bb + 25 + levels * 14 + Math.max(...bottom.map(o => labelOf(o.index).height)) + 30;
    bottom.forEach((o, k) => {
      bottomLines.set(o.index, {...lines[k], level: level(k)});
      set(o.ext, lines[k].tx - widths[k] / 2, extTop + size(o.ext).height / 2);
    });
    bottomRight = rowLeft + rowWidth;
    bottomEnd = extTop + Math.max(...bottom.map(o => size(o.ext).height));
  }

  const edges = input.edges.map((edge, index) => {
    const from = byId.get(edge.from), to = byId.get(edge.to);
    const o = outside[index], lh = labelOf(index).height;
    let pts, label;
    if (o && o.inner === ui) {
      const {s, ey, lane} = leftLines.get(index), lx = boundaryX - 15 - (lane ?? 0) * LANE;
      const p = lane === null ? [{x: leftEdge, y: ey}, {x: xui, y: s}] :
          [{x: leftEdge, y: ey}, {x: lx, y: ey}, {x: lx, y: s}, {x: xui, y: s}];
      pts = o.toExt ? p.reverse() : p;
      label = {x: leftEdge + 20, y: ey - lh - 9, ...labelOf(index)};
    } else if (o && o.inner === coord) {
      const {tx, from: fx, level} = bottomLines.get(index);
      const cb = nodes[coord.id].y + nodes[coord.id].height, ey = nodes[o.ext.id].y, ly = bb + 25 + level * 14;
      const p = tx === fx ? [{x: fx, y: cb}, {x: tx, y: ey}] :
          [{x: fx, y: cb}, {x: fx, y: ly}, {x: tx, y: ly}, {x: tx, y: ey}];
      pts = o.toExt ? p : p.reverse();
      label = {x: tx + 10, y: ey - lh - 10, ...labelOf(index)};
    } else if (o) {
      const {s, ey, lane} = rightLines.get(index), x0 = nodes[o.inner.id].x + nodes[o.inner.id].width;
      const lx = boundaryRight + 15 + (lane ?? 0) * LANE;
      const p = lane === null ? [{x: x0, y: s}, {x: xx, y: ey}] :
          [{x: x0, y: s}, {x: lx, y: s}, {x: lx, y: ey}, {x: xx, y: ey}];
      pts = o.toExt ? p : p.reverse();
      label = {x: boundaryRight + 20 + rightLaneCount * LANE, y: ey - lh - 9, ...labelOf(index)};
    } else if (category(edge) === 'interface') {
      const group = innerEdges.filter((i) => category(input.edges[i]) === 'interface');
      const k = group.indexOf(index);
      const spacing = Math.max(60, ...group.map((i) => labelOf(i).height + 20));
      const yy = center + (k - (group.length - 1) / 2) * spacing;
      const leftPoint = {x: xui + size(ui).width, y: yy};
      const rightPoint = {x: xc, y: yy};
      pts = from.role === 'interface' ? [leftPoint, rightPoint] : [rightPoint, leftPoint];
      label = {x: leftPoint.x + 20, y: yy - lh - 8, ...labelOf(index)};
    } else {
      const n = from.role === 'executor' ? from : to;
      const i = executors.indexOf(n), {x: xe, turn, drop} = cell.get(n.id);
      const yy = center + (i - (executors.length - 1) / 2) * 45;
      const ry = rowCenter.get(n.id);
      const order = executors.map((_, j) => j).sort((a, b) =>
        Math.abs(b - (executors.length - 1) / 2) - Math.abs(a - (executors.length - 1) / 2) || a - b);
      const lane = xc + size(coord).width + 15 + order.indexOf(i) * 20;
      const p = [{x: xc + size(coord).width, y: yy}, {x: lane, y: yy}, {x: lane, y: turn}];
      if (drop !== null) p.push({x: drop, y: turn}, {x: drop, y: ry});
      p.push({x: xe, y: ry});
      pts = from.role === 'coordinator' ? p : p.reverse();
      label = {x: xe - labelOf(index).width - 15, y: ry - lh - 9, ...labelOf(index)};
    }
    return {index, pts, label};
  });
  return {
    nodes,
    boundary,
    edges,
    width: Math.max(
        xx + Math.max(0, ...rightList.map(o => size(o.ext).width)) + 60,
        boundary.x + boundary.width + 35, bottomRight + 35),
    height: Math.max(boundary.y + boundary.height, bottomEnd, rightBottom) + 100
  };
}
