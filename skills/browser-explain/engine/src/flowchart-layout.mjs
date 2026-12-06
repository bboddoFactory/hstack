import {loopEdges} from './flowchart-order.mjs';
import {readsTools} from './flowchart-reads.mjs';
import {C as ROLE, colors} from './colors.mjs';

// Flowchart layout, layer 1 (forward flow): pure functions, no browser.
//   planFlowchart(input)                 pixel-free grid facts: rows, columns (lanes), the route of every edge, the
//                                        tracks every channel needs. Columns are lane cells: one per lane, more when parallel
//                                        branches share a lane.
//   layoutFlowchart(input, plan, measured) coordinates for everything the serializer draws.
// The picture reads top to bottom in steps order and left to right in lanes order. A step has its own row, except the
// branches of a parallel split or of a decision: they share the row, side by side (in cells of the lane when two share a lane).

// What differs between step kinds lives in this table only.
export const KINDS = {
  start:    {shape: 'circle',  half: 17, words: 'side', gap: 15, size: () => ({w: 34, h: 34})},
  end:      {shape: 'circle',  half: 17, words: 'side', gap: 15, size: () => ({w: 34, h: 34})},
  decision: {shape: 'diamond', half: 25, words: 'side', gap: 14, size: () => ({w: 50, h: 50})},
  parallel: {shape: 'diamond', half: 25, words: 'none', size: () => ({w: 50, h: 50})},
  task:     {shape: 'box',     half: 95, words: 'inside', size: m => ({w: 190, h: Math.max(52, (m.number ? 18 : 0) + 22 * m.lines.length + 22)})},
};
export const LEGEND_TEXT = {loop: '앞 단계로 되돌아가는 선', start: '흐름이 시작되는 곳', end: '흐름이 끝나는 곳', decision: '판단: 답에 따라 길이 갈라짐', number: '단계에 붙은 번호', parallel: '동시에 모든 길로 갈라지고, 모두 끝나야 다음으로',
  note: '설명 덧붙임', undecided: '아직 정하지 않음', 'change-new': '이번에 새로 생김', 'change-changed': '이번에 바뀜', 'change-removed': '이번에 없어짐'};

const C = {noteLink: 28, loopStep: 16, loopFirst: 12, slotFirst: 14, margin: 24, laneTop: 24, head: 48, firstGap: 30, bottomPad: 30, endPad: 24,
  leftPad: 24, boxW: 190, minLane: 240, trackFirst: 22, trackStep: 22, gapMin: 50,
  bypassFirst: 14, bypassStep: 16, bypassTail: 12, textPad: 10, sideLine: 20,
  labelPad: 5, labelLine: 17, mergeGap: 16, badgeH: 22};
const HALF = C.boxW / 2;
// A picture whose lanes have no names (lanes left out of the input) has no lane head row.
const headOf = input => input.lanes.some(l => l.name) ? C.head : 0;

export const GREEN = ROLE.new;   // new (every kind of drawing)
const LINE = ROLE.line;
export const TRACK_COLORS = [ROLE.loopOrange, ROLE.loopPurple, ROLE.ink];   // loops: orange, purple, ink, by track from the inside

// ---------------------------------------------------------------- plan (no pixels)
// `lengths` (edge number -> height in px of a loop as drawn) is the second try at the order of the gutter tracks, see layoutFlowchart.
export function planFlowchart(input, lengths) {
  // Two edges that cross inside one channel cannot both keep their stems in the columns (each would have to lie above
  // the other): the later one goes by the bypass lane, and the plan is made again.
  const forced = new Set();
  for (;;) {
    try { return planOnce(input, forced, lengths); }
    catch (error) { if (error.demote === undefined) throw error; forced.add(error.demote); }
  }
}

const SPLITS = ['parallel', 'decision'];   // steps whose ways out stand side by side on one row

function planOnce(input, forced, lengths) {
  const laneIndex = new Map(input.lanes.map((lane, i) => [lane.id, i]));
  const loops = loopEdges(input);
  const ids = which => new Set([...loops].map(i => input.edges[i][which]));
  const loopTargets = ids('to'), loopSources = ids('from');
  const lanes = input.steps.map(s => laneIndex.get(s.lane)), where = new Map(input.steps.map((s, i) => [s.id, i]));
  const sourcesOf = i => input.edges.filter((e, k) => !loops.has(k) && e.to === input.steps[i].id).map(e => where.get(e.from));

  // Rows: a step has its own row (the one under the previous step), except a branch of a split (every incoming line comes
  // from a parallel step or a decision; only one way out of a decision is taken, so stacking them would read as an order):
  // it goes beside the previous step, on the later of that row and the one under its sources, when the two fit side by side.
  // They fit when neither one's left exit (a decision) reaches across the other's lane, and two in one lane need no such
  // exit at all (they take cells). A step a loop comes into or leaves never shares a row (the loop runs to the far left).
  const reach = i => {
    const s = input.steps[i];
    if (loopTargets.has(s.id) || loopSources.has(s.id)) return -1;   // loops run to the gutter at the far left
    return s.kind === 'decision' ? Math.min(lanes[i], ...input.edges.filter((e, k) => !loops.has(k) && e.from === s.id).map(e => lanes[where.get(e.to)])) : lanes[i];
  };
  const looped = i => reach(i) < 0;   // a step a loop comes into or leaves keeps a row of its own
  const fits = (i, j) => looped(i) || looped(j) ? false : lanes[i] === lanes[j] ? reach(i) === lanes[i] && reach(j) === lanes[j]
    : !(reach(i) <= lanes[j] && lanes[j] < lanes[i]) && !(reach(j) <= lanes[i] && lanes[i] < lanes[j]);
  const rowOf = [];
  input.steps.forEach((s, i) => {
    let row = i ? rowOf[i - 1] + 1 : 0;
    const from = sourcesOf(i);
    if (i && from.length && from.every(j => SPLITS.includes(input.steps[j].kind))) {
      const beside = Math.max(rowOf[i - 1], 1 + Math.max(...from.map(j => rowOf[j])));
      if (beside === rowOf[i - 1] && rowOf.slice(0, i).every((r, j) => r !== beside || fits(i, j))) row = beside;
    }
    rowOf[i] = row;
  });
  const rows = Array.from({length: (rowOf.at(-1) ?? -1) + 1}, () => []);
  rowOf.forEach((r, i) => rows[r].push(i));
  // Columns: the cells of every lane left to right; a lane has as many cells as the most branches it holds on one row.
  const cell = input.steps.map((s, i) => rows[rowOf[i]].filter(j => j < i && lanes[j] === lanes[i]).length);
  const cellsOf = input.lanes.map((l, k) => Math.max(1, ...input.steps.map((s, i) => lanes[i] === k ? cell[i] + 1 : 0)));
  const firstCol = cellsOf.map((n, k) => cellsOf.slice(0, k).reduce((a, b) => a + b, 0));
  const lastCol = firstCol.map((c, k) => c + cellsOf[k] - 1);
  const nCols = lastCol.at(-1) + 1, laneOfCol = Array.from({length: nCols}, (_, c) => lastCol.findIndex(l => l >= c));
  const steps = input.steps.map((s, i) => ({id: s.id, kind: s.kind, row: rowOf[i], lane: lanes[i], cell: cell[i], col: firstCol[lanes[i]] + cell[i]}));
  const at = new Map(steps.map(s => [s.id, s]));
  const clear = (col, r0, r1) => !steps.some(s => s.col === col && s.row > r0 && s.row < r1);

  // Vertical stretches ("legs") of an edge inside a column, on an axis of slots: row r is [2r, 2r+1), the channel under it
  // [2r+1, 2r+2). A leg that turns inside a channel fills only the upper half (arriving) or the lower half (leaving).
  const legsOf = (e, route) => {
    const under = 2 * e.ra + 1, over = 2 * e.rb, channel = 2 * (e.rb - 1) + 1;   // under a, over b, channel over b
    return {
      straight: [{col: e.ca, lo: under, hi: over}],
      late: [{col: e.ca, lo: under, hi: channel + .5}, {col: e.cb, lo: channel + .5, hi: over}],
      early: [{col: e.ca, lo: under, hi: under + .5}, {col: e.cb, lo: under + .5, hi: over}],
      left: [{col: e.cb, lo: 2 * e.ra + .5, hi: over}],
      bypass: [{col: e.ca, lo: under, hi: under + .5}, {col: e.cb, lo: channel + .5, hi: over}],
    }[route];
  };
  // Route of a forward edge: the first of these that fits (design-정리 5, 요청서 「배치」): out of the left corner of a
  // decision into a lane on the left; straight down; turn in the channel over the target; turn in the channel under the
  // source; else the bypass lane on the right of the source lane. A route fits when the steps in its columns are out of
  // the way and no other edge already runs on the same stretch of the column (a shared start or end is no clash).
  const used = Array.from({length: nCols}, () => []);
  const edges = input.edges.map((e, i) => {
    const a = at.get(e.from), b = at.get(e.to);
    const edge = {i, from: a.id, to: b.id, ra: a.row, rb: b.row, ca: a.col, cb: b.col, la: a.lane, bcol: lastCol[a.lane]};
    // A loop leaves its step on the left and climbs the gutter; into a small shape (decision, parallel) it enters at the left
    // vertex, unless that shape also sends a loop out of the same vertex (the two would lie on one line): then it comes in from the top.
    if (loops.has(i)) return {...edge, route: 'loop', legs: [], entry: loopSources.has(b.id) && b.kind !== 'task' ? 'top' : 'left'};
    const order = [
      a.kind === 'decision' && b.lane < a.lane && !loopTargets.has(a.id) && !loopSources.has(a.id) && clear(b.col, a.row, b.row)
        && !steps.some(t => t.row === a.row && t.col >= b.col && t.col < a.col) && 'left',
      clear(a.col, a.row, b.row) && (a.col === b.col ? 'straight' : 'late'),
      a.col !== b.col && clear(b.col, a.row, b.row) && 'early',
    ].filter(Boolean);
    const free = legs => legs.every(l => !used[l.col].some(o => o.lo < l.hi && l.lo < o.hi && o.edge.from !== edge.from && o.edge.to !== edge.to));
    edge.route = forced.has(i) ? 'bypass' : order.find(r => free(legsOf(edge, r))) ?? 'bypass';
    edge.legs = legsOf(edge, edge.route);
    for (const l of edge.legs) used[l.col].push({...l, edge});
    return edge;
  });

  // loop tracks in the gutter, innermost 0: shortest first (by rows; by the height drawn when the layout knows it), each one
  // outside the outermost loop it overlaps
  const tall = e => lengths ? lengths.get(e.i) : e.ra - e.rb;
  const gutterLoops = edges.filter(e => e.route === 'loop').sort((x, y) => tall(x) - tall(y) || x.i - y.i);
  for (const e of gutterLoops) {
    const over = gutterLoops.filter(o => o.loopTrack !== undefined && o.rb <= e.ra && e.rb <= o.ra).map(o => o.loopTrack);
    e.loopTrack = over.length ? Math.max(...over) + 1 : 0;
  }
  const loopTracks = gutterLoops.length ? Math.max(...gutterLoops.map(e => e.loopTrack)) + 1 : 0;
  const gutterPos = e => -1 - 0.1 * e.loopTrack;
  // Loops into a small shape (a decision, a parallel) come in on a level piece of their own over the shape, outermost loop
  // highest, and meet in front of its vertex, so each one's label has a piece of its own to stand on. The innermost loop into
  // a left vertex needs none: it comes in at the height of the vertex itself.
  const into = new Map();
  for (const e of gutterLoops) if (at.get(e.to).kind !== 'task') into.set(e.to, [...(into.get(e.to) || []), e]);
  for (const list of into.values()) { const inner = Math.min(...list.map(e => e.loopTrack)); for (const e of list) e.arrive = e.entry === 'top' || e.loopTrack !== inner; }

  // bypass tracks: a vertical lane on the right of the lane's column, shared first-fit by row span
  const bypassTracks = input.lanes.map(() => 0);
  for (const e of edges.filter(e => e.route === 'bypass').sort((x, y) => (x.rb - x.ra) - (y.rb - y.ra) || x.i - y.i)) {
    const taken = edges.filter(o => o.route === 'bypass' && o.la === e.la && o.track !== undefined && o.ra <= e.rb - 1 && e.ra <= o.rb - 1).map(o => o.track);
    e.track = 0; while (taken.includes(e.track)) e.track++;
    bypassTracks[e.la] = Math.max(bypassTracks[e.la], e.track + 1);
  }
  const bypassPos = e => e.bcol + 0.25 + 0.01 * e.track;

  // Horizontal runs in the channel (gap) above a row. A run's end `a` is reached from above, its end `b` leaves downward.
  const runs = [];
  for (const e of edges) {
    if (e.arrive) runs.push({edge: e, gap: e.rb, a: gutterPos(e), b: e.entry === 'top' ? e.cb : e.cb - .25});
    if (e.route === 'late') runs.push({edge: e, gap: e.rb, a: e.ca, b: e.cb});
    if (e.route === 'early') runs.push({edge: e, gap: e.ra + 1, a: e.ca, b: e.cb});
    if (e.route === 'bypass') {
      runs.push({edge: e, part: 1, gap: e.ra + 1, a: e.ca, b: bypassPos(e)});
      runs.push({edge: e, part: 2, gap: e.rb, a: bypassPos(e), b: e.cb});
    }

  }
  const gaps = rows.map(() => ({tracks: 0}));   // gaps[c]: the channel above row c (above the first row: under the lane heads)
  // a shared stem is not a clash; loops into one shape do not share a level, each one has a piece of its own
  const sameEnd = (r, o) => r.edge.route !== 'loop' && o.edge.route !== 'loop' && (r.edge.from === o.edge.from || r.edge.to === o.edge.to);
  const span = r => [Math.min(r.a, r.b), Math.max(r.a, r.b)];
  // r lies above o when r is reached from above at the column where o leaves downward: else their stems would lie on
  // one line in that column.
  const above = (r, o) => r !== o && r.a === o.b && !sameEnd(r, o);
  gaps.forEach((gap, g) => {
    const done = [], waiting = runs.filter(r => r.gap === g).sort((x, y) => span(x)[0] - span(y)[0] || x.edge.i - y.edge.i);
    while (waiting.length) {
      const next = waiting.find(o => !waiting.some(r => above(r, o)));
      if (!next) {
        // the bypass lane takes the farthest-reaching edge; when every edge waiting here goes only one row down, one of those
        const movable = waiting.map(r => r.edge).filter(e => e.route !== 'loop' && !forced.has(e.i));
        const far = movable.filter(e => e.rb - e.ra >= 2), pool = (far.length ? far : movable).map(e => e.i);
        throw Object.assign(new Error(`통로 ${g}의 위아래 순서가 순환합니다`), {stage: 'plan', ...(pool.length ? {demote: Math.max(...pool)} : {})});
      }
      waiting.splice(waiting.indexOf(next), 1);
      const clashes = u => done.some(o => o.track === u && !sameEnd(next, o) && Math.max(span(next)[0], span(o)[0]) <= Math.min(span(next)[1], span(o)[1]));
      let t = 1 + Math.max(-1, ...done.filter(r => above(r, next)).map(r => r.track));
      while (clashes(t)) t++;
      next.track = t; done.push(next); gap.tracks = Math.max(gap.tracks, t + 1);
    }
  });

  // vertical lines that pass through the band of a row inside a column: texts of the row must not run into them
  const lines = rows.map(() => []);
  for (const e of edges) {
    for (const l of e.legs) for (let r = 0; r < rows.length; r++) if (l.lo < 2 * r + 1 && l.hi > 2 * r) lines[r].push({col: l.col});
    if (e.route === 'bypass') for (let r = e.ra + 1; r < e.rb; r++) lines[r].push({col: e.bcol, track: e.track});
  }
  rows.forEach((group, r) => { for (const i of group) lines[r].push({col: steps[i].col, shape: true}); });
  return {steps, rows, edges, runs, gaps, bypassTracks, lines, loopTracks, nCols, cellsOf, firstCol, lastCol, laneOfCol};
}

// Crossings of different edges as drawn: a horizontal piece of one and a vertical piece of another meeting at a point inside
// both (not at an end of either, 1px tolerance); one meeting point counts once. For the --log record.
function countCrossings(geoEdges) {
  const pieces = e => e.points.slice(1).map((p, k) => [e.points[k], p]).filter(([p, q]) => p[0] !== q[0] || p[1] !== q[1]);
  const horiz = ([p, q]) => Math.abs(p[1] - q[1]) < 0.5, vert = ([p, q]) => Math.abs(p[0] - q[0]) < 0.5;
  const seen = new Set();
  for (const A of geoEdges) for (const B of geoEdges) {
    if (A === B) continue;
    for (const h of pieces(A).filter(horiz)) for (const v of pieces(B).filter(vert)) {
      const x = v[0][0], y = h[0][1];
      if (x > Math.min(h[0][0], h[1][0]) + 1 && x < Math.max(h[0][0], h[1][0]) - 1 && y > Math.min(v[0][1], v[1][1]) + 1 && y < Math.max(v[0][1], v[1][1]) - 1) seen.add(`${Math.round(x)},${Math.round(y)}`);
    }
  }
  return seen.size;
}

// ---------------------------------------------------------------- layout (pixels)
export function layoutFlowchart(input, plan, m) {
  // Of two loops that overlap the longer runs outside. The plan counts rows, but rows differ in height (tracks, notes, the
  // room a label asks for), so once the picture is laid out the loops are ordered by the height they got and the plan is made
  // again; only the order of the loop tracks can change, and it settles within a pass or two.
  for (let pass = 0; ; pass++) {
    const geo = layoutWithRoom(input, plan, m);
    if (pass >= 2) return geo;
    const height = e => Math.max(...e.points.slice(1).map((p, k) => Math.abs(p[1] - e.points[k][1])));
    const next = planFlowchart(input, new Map(geo.edges.filter(e => e.kind === 'loop').map(e => [e.i, height(e)])));
    if (next.edges.every((e, k) => e.loopTrack === plan.edges[k].loopTrack)) return geo;
    plan = next;
  }
}

function layoutWithRoom(input, plan, m) {
  // A label or badge that finds no free spot makes room: the channels its line runs through grow (the tracks move down, so
  // the piece under the source gets longer; the piece over the target gets longer); the plan stays, only coordinates are redone.
  const extra = plan.gaps.map(() => ({top: 0, bottom: 0}));
  for (let attempt = 0; ; attempt++) {
    try { return layoutOnce(input, plan, m, extra); }
    catch (error) {
      if (error.labelEdge === undefined || attempt >= 3 * plan.edges.length + 6) throw error;
      const e = plan.edges[error.labelEdge], grow = error.labelHeight + 6;
      for (const [g, side] of e.route === 'loop' ? [[e.rb, 'top'], [e.rb, 'bottom']] : [[e.ra + 1, 'top'], [e.rb, 'bottom']]) extra[g][side] += grow;
    }
  }
}

function layoutOnce(input, plan, m, extra) {
  const {steps, rows, edges, runs, gaps, bypassTracks, lines, loopTracks, nCols, cellsOf, lastCol, laneOfCol} = plan;
  const sizes = steps.map((s, i) => KINDS[s.kind].size(m.steps[i]));
  // Loops: the gutter (left of the first lane) holds one track per loopTrack, inner track nearest the lanes. On the left
  // side of a box the loops out and in each take a slot, `pitch` apart (a label's height), the box grows to hold them.
  const loops = edges.filter(e => e.route === 'loop');
  const labelH = e => m.labels[e.i].rows * C.labelLine + 4 + (m.labels[e.i].pill ? 7 : 0);
  const gutter = loopTracks ? C.loopStep * loopTracks + C.loopFirst : 0;
  const x0 = C.margin + gutter, trackX = t => x0 - C.loopFirst - C.loopStep * t;
  const ins = steps.map(s => loops.filter(e => e.to === s.id && e.entry === 'left').sort((p, q) => q.loopTrack - p.loopTrack));
  const outs = steps.map(s => loops.filter(e => e.from === s.id));
  const pitch = steps.map((s, i) => 14 + Math.max(0, ...ins[i].map(labelH)));   // a label stands 3px over its line and, when the line above has its colour, 11px under that one
  const slotCount = steps.map((s, i) => s.kind === 'task' ? (outs[i].length ? 1 : 0) + ins[i].length : 0);
  slotCount.forEach((n, i) => { if (n) sizes[i].h = Math.max(sizes[i].h, 2 * C.slotFirst + (n - 1) * pitch[i]); });
  const noteH = i => m.notes[i].lines.length * C.sideLine + 20;
  const stepBand = steps.map((s, i) => Math.max(sizes[i].h, KINDS[s.kind].words === 'side' ? m.steps[i].lines.length * C.sideLine : 0, m.notes[i] ? noteH(i) : 0));
  const band = rows.map(group => Math.max(...group.map(i => stepBand[i])));
  // Tracks of a channel stand trackStep apart, except over the level piece a loop arrives on: its label (and 새로) stands on
  // the piece, so the track above it is far enough away for the label to read as this loop's even when that line has its colour.
  const trackOff = gaps.map((gap, g) => {
    let off = 0;
    return Array.from({length: gap.tracks}, (_, t) => {
      const need = Math.max(0, ...runs.filter(r => r.gap === g && r.track === t && r.edge.arrive).map(r => Math.max(labelH(r.edge), C.badgeH) + 14));
      return off += Math.max(t ? C.trackStep : C.trackFirst, need);
    });
  });
  const chanTop = [], rowTop = [], rowMid = [];
  let y = C.laneTop + headOf(input);
  rows.forEach((group, r) => {
    chanTop[r] = y;
    y += Math.max(r ? C.gapMin : C.firstGap, 28 + (trackOff[r].at(-1) ?? 0)) + extra[r].top + extra[r].bottom;
    rowTop[r] = y; rowMid[r] = y + band[r] / 2;
    y += band[r];
  });
  const laneBottom = y + C.bottomPad, height = laneBottom + C.endPad;
  const trackY = (g, t) => chanTop[g] + extra[g].top + trackOff[g][t];
  const bypassOff = t => HALF + C.bypassFirst + C.bypassStep * t;   // from the middle of the last cell of the lane

  // lane widths. A text beside a small shape may run over into the next lanes of its row; if a vertical line of that
  // row would be in its way, its own lane gets wider (only that lane).
  // the left pad of the first lane holds the arrival labels of loops into its steps (between the gutter and the step)
  const LP = input.lanes.map(() => C.leftPad);
  steps.forEach((s, i) => {
    const into = loops.filter(e => e.to === s.id);
    if (s.lane !== 0 || !into.length) return;
    const small = s.kind !== 'task', off = small ? HALF - KINDS[s.kind].half : 0;
    // Into a box the labels sit side by side above the entry line, the inner loop's nearest the step. Into a small shape each
    // label stands on a piece of its own, left of where the loops meet (a bit more room for the 새로 badge and a label spaced
    // off a line of its colour). Each one must clear the gutter track of its loop and the climbing line of any inner loop
    // that crosses its level.
    let sum = 0;
    for (const e of into.sort((p, q) => p.loopTrack - q.loopTrack)) {
      const own = m.labels[e.i].w + 14 + (input.edges[e.i].change ? m.badges[input.edges[e.i].change] + 3 : 0);   // the badge of a changed loop stands beside its label
      sum = small ? own : sum + own;
      const crossing = loops.filter(o => o !== e && o.loopTrack < e.loopTrack && (small ? o.rb < e.rb : o.rb <= e.rb) && e.rb <= o.ra).map(o => o.loopTrack);
      LP[0] = Math.max(LP[0], Math.ceil(sum + 28 - off - C.loopFirst - C.loopStep * Math.min(e.loopTrack, ...crossing)));   // 28: a label stands 11px off a climbing line of its colour, a small shape's loops meet 16px before its vertex
    }
  });
  // cells of one lane stand `cellStep` apart; a text that runs over into the next cell may push that cell (and the ones after
  // it) to the right: G[col] is that push
  const cellStep = C.boxW + 24, G = Array(nCols).fill(0);
  const zoneOf = k => bypassTracks[k] ? C.bypassFirst + C.bypassStep * (bypassTracks[k] - 1) + C.bypassTail : 0;
  const W = input.lanes.map((lane, k) => Math.max(C.minLane, m.lanes[k] + 32));
  const needOf = k => LP[k] + C.boxW + (cellsOf[k] - 1) * cellStep + G.slice(lastCol[k] - cellsOf[k] + 1, lastCol[k] + 1).reduce((a, b) => a + b, 0) + zoneOf(k) + C.margin;
  const X = [], CX = [];
  const place = () => {
    let x = x0;
    W.forEach((w, k) => {
      W[k] = Math.max(w, needOf(k)); X[k] = x;
      for (let c = 0, shift = 0; c < cellsOf[k]; c++) { const col = lastCol[k] - cellsOf[k] + 1 + c; shift += G[col]; CX[col] = x + LP[k] + HALF + c * cellStep + shift; }
      x += W[k];
    });
    return x;
  };
  const wallX = ln => CX[ln.col] + (ln.track !== undefined ? bypassOff(ln.track) : ln.shape ? -HALF : 0);
  const items = [];
  steps.forEach((s, i) => {
    const kind = KINDS[s.kind], ms = m.steps[i];
    if (kind.words !== 'side' || !(ms.lines.length || ms.number)) return;
    const numW = ms.number ? ms.number + 8 : 0;
    items.push({i, row: s.row, col: s.col, base: kind.half + kind.gap, numW, width: numW + Math.max(0, ...ms.lines.map(l => l.w))});
  });
  // a note stands to the right of its task like a text beside a small shape (its link is as long as `noteLink`)
  steps.forEach((s, i) => { if (m.notes[i]) items.push({i, row: s.row, col: s.col, base: HALF + C.noteLink, numW: 0, width: m.notes[i].w + 28, note: true}); });
  // where the text of an item starts, from the middle of its shape: clear of the bypass lines of its lane that pass its row
  // (unless another step of the row stands between: that one is its wall, and the bypass lines lie beyond it)
  const offOf = it => {
    const lane = laneOfCol[it.col];
    if (lines[it.row].some(l => l.shape && l.col > it.col && laneOfCol[l.col] === lane)) return it.base;
    return lines[it.row].reduce((off, ln) => ln.track !== undefined && laneOfCol[ln.col] === lane ? Math.max(off, CX[ln.col] - CX[it.col] + bypassOff(ln.track) + C.bypassTail) : off, it.base);
  };
  for (let again = true, guard = 0; again && guard < 200; guard++) {
    again = false;
    const right = place();
    for (const it of items) {
      const end = CX[it.col] + offOf(it) + it.width + C.textPad;
      let wall = Infinity, hit = null;
      const start = CX[it.col] + offOf(it);   // lines left of the start of the text are not in its way; a shape is when its right side reaches past it
      for (const ln of lines[it.row]) if (ln.col > it.col && !(ln.track !== undefined && laneOfCol[ln.col] === laneOfCol[it.col]) && wallX(ln) + (ln.shape ? 2 * HALF : 0) >= start && wallX(ln) < wall) { wall = wallX(ln); hit = ln; }
      const grow = wall < Infinity ? end - wall : end - right;
      if (grow <= 0) continue;
      if (hit && laneOfCol[hit.col] === laneOfCol[it.col]) G[hit.col] += Math.ceil(grow);   // a cell of its own lane stands in the way
      else W[hit ? laneOfCol[it.col] : W.length - 1] += Math.ceil(grow);
      again = true; break;
    }
  }
  const width = place() + C.margin;

  // steps: shapes and words
  const geoSteps = steps.map((s, i) => {
    const kind = KINDS[s.kind], ms = m.steps[i], {w, h} = sizes[i], cx = CX[s.col], cy = rowMid[s.row];
    const shape = {type: kind.shape, x: cx - w / 2, y: cy - h / 2, w, h, cx, cy};
    const baseline = (center, size) => round(center + size * 0.34);
    const change = input.steps[i].change;
    const geo = {id: s.id, kind: s.kind, stroke: s.kind === 'end' ? 4.5 : 1.8, shape, number: null, names: [], bg: null, ...(input.steps[i].undecided !== undefined ? {undecided: true} : {}), ...(change ? {change} : {}), ...(change === 'new' ? {color: GREEN} : {}), ...(change === 'removed' ? {struck: true} : {})};
    if (m.notes[i]) {
      const it = items.find(o => o.i === i && o.note), nx = cx + offOf(it), nw = m.notes[i].w + 28, nh = noteH(i);
      geo.note = {x: round(nx), y: round(cy - nh / 2), w: nw, h: nh, link: [[round(cx + HALF), round(cy)], [round(nx), round(cy)]],
        lines: m.notes[i].lines.map((l, j) => ({s: l.s, x: round(nx + 14), y: round(cy - nh / 2 + 10 + j * C.sideLine + 15), w: l.w}))};
    }
    if (kind.words === 'inside') {
      const total = (ms.number ? 18 : 0) + 22 * ms.lines.length;
      let top = cy - total / 2;
      if (ms.number) { geo.number = {s: input.steps[i].number, x: cx, y: baseline(top + 9, 14), anchor: 'middle', w: ms.number}; top += 18; }
      ms.lines.forEach((l, j) => { const size = l.style === 'name' ? 16 : 14; geo.names.push({s: l.s, x: cx, y: baseline(top + 11 + 22 * j, size), anchor: 'middle', w: l.w, style: l.style, group: l.group, size}); });
      return geo;
    }
    const it = items.find(o => o.i === i && !o.note);
    if (!it) return geo;
    const off = offOf(it), x0 = cx + off, first = cy - (ms.lines.length - 1) * C.sideLine / 2;
    if (ms.number) geo.number = {s: input.steps[i].number, x: round(x0), y: baseline(first, 14), anchor: 'start', w: ms.number};
    ms.lines.forEach((l, j) => { const size = l.style === 'name' ? 15 : 14; geo.names.push({s: l.s, x: round(x0 + it.numW), y: baseline(first + j * C.sideLine, size), anchor: 'start', w: l.w, style: l.style, group: l.group, size}); });
    const x1 = cx + off + it.width;
    if (X.slice(1).some(b => b > x0 - 2 && b < x1 + 2))   // a text over a lane border gets a white ground
      geo.bg = {x: round(x0 - 3), y: round(cy - ms.lines.length * C.sideLine / 2 - 2), w: round(x1 - x0 + 6), h: ms.lines.length * C.sideLine + 4};
    return geo;
  });

  // edges
  const port = {
    bottom: i => [CX[steps[i].col], rowMid[steps[i].row] + sizes[i].h / 2],
    top: i => [CX[steps[i].col], rowMid[steps[i].row] - sizes[i].h / 2],
    left: i => [CX[steps[i].col] - KINDS[steps[i].kind].half, rowMid[steps[i].row]],
  };
  const index = new Map(steps.map((s, i) => [s.id, i]));
  const slotY = (i, n) => rowMid[steps[i].row] - sizes[i].h / 2 + C.slotFirst + pitch[i] * n;
  const leftX = i => CX[steps[i].col] - sizes[i].w / 2;
  const geoEdges = edges.map(e => {
    const a = index.get(e.from), b = index.get(e.to), run = n => runs.find(r => r.edge === e && (n === undefined || r.part === n));
    const ax = CX[e.ca], bx = CX[e.cb];
    let pts;
    if (e.route === 'loop') {
      // the piece the loop arrives on (and its label stands on) is always the third: pts[2] -> pts[3]
      const ys = steps[a].kind === 'task' ? slotY(a, 0) : rowMid[e.ra], tx = trackX(e.loopTrack), level = e.arrive ? trackY(run().gap, run().track) : null;
      if (e.entry === 'top') pts = [[leftX(a), ys], [tx, ys], [tx, level], [bx, level], port.top(b)];
      else {
        const yin = steps[b].kind === 'task' ? slotY(b, (outs[b].length ? 1 : 0) + ins[b].indexOf(e)) : rowMid[e.rb], xm = leftX(b) - C.mergeGap;
        pts = level === null ? [[leftX(a), ys], [tx, ys], [tx, yin], [leftX(b), yin]] : [[leftX(a), ys], [tx, ys], [tx, level], [xm, level], [xm, yin], [leftX(b), yin]];
      }
    } else if (e.route === 'straight') pts = [port.bottom(a), port.top(b)];
    else if (e.route === 'left') pts = [port.left(a), [bx, rowMid[e.ra]], port.top(b)];
    else if (e.route === 'bypass') {
      const lane = CX[e.bcol] + bypassOff(e.track), y1 = trackY(run(1).gap, run(1).track), y2 = trackY(run(2).gap, run(2).track);
      pts = [port.bottom(a), [ax, y1], [lane, y1], [lane, y2], [bx, y2], port.top(b)];
    } else { const r = run(), yy = trackY(r.gap, r.track); pts = [port.bottom(a), [ax, yy], [bx, yy], port.top(b)]; }
    const loop = e.route === 'loop', change = input.edges[e.i].change;
    const color = change === 'new' ? GREEN : loop ? TRACK_COLORS[e.loopTrack % 3] : undefined;   // a new line is green, even a loop
    return {i: e.i, from: e.from, to: e.to, route: e.route, kind: loop ? 'loop' : 'forward', ...(loop ? {track: e.loopTrack, entry: e.entry} : {}), ...(color ? {color} : {}), ...(change ? {change} : {}), points: pts.map(p => p.map(round))};
  });

  const pictureWidth = placeLabels(input, m, geoEdges, geoSteps, {X, W, width, height});

  const legend = ['start', 'end', 'decision', 'parallel'].filter(k => input.steps.some(s => s.kind === k));
  if (input.steps.some(s => s.number !== undefined)) legend.push('number');
  if (loops.length) legend.push('loop');
  if (steps.some((s, i) => m.notes[i])) legend.push('note');
  for (const c of ['new', 'changed', 'removed']) if (input.steps.some(s => s.change === c) || input.edges.some(e => e.change === c)) legend.push(`change-${c}`);
  if (input.steps.some(s => s.undecided !== undefined) || input.edges.some(e => e.undecided !== undefined)) legend.push('undecided');
  return {
    width: pictureWidth, height, title: input.title,
    lanes: input.lanes.map((lane, k) => ({id: lane.id, name: lane.name, x: X[k], y: C.laneTop, w: W[k], h: laneBottom - C.laneTop, head: headOf(input), nameX: X[k] + W[k] / 2, nameY: C.laneTop + C.head / 2 + 5.5})),
    steps: geoSteps, edges: geoEdges, legend: legend.map(k => ({name: k, text: LEGEND_TEXT[k], w: m.legend[k], ...(k.startsWith('change-') ? {badge: m.badges[k.slice(7)]} : k === 'undecided' ? {badge: m.pill} : {})})),
    info: {width: pictureWidth, height, crossings: countCrossings(geoEdges), routes: edges.map(e => e.route), rows: rows.length, cellsOf, loopTracks, gapTracks: gaps.slice(1).map(g => g.tracks), bypassTracks, laneWidths: W},
  };
}

const round = v => Math.round(v * 100) / 100;

// ---------------------------------------------------------------- labels
// One label per labelled edge and one badge per changed edge, each beside its own line (white ground), at the first spot that
// collides with nothing and reads as that line's (flowchart-reads.mjs): first on a stretch only that edge uses, then elsewhere.
function placeLabels(input, m, geoEdges, geoSteps, {X, W, width, height}) {
  const {readsOf} = readsTools();
  const segsOf = e => e.points.slice(1).map((p, k) => [e.points[k], p]).filter(([p, q]) => p[0] !== q[0] || p[1] !== q[1]);
  const fixed = [];   // rectangles nothing may be put on
  const rect = (x, y, w, h) => ({x, y, w, h});
  W.forEach((w, k) => fixed.push(rect(X[k], C.laneTop, w, headOf(input))));
  const shapeRect = new Map();
  for (const s of geoSteps) {
    const b = s.shape, r = rect(b.x - 2, b.y - 2, b.w + 4, b.h + 4); fixed.push(r); shapeRect.set(s.id, r);
    for (const t of [...(s.number ? [s.number] : []), ...s.names]) fixed.push(rect(t.anchor === 'middle' ? t.x - t.w / 2 : t.x, t.y - 16, t.w, 22));
    if (s.note) { fixed.push(rect(s.note.x, s.note.y, s.note.w, s.note.h)); fixed.push(rect(s.note.link[0][0], s.note.link[0][1] - 2, s.note.link[1][0] - s.note.link[0][0], 4)); }
  }
  const all = geoEdges.map(segsOf);
  const lines = geoEdges.map((e, k) => ({i: e.i, from: e.from, segs: all[k], color: e.color || LINE, loop: e.kind === 'loop'}));
  const hits = (box, [p, q], pad = 1.5) => Math.max(p[0], q[0]) >= box.x - pad && Math.min(p[0], q[0]) <= box.x + box.w + pad && Math.max(p[1], q[1]) >= box.y - pad && Math.min(p[1], q[1]) <= box.y + box.h + pad;
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  // boxes of size w x h beside the pieces of a line: near the start of a piece, centred, near its end; both sides
  const besides = (pieces, w, h) => pieces.flatMap(sg => {
    const [p, q] = sg;
    const vertical = p[0] === q[0], size = vertical ? h : w, dir = Math.sign(vertical ? q[1] - p[1] : q[0] - p[0]);
    const length = vertical ? Math.abs(q[1] - p[1]) : Math.abs(q[0] - p[0]);
    const from = vertical ? p[1] : p[0], to = vertical ? q[1] : q[0];
    const starts = [dir > 0 ? from + C.labelPad : from - C.labelPad - size, (from + to) / 2 - size / 2, dir > 0 ? to - C.labelPad - size : to + C.labelPad];
    return starts.flatMap(t => [0, 1].map(side => {
      const box = vertical ? rect(side ? p[0] + C.labelPad + 1 : p[0] - C.labelPad - 1 - w, t, w, h) : rect(t, side ? p[1] + C.labelPad : p[1] - C.labelPad - h, w, h);
      return {box, beside: sg, rank: (length >= size + 2 * C.labelPad ? 0 : 1) + (box.x + box.w > width - 4 ? 4 : 0)};
    }));
  });
  const placed = [];
  let wide = width;
  // loops first, inner track first: their arrival labels have the least room
  const order = [...geoEdges].sort((p, q) => (p.kind === 'loop' ? 0 : 1) - (q.kind === 'loop' ? 0 : 1) || (p.track ?? 0) - (q.track ?? 0));
  for (const e of order) {
    const ml = m.labels[e.i];
    if (!ml) continue;
    const w = ml.w + 10, h = ml.rows * C.labelLine + 4 + (ml.pill ? 7 : 0);
    const {mine, verdict} = readsOf(lines[e.i], lines);
    const free = ({box, beside}) => box.x >= 4 && box.y >= 4 && box.y + box.h <= height - 4
      && !fixed.some(f => overlap(box, f)) && !placed.some(f => overlap(box, f))
      && !all.some((segs, k) => segs.some(sg => hits(box, sg) && !(k === e.i && sg === beside)))
      && verdict(box).ok;
    const options = [];
    if (e.kind === 'loop') {
      // an arrival label of a loop sits on the piece it arrives on, just above it, as near the target end as it fits
      const arrival = all[e.i].find(sg => sg[0] === e.points[2]), [p, q] = arrival;
      for (let x = q[0] - 4 - w, k = 0; x >= p[0] + 2; x -= 4, k++) options.push({box: rect(x, p[1] - 3 - h, w, h), beside: arrival, rank: k});
    } else options.push(...besides(mine, w, h));
    options.sort((x, y) => x.rank - y.rank);   // stable: first stretch, near its start, first
    const pick = options.find(free);
    if (!pick) throw Object.assign(new Error(`갈래 라벨 자리를 찾지 못했습니다: edges[${e.i}]`), {stage: 'layout', labelEdge: e.i, labelHeight: h});
    placed.push(pick.box);
    // the words stand beside the pill (centred together), the reason under them, all centred in the box
    const centre = pick.box.x + pick.box.w / 2, bundle = ml.pill ? ml.pill + 6 + ml.tw : ml.tw;
    e.label = {...pick.box, lines: ml.lines.map(l => l.s), edge: e.i, textCx: ml.pill ? centre - bundle / 2 + ml.pill + 6 + ml.tw / 2 : centre,
      ...(ml.pill ? {pill: {x: centre - bundle / 2, w: ml.pill}, whys: ml.whys.map(l => l.s)} : {}), ...(e.kind === 'loop' && e.color ? {color: e.color} : {})};
    wide = Math.max(wide, pick.box.x + pick.box.w + C.margin);   // a label wider than its lanes widens the picture, not the lanes
  }

  // change badges (new, changed, removed): beside their step or their own line; the badge of a line goes beside its label
  // when it has one. A badge is a mark of its own, not part of the label words, and reads as its line's like a label.
  const BH = C.badgeH, badgeW = c => m.badges[c];
  const freeBadge = (box, own) => box.x >= 4 && box.y >= 4 && box.y + box.h <= height - 4
    && !fixed.some(f => f !== own && overlap(box, f)) && !placed.some(f => overlap(box, f)) && !all.some(segs => segs.some(sg => hits(box, sg)));
  // A box carries its marks on its top edge, straddling it (12px above, 12px below), 14px in: 미정 on the left, the change on
  // the right. A small shape (decision) has no such edge: they stand beside its top vertex (미정 left of it, change right), or
  // else the first free spot around the shape.
  const pillW = m.pill, PH = 24;   // marks on a step are 24px tall; the badge of a line stays 22px
  geoSteps.forEach(g => {
    if (!g.change && !g.undecided) return;
    const b = g.shape, r = b.x + b.w, t = b.y, cx = b.cx, l = b.x, bt = b.y + b.h;
    for (const [mark, w] of [['undecided', pillW], ['change', g.change ? badgeW(g.change) : 0]]) {
      if (!g[mark]) continue;
      const left = mark === 'undecided';
      const spots = b.type === 'box'
        ? [left ? [l + 14, t - PH / 2] : [r - 14 - w, t - PH / 2]]
        : left ? [[cx - 6 - w, t - PH - 2], [cx + 6, t - PH - 2], [l - w - 4, t - PH - 2], [r + 4, t - PH - 2], [cx - 6 - w, bt + 2], [cx + 6, bt + 2], [l - w - 4, bt + 2], [r + 4, bt + 2]]
               : [[cx + 6, t - PH - 2], [cx - 6 - w, t - PH - 2], [r + 4, t - PH - 2], [l - w - 4, t - PH - 2], [cx + 6, bt + 2], [cx - 6 - w, bt + 2], [r + 4, bt + 2], [l - w - 4, bt + 2]];
      const spot = spots.map(([x, y]) => rect(x, y, w, PH)).find(box => b.type === 'box' || freeBadge(box, shapeRect.get(g.id)));
      if (!spot) throw Object.assign(new Error(`변경 배지 자리를 찾지 못했습니다: ${g.id}`), {stage: 'layout'});
      placed.push(spot);
      if (left) g.pill = {x: spot.x, y: spot.y, w}; else g.badge = {change: g.change, x: spot.x, y: spot.y, w, h: PH};
      wide = Math.max(wide, spot.x + spot.w + C.margin);
    }
  });
  for (const e of geoEdges) {
    if (!e.change) continue;
    const w = badgeW(e.change), {mine, verdict} = readsOf(lines[e.i], lines);
    const L = e.label;
    const byLabel = L ? [[L.x + L.w + 3, L.y + (L.h - BH) / 2], [L.x - w - 3, L.y + (L.h - BH) / 2], [L.x, L.y - BH - 3], [L.x, L.y + L.h + 3]].map(([x, y]) => rect(x, y, w, BH)) : [];
    // the badge of a loop stands beside its arrival label (on a stem shared with other loops it would read as theirs); no room:
    // the channel over the target grows and the picture is laid out again (as for a label). Other lines: beside the label, else
    // beside a piece only the line itself runs along
    const spot = [...byLabel, ...(L && e.kind === 'loop' ? [] : besides(mine, w, BH).sort((p, q) => p.rank - q.rank).map(o => o.box))].find(box => freeBadge(box) && verdict(box).ok);
    if (!spot) throw Object.assign(new Error(`변경 배지 자리를 찾지 못했습니다: edges[${e.i}]`), {stage: 'layout', labelEdge: e.i, labelHeight: BH});
    placed.push(spot); e.badge = {change: e.change, x: spot.x, y: spot.y, w};
    wide = Math.max(wide, spot.x + spot.w + C.margin);
  }
  return wide;
}
