// C4 geometry: links -> cells -> gutter routes and lanes -> dimensions -> SVG geometry.
import {descriptionLines} from './marks.mjs';
import {C as ROLE, colors} from './colors.mjs';
export const FONT = {kind: 14, name: 21, resp: 17, label: 15, tech: 14, boundary: 16, legend: 15};
const LABEL_LINE = 20;
export class LayoutError extends Error {
  constructor(message, target, code = 'LAYOUT_FAILED') { super(message); this.target = target; this.layoutCode = code; }
}
const COLOR = {ink: ROLE.ink, muted: ROLE.muted, line: ROLE.line, tint: ROLE.alt};
const INSIDE = ['system', 'app', 'store'];
const KIND = {person: '사람', system: '대상 시스템', external: '외부 소프트웨어 시스템', app: '컨테이너', store: '저장소'};
const PAIR = 24, CLEAR = 36, RY = 14;
// Share of a cylinder's half width where its rim sags under 3.5px (RY * (1 - sqrt(1 - 0.66^2))).
const CYLINDER_FLAT = 0.66;
// Layout work units for one call, measured: the hardest realistic input (20 boxes, 35 relations) takes 1.15M,
// 40 random boxes 10M, a 100-box star 35M. 20M is about 0.25s here; beyond it the drawing is too big for Chrome's checks anyway.
const WORK_LIMIT = 20000000;
export const wrapWidths = {node: 260, label: 240, boundary: 480};
export function describe(input) {
  return {
    nodes: input.nodes.map(n => ({kind: KIND[n.role] + (n.technology ? `, ${n.technology}` : ['app', 'store'].includes(n.role) ? ', 기술 미정' : ''), name: n.name, resp: descriptionLines(n.description), why: n.undecided || ''})),
    labels: input.edges.map(e => ({label: e.label, tech: e.technology || '', why: e.undecided || '', change: e.change || ''})), boundary: input.boundary.name,
    legend: legendItems(input),
  };
}
// One list of the marks this drawing uses: each legend row's sample kind and its words stay together.
// With result wires the request/result samples explain the arrows, so the general arrow row is left out.
function legendItems(input) {
  const results = input.edges.some(e => e.kind === 'result');
  return [
    {kind: 'boundary', text: '점선 안은 대상 시스템의 책임 범위'},
    ...(results ? [] : [{kind: 'arrow', text: '화살표는 요청과 사용 방향'}]),
    ...(input.nodes.some(n => n.role === 'store') ? [{kind: 'store', text: '원통은 데이터 저장소'}] : []),
    ...(results ? [{kind: 'request', text: '요청'}, {kind: 'result', text: '결과'}] : []),
    ...(input.nodes.some(n => n.core) ? [{kind: 'core', text: '핵심'}] : []),
    ...['new', 'changed', 'removed'].filter(c => input.nodes.some(n => n.change === c) || input.edges.some(e => e.change === c)).map(c => ({kind: `change-${c}`, text: {new: '이번에 새로 생김', changed: '이번에 바뀜', removed: '이번에 없어짐'}[c]})),
    ...(input.nodes.some(n => n.undecided !== undefined) || input.edges.some(e => e.undecided !== undefined) ? [{kind: 'undecided', text: '아직 정하지 않음'}] : []),
  ];
}
// The marks on a box's top edge, each 24px tall, straddling the edge (12px each way) and 14px in: on the left 핵심 then 미정
// (6px apart), on the right the change badge.
export function marksOf(node, b, measured) {
  const out = [], y = b.y - 12, h = 24;
  let x = b.x + 14;
  if (node.core) { out.push({kind: 'core', x, y, w: measured.coreWidth + 18, h}); x += measured.coreWidth + 18 + 6; }
  if (node.undecided !== undefined) out.push({kind: 'undecided', x, y, w: measured.pill, h});
  if (node.change) { const w = measured.badges[node.change]; out.push({kind: 'change', change: node.change, x: b.x + b.w - 14 - w, y, w, h}); }
  return out;
}
const UND_INK = ROLE.noteInk;
const compare = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
function normalize(input, spend) {
  const ids = new Map(input.nodes.map((n, i) => [n.id, i])), links = [], pairs = new Map();
  input.edges.forEach((e, index) => {
    spend();
    const a = ids.get(e.from), b = ids.get(e.to), key = [Math.min(a, b), Math.max(a, b)].join(':');
    if (!pairs.has(key)) { pairs.set(key, links.length); links.push({id: links.length, a, b, wires: []}); }
    links[pairs.get(key)].wires.push(index);
  });
  const inside = input.nodes.map(n => INSIDE.includes(n.role));
  const degree = input.nodes.map((_, i) => links.filter(l => { spend(); return l.a === i || l.b === i; }).length);
  const hub = input.nodes.reduce((best, n, i) => inside[i] && (best < 0 || degree[i] > degree[best]) ? i : best, -1);
  return {links, inside, hub};
}
function place(input, model, spend, policy) {
  const {links, inside, hub} = model, cells = new Array(input.nodes.length);
  cells[hub] = {c: 0, r0: 0, r1: 0};
  const other = (l, i) => l.a === i ? l.b : l.a;
  const incident = i => links.filter(l => { spend(); return l.a === i || l.b === i; });
  const occupied = (c, r) => cells.some(p => p && p.c === c && p.r0 <= r && p.r1 >= r);
  const faces = (a, b, extra = null) => {
    spend(cells.length + 1);
    const rest = [...cells, extra].filter(p => p && p !== a && p !== b);
    const lo = Math.max(a.r0, b.r0), hi = Math.min(a.r1, b.r1);
    if (lo <= hi && a.c !== b.c) return !rest.some(p => p.c > Math.min(a.c, b.c) && p.c < Math.max(a.c, b.c) && p.r0 <= hi && p.r1 >= lo);
    if (a.c === b.c && (a.r1 < b.r0 || b.r1 < a.r0)) return !rest.some(p => p.c === a.c && p.r0 > Math.min(a.r1, b.r1) && p.r1 < Math.max(a.r0, b.r0));
    return false;
  };
  function put(i, external) {
    const neighbors = incident(i).filter(l => cells[other(l, i)]);
    const anchor = neighbors.slice().sort((a, b) => b.wires.length - a.wires.length || a.id - b.id)[0];
    const ai = anchor ? other(anchor, i) : hub, a = cells[ai], candidates = [];
    const innerRight = Math.max(...cells.filter((p, j) => p && inside[j]).map(p => p.c));
    const outsiders = input.nodes.map((_, j) => j).filter(j => !inside[j]);
    const rightSide = external && policy.outside === 'split' && outsiders.indexOf(i) >= Math.ceil(outsiders.length / 2);
    const add = (c, r) => {
      if (occupied(c, r) || (external ? rightSide ? c <= innerRight : c >= 0 : c < 0) || candidates.some(p => p.c === c && p.r0 === r)) return;
      candidates.push({c, r0: r, r1: r});
    };
    for (const l of neighbors.length ? neighbors : [{a: i, b: hub}]) {
      const p = cells[other(l, i)];
      for (let r = p.r0; r <= p.r1; r++) { add(p.c + 1, r); add(p.c - 1, r); }
      add(p.c, p.r1 + 1); add(p.c, p.r0 - 1);
    }
    if (external) for (let r = a.r0; r <= a.r1; r++) add(rightSide ? innerRight + 1 : -1, r);
    // Any busy connection anchor can span rows. Insertion also extends spans crossing the cut.
    const fan = incident(ai);
    const canGrow = (ai === hub || fan.length > 2) && (external || neighbors.length === 1 || policy.root !== 'side');
    const straightSlots = candidates.filter(p => faces(a, p) && (external ? p.c === (rightSide ? innerRight + 1 : -1) : p.c > a.c));
    if (canGrow && !straightSlots.length) {
      const row = a.r1 + 1;
      cells.forEach((p, j) => { if (!p || j === ai) return; if (p.r0 >= row) { p.r0++; p.r1++; } else if (p.r1 >= row) p.r1++; });
      a.r1++; candidates.length = 0; if (external) add(rightSide ? innerRight + 1 : -1, row);
      else add(a.c + 1, row);
    }
    if (!candidates.length) add(external ? -1 : a.c, Math.max(...cells.filter(Boolean).map(p => p.r1)) + 1);
    const partners = i => incident(i).map(l => other(l, i)).sort((a, b) => a - b).join(',');
    const siblings = input.nodes.map((n, j) => j !== i && j !== hub && cells[j] && (!external || (cells[j].c > innerRight) === rightSide) && n.role === input.nodes[i].role && partners(j) === partners(i) ? j : -1).filter(j => j >= 0);
    if (siblings.length) {
      const previous = cells[siblings.at(-1)];
      let row = previous.r1 + 1;
      while (occupied(previous.c, row)) row++;
      candidates.length = 0; add(previous.c, row);
    }
    if (!candidates.length) {
      // Cells just outside everything placed never sit between two linked boxes, and `add` still keeps the inside/outside sides.
      const placed = cells.filter(Boolean), c0 = Math.min(...placed.map(p => p.c)), c1 = Math.max(...placed.map(p => p.c));
      const r0 = Math.min(...placed.map(p => p.r0)), r1 = Math.max(...placed.map(p => p.r1));
      for (let c = c0 - 1; c <= c1 + 1; c++) { add(c, r1 + 1); add(c, r0 - 1); }
      for (let r = r0 - 1; r <= r1 + 1; r++) { add(c1 + 1, r); add(c0 - 1, r); }
    }
    const preserved = links.filter(l => cells[l.a] && cells[l.b] && faces(cells[l.a], cells[l.b]));
    const rank = p => {
      spend();
      // A cell that breaks an existing straight link ranks behind every cell that keeps them all, but it is still a cell.
      const lost = preserved.filter(l => !faces(cells[l.a], cells[l.b], p)).length;
      const facing = neighbors.reduce((s, l) => s + (faces(cells[other(l, i)], p) ? l.wires.length : 0), 0);
      const distance = neighbors.reduce((s, l) => { const q = cells[other(l, i)]; return s + Math.abs(p.c - q.c) + Math.max(0, q.r0 - p.r1, p.r0 - q.r1); }, 0);
      const side = p.c > a.c ? 'R' : p.c < a.c ? 'L' : p.r0 > a.r1 ? 'B' : 'T';
      const heading = ai === hub ? policy.root : policy.direction;
      const order = heading === 'down' ? ['B', 'R', 'L', 'T'] : heading === 'up' ? ['T', 'R', 'L', 'B'] : heading === 'fold' && a.c >= 2 ? ['B', 'L', 'T', 'R'] : ['R', 'B', 'T', 'L'];
      const direction = external ? 0 : order.indexOf(side);
      return [lost, -facing, direction, distance, Math.abs(p.c), p.r0];
    };
    const ranked = candidates.map(p => ({p, key: rank(p)})).sort((x, y) => compare(x.key, y.key));
    cells[i] = ranked[0].p;
  }
  for (const external of [false, true]) {
    const pending = input.nodes.map((_, i) => i).filter(i => i !== hub && inside[i] !== external);
    while (pending.length) {
      const weight = i => incident(i).reduce((s, l) => s + (cells[other(l, i)] ? l.wires.length : 0), 0);
      pending.sort((a, b) => weight(b) - weight(a) || a - b);
      put(pending.shift(), external);
    }
  }
  return settle(input, model, cells, spend);
}
// Boxes that are interchangeable (same role, same partners) keep input order, then the grid moves to the origin.
function settle(input, model, cells, spend) {
  const {links, inside, hub} = model;
  const partners = i => links.filter(l => { spend(); return l.a === i || l.b === i; }).map(l => l.a === i ? l.b : l.a).sort((a, b) => a - b).join(',');
  const siblingGroups = new Map();
  input.nodes.forEach((n, i) => {
    if (i === hub) return;
    const key = n.role + '|' + partners(i);
    if (!siblingGroups.has(key)) siblingGroups.set(key, []);
    siblingGroups.get(key).push(i);
  });
  for (const group of siblingGroups.values()) {
    const horizontal = new Set(group.map(i => cells[i].c)).size > 1;
    const positions = group.map(i => cells[i]).sort((a, b) => horizontal ? a.c - b.c || a.r0 - b.r0 : a.r0 - b.r0 || a.c - b.c);
    group.forEach((i, k) => { cells[i] = positions[k]; });
  }
  const minC = Math.min(...cells.map(p => p.c)), minR = Math.min(...cells.map(p => p.r0));
  cells.forEach(p => { p.c -= minC; p.r0 -= minR; p.r1 -= minR; });
  const inner = cells.filter((_, i) => inside[i]);
  const block = {c0: Math.min(...inner.map(p => p.c)), c1: Math.max(...inner.map(p => p.c)), r0: Math.min(...inner.map(p => p.r0)), r1: Math.max(...inner.map(p => p.r1))};
  return {cells, block, cols: Math.max(...cells.map(p => p.c)) + 1, rows: Math.max(...cells.map(p => p.r1)) + 1};
}
function topology(model, grid, spend) {
  const {cells, block, cols, rows} = grid, {links, inside} = model;
  // Which box occupies each grid cell; the first box wins if spans ever overlap.
  const taken = new Map();
  cells.forEach((p, i) => { for (let r = p.r0; r <= p.r1; r++) { spend(); if (!taken.has(`${p.c},${r}`)) taken.set(`${p.c},${r}`, i); } });
  const occupant = (c, r) => taken.get(`${c},${r}`) ?? -1;
  const runs = links.map(l => {
    const a = cells[l.a], b = cells[l.b], lo = Math.max(a.r0, b.r0), hi = Math.min(a.r1, b.r1);
    if (a.c !== b.c && lo <= hi) {
      for (let r = lo; r <= hi; r++) if (Array.from({length: Math.abs(a.c - b.c) - 1}, (_, k) => occupant(Math.min(a.c, b.c) + 1 + k, r)).every(i => i < 0))
        return {...l, type: 'straight', axis: 'h', track: r, sa: a.c < b.c ? 'R' : 'L', sb: a.c < b.c ? 'L' : 'R'};
    }
    // A box above the boundary reaches the inside only around the title, never straight down through it.
    const throughTitle = inside[l.a] !== inside[l.b] && (inside[l.a] ? b : a).r1 < block.r0;
    if (a.c === b.c && !throughTitle) {
      const from = Math.min(a.r1, b.r1) + 1, to = Math.max(a.r0, b.r0);
      if (Array.from({length: Math.max(0, to - from)}, (_, k) => occupant(a.c, from + k)).every(i => i < 0))
        return {...l, type: 'straight', axis: 'v', track: a.c, sa: a.r0 < b.r0 ? 'B' : 'T', sb: a.r0 < b.r0 ? 'T' : 'B'};
    }
    return {...l, type: 'bent'};
  });
  const clearVertex = (x, y) => {
    if (x % 2 && y % 2) return false;
    if (y % 2 === 0 && x % 2) {
      const c = (x - 1) / 2, r = y / 2, above = occupant(c, r - 1), below = occupant(c, r);
      if (above >= 0 && above === below) return false;
    }
    return true;
  };
  const ends = (node, target) => {
    const a = cells[node], b = cells[target], r = Math.max(a.r0, Math.min(a.r1, Math.floor((b.r0 + b.r1) / 2)));
    return [{side: 'R', x: 2 * a.c + 2, y: 2 * r + 1, dir: 0}, {side: 'B', x: 2 * a.c + 1, y: 2 * a.r1 + 2, dir: 1},
      {side: 'T', x: 2 * a.c + 1, y: 2 * a.r0, dir: 1}, {side: 'L', x: 2 * a.c, y: 2 * r + 1, dir: 0}];
  };
  const used = new Map();
  // Crossing weight of each (direction, vertex): wires already placed there that a new wire going that way would cut.
  const crossAt = new Map();
  const bump = (dir, x, y, weight) => { const key = `${dir},${x},${y}`; crossAt.set(key, (crossAt.get(key) || 0) + weight); };
  for (const straight of runs.filter(r => r.type === 'straight')) {
    const a = cells[straight.a], b = cells[straight.b], w = straight.wires.length;
    if (straight.axis === 'h') for (let x = 2 * Math.min(a.c, b.c) + 2; x < 2 * Math.max(a.c, b.c) + 1; x++) { spend(); bump(1, x, 2 * straight.track + 1, w); }
    else for (let y = 2 * Math.min(a.r1, b.r1) + 2; y < 2 * Math.max(a.r0, b.r0) + 1; y++) { spend(); bump(0, 2 * straight.track + 1, y, w); }
  }
  for (const run of runs.filter(r => r.type === 'bent')) {
    const internal = inside[run.a] && inside[run.b];
    const safeEnds = (i, other) => ends(i, other).filter(p => internal || !inside[i] || p.side !== 'T' || cells[i].r0 !== block.r0);
    const starts = safeEnds(run.a, run.b), goals = safeEnds(run.b, run.a);
    const allowed = (x, y) => x >= 0 && y >= 0 && x <= 2 * cols && y <= 2 * rows && clearVertex(x, y) &&
      (!internal || x >= 2 * block.c0 && x <= 2 * block.c1 + 2 && y >= 2 * block.r0 && y <= 2 * block.r1 + 2);
    const states = [], dist = new Map(), settled = new Set();
    const less = (a, b) => { spend(); return compare([a.cost, a.start, a.p.y, a.p.x, a.dir], [b.cost, b.start, b.p.y, b.p.x, b.dir]) < 0; };
    const enqueue = value => {
      let i = states.length; states.push(value);
      while (i) { const parent = (i - 1) >> 1; if (!less(value, states[parent])) break; states[i] = states[parent]; i = parent; } states[i] = value;
    };
    const take = () => {
      const first = states[0], last = states.pop();
      if (states.length) {
        let i = 0;
        while (2 * i + 1 < states.length) {
          let child = 2 * i + 1; if (child + 1 < states.length && less(states[child + 1], states[child])) child++;
          if (!less(states[child], last)) break; states[i] = states[child]; i = child;
        }
        states[i] = last;
      }
      return first;
    };
    starts.forEach((p, start) => { if (allowed(p.x, p.y)) { const key = `${p.x},${p.y},${p.dir}`; const s = {p, dir: p.dir, cost: 0, start, prev: null, key}; enqueue(s); dist.set(key, s); } });
    let finish;
    while (states.length) {
      spend();
      const cur = take(); if (settled.has(cur.key)) continue; settled.add(cur.key);
      const goal = goals.find(p => p.x === cur.p.x && p.y === cur.p.y && p.dir !== cur.dir);
      if (goal) { finish = {...cur, goal}; break; }
      for (const [dx, dy, dir] of [[1, 0, 0], [0, 1, 1], [-1, 0, 0], [0, -1, 1]]) {
        const x = cur.p.x + dx, y = cur.p.y + dy;
        if (!allowed(x, y) || (dir === 0 ? cur.p.y % 2 : cur.p.x % 2)) continue;
        if (!internal && dir === 1 && x > 2 * block.c0 && x < 2 * block.c1 + 2 && Math.min(y, cur.p.y) <= 2 * block.r0 && Math.max(y, cur.p.y) >= 2 * block.r0) continue;
        const key = `${x},${y},${dir}`, lane = `${dir}:${dir === 0 ? y : x}`;
        // Crossings of through-runs cannot be removed by lane ordering. Avoid them here.
        const crossings = cur.dir === dir ? crossAt.get(`${dir},${cur.p.x},${cur.p.y}`) || 0 : 0;
        const cost = cur.cost + 10 + (dir !== cur.dir ? 16 : 0) + (used.get(lane) || 0) + 1000 * crossings;
        if (cost >= (dist.get(key)?.cost ?? Infinity)) continue;
        const next = {p: {x, y}, dir, cost, start: cur.start, prev: cur, key}; dist.set(key, next); enqueue(next);
      }
    }
    if (!finish) throw new LayoutError('상자를 지나지 않는 통로를 만들지 못했습니다.', `edges[${run.wires[0]}]`);
    const path = []; let state = finish; while (state) { path.push(state.p); state = state.prev; }
    run.path = path.reverse(); run.sa = starts[finish.start].side; run.sb = finish.goal.side;
    for (let k = 1; k < run.path.length - 1; k++) {
      const p = run.path[k], a = run.path[k - 1], b = run.path[k + 1];
      if (a.x === b.x && a.y !== b.y) bump(0, p.x, p.y, run.wires.length);
      if (a.y === b.y && a.x !== b.x) bump(1, p.x, p.y, run.wires.length);
    }
    for (const p of run.path) for (const [dir, v] of [[0, p.y], [1, p.x]]) if (v % 2 === 0) { const k = `${dir}:${v}`; used.set(k, (used.get(k) || 0) + 1); }
  }
  return runs;
}
// Text lines, width and height of every box, from the measured text. Search and dimensions use the same numbers.
function boxContent(input, measured) {
  return input.nodes.map((n, i) => {
    const m = measured.nodes[i], cyl = n.role === 'store';
    const blocks = [['kind', m.kind, FONT.kind, 500, COLOR.muted, 20, 6], ['name', m.name, FONT.name, 650, COLOR.ink, 28, 8], ['resp', m.resp, FONT.resp, 500, COLOR.ink, 24, m.why.lines.length ? 4 : 0], ['why', m.why, FONT.kind, 500, UND_INK, 20, 0]];
    let cursor = cyl ? RY * 2 + 8 : 18;
    const texts = blocks.map(([id, t, size, weight, fill, pitch, after]) => {
      const lines = t.lines.map((text, k) => ({text, y: cursor + (k + 0.5) * pitch + 0.32 * size})); cursor += t.lines.length * pitch + after;
      return {id, size, weight, fill, lines};
    });
    // the width also holds the marks on the top edge: 14px in on both sides, and room between the left ones and the right one
    const marks = marksOf(n, {x: 0, y: 0, w: 0, h: 0}, measured), left = marks.filter(k => k.kind !== 'change'), right = marks.filter(k => k.kind === 'change');
    const markNeed = marks.length ? 28 + (left.length ? left.at(-1).x + left.at(-1).w - 14 : 0) + (right.length ? right[0].w + (left.length ? 8 : 0) : 0) : 0;
    return {texts, height: Math.max(110, cursor + (cyl ? RY + 16 : 20)), width: Math.max(232, markNeed, Math.ceil(Math.max(...blocks.map(b => b[1].width))) + 40)};
  });
}
function dimensions(input, model, grid, runs, measured, content, spend) {
  spend(input.nodes.length * (grid.rows + grid.cols) + input.edges.length);
  const {cells, cols, rows, block} = grid;
  const labels = measured.labels.map(l => ({w: Math.ceil(l.width), h: (l.lines.length + l.tech.length + l.whyLines.length) * LABEL_LINE + (l.pillPart ? 8 : 0)}));
  function band(run, axis, text) {
    const slots = [], groups = [];
    for (const wire of run.wires) {
      const e = input.edges[wire], prev = groups.at(-1);
      if (e.pair !== undefined && prev && input.edges[prev[0]].pair === e.pair) prev.push(wire); else groups.push([wire]);
    }
    // Legacy opposite wires reserve distinct lines/text without inventing pair metadata.
    if (groups.length === 2 && groups.every(g => g.length === 1) && input.edges[groups[0][0]].from === input.edges[groups[1][0]].to) groups.splice(0, 2, run.wires);
    let cursor = 0;
    for (const group of groups) {
      const first = labels[group[0]], last = labels[group.at(-1)];
      cursor += text ? (axis === 'h' ? first.h : first.w) + 10 : 0;
      group.forEach((wire, k) => slots.push({wire, at: cursor + k * PAIR, sign: k === 0 ? -1 : 1}));
      cursor += (group.length - 1) * PAIR + (text && group.length > 1 ? (axis === 'h' ? last.h : last.w) + 10 : 0) + CLEAR;
    }
    const size = cursor - CLEAR; slots.forEach(s => s.at -= size / 2); return {size, slots};
  }
  const rowBands = Array.from({length: rows}, () => new Map()), colBands = Array.from({length: cols}, () => new Map());
  const hg = Array.from({length: rows + 1}, () => new Map()), vg = Array.from({length: cols + 1}, () => new Map());
  for (const run of runs) {
    run.band = band(run, run.type === 'straight' ? run.axis : 'h', run.type === 'straight');
    if (run.type === 'straight') (run.axis === 'h' ? rowBands : colBands)[run.track].set(run.id, run.band);
    else {
      // A wire reserves a lane only on the gutters it runs along (crossing one costs nothing),
      // and its text room only on the gutter it runs along longest.
      const along = [];
      const tally = (axis, index) => { const e = along.find(t => t.axis === axis && t.index === index); if (e) e.steps++; else along.push({axis, index, steps: 1}); };
      run.path.forEach((p, k) => {
        const q = run.path[k + 1];
        if (q && q.y === p.y && p.y % 2 === 0) tally('h', p.y / 2);
        if (q && q.x === p.x && p.x % 2 === 0) tally('v', p.x / 2);
      });
      run.home = [...along].sort((a, b) => b.steps - a.steps || (a.axis === 'h' ? 0 : 1) - (b.axis === 'h' ? 0 : 1) || a.index - b.index)[0];
      for (const t of along) (t.axis === 'h' ? hg : vg)[t.index].set(run.id, band(run, t.axis, t === run.home));
      for (const [n, side, p] of [[run.a, run.sa, run.path[0]], [run.b, run.sb, run.path.at(-1)]]) {
        if (side === 'L' || side === 'R') rowBands[(p.y - 1) / 2].set(run.id, band(run, 'h', false)); else colBands[cells[n].c].set(run.id, band(run, 'v', false));
      }
    }
  }
  // A gutter interval's exits constrain its order, before any pixel coordinates exist.
  const laneOrder = (map, axis, index) => {
    const along = p => axis === 'h' ? p.x : p.y, across = p => axis === 'h' ? p.y : p.x;
    const intervals = [...map.keys()].map(id => {
      const r = runs[id], path = r.path, exits = [];
      for (let k = 0; k < path.length; k++) if (across(path[k]) === 2 * index) {
        for (const next of [path[k - 1], path[k + 1]]) if (next && across(next) !== 2 * index) exits.push({at: along(path[k]), side: Math.sign(across(next) - 2 * index)});
        if (k === 0 || k === path.length - 1) {
          const side = k === 0 ? r.sa : r.sb;
          if (axis === 'h' && (side === 'T' || side === 'B')) exits.push({at: along(path[k]), side: side === 'T' ? 1 : -1});
          if (axis === 'v' && (side === 'L' || side === 'R')) exits.push({at: along(path[k]), side: side === 'L' ? 1 : -1});
        }
      }
      const points = path.filter(p => across(p) === 2 * index).map(along);
      return {id, lo: Math.min(...points), hi: Math.max(...points), exits};
    });
    const before = new Map(intervals.map(p => [p.id, new Set()]));
    for (const a of intervals) for (const b of intervals) if (a !== b) for (const e of a.exits) {
      spend(); if (e.at <= b.lo || e.at >= b.hi) continue;
      before.get(e.side < 0 ? a.id : b.id).add(e.side < 0 ? b.id : a.id);
    }
    const pending = intervals.sort((a, b) => a.lo - b.lo || a.hi - b.hi || a.id - b.id), ordered = [];
    while (pending.length) {
      const i = pending.findIndex(a => !pending.some(b => before.get(b.id).has(a.id)));
      // Cyclic constraints mean a true topological crossing; keep a deterministic order.
      ordered.push(pending.splice(i < 0 ? 0 : i, 1)[0].id);
    }
    return ordered.map(id => [id, map.get(id)]);
  };
  const arrange = (map, trackAxis = null, gutter = null, track = null) => {
    const slots = [], lanes = new Map();
    const portDirection = id => {
      const r = runs[id]; if (r.type === 'straight') return 0;
      for (const k of [0, r.path.length - 1]) {
        const p = r.path[k], next = r.path[k === 0 ? 1 : k - 1];
        if (trackAxis === 'h' && p.y === 2 * track + 1) return Math.sign(next.y - p.y);
        if (trackAxis === 'v' && p.x === 2 * track + 1) return Math.sign(next.x - p.x);
      }
      return 0;
    };
    const entries = gutter === null ? [...map].sort((a, b) => portDirection(a[0]) - portDirection(b[0]) || a[0] - b[0]) : laneOrder(map, trackAxis, gutter);
    for (const [id, b] of entries) {
      const run = runs[id];
      const lo = trackAxis === 'h' ? Math.min(cells[run.a].c, cells[run.b].c) : Math.min(cells[run.a].r0, cells[run.b].r0);
      const hi = trackAxis === 'h' ? Math.max(cells[run.a].c, cells[run.b].c) : Math.max(cells[run.a].r1, cells[run.b].r1);
      let slot = gutter === null && trackAxis && run.type === 'straight' ? slots.find(s => s.runs.every(t => runs[t.id].type === 'straight' && (hi <= t.lo || lo >= t.hi))) : null;
      if (!slot) { slot = {size: 0, runs: []}; slots.push(slot); }
      slot.size = Math.max(slot.size, b.size); slot.runs.push({id, lo, hi, b});
    }
    const size = Math.max(0, slots.reduce((s, b) => s + b.size + CLEAR, 0) - CLEAR); let at = -size / 2;
    for (const slot of slots) { for (const {id, b} of slot.runs) lanes.set(id, {...b, center: at + slot.size / 2}); at += slot.size + CLEAR; }
    return {size, lanes};
  };
  const rb = rowBands.map((m, i) => arrange(m, 'h', null, i)), cb = colBands.map((m, i) => arrange(m, 'v', null, i)), hh = hg.map((m, i) => arrange(m, 'h', i)), vv = vg.map((m, i) => arrange(m, 'v', i));
  // Where a wire meets a box at one end (0: run.a, 1: run.b): the side, and the offset from the centre of its row or column.
  const endOf = (run, wire, end) => {
    const side = end ? run.sb : run.sa, axis = side === 'L' || side === 'R' ? 'h' : 'v', p = end ? run.path?.at(-1) : run.path?.[0];
    const track = run.type === 'straight' ? run.track : axis === 'h' ? (p.y - 1) / 2 : (p.x - 1) / 2;
    const b = (axis === 'h' ? rb : cb)[track].lanes.get(run.id);
    return {side, axis, track, off: b.center + b.slots.find(s => s.wire === wire).at};
  };
  const meets = input.nodes.map(() => []);
  for (const run of runs) for (const wire of run.wires) for (const end of [0, 1]) meets[end ? run.b : run.a].push(endOf(run, wire, end));
  // A box is as large as its text and the wires it receives need (a wire on a cylinder's top or bottom must land where the rim
  // sags less than the final check's 4px tolerance). It does not stretch to its cell. As the row always did, boxes in one row
  // share a height; same-role boxes in one row also share a width.
  const size = input.nodes.map((n, i) => {
    const reach = axis => Math.max(0, ...meets[i].filter(m => m.axis === axis).map(m => Math.abs(m.off))), across = reach('v');
    const flat = n.role === 'store' && across ? Math.ceil(2 * across / CYLINDER_FLAT) : 0;
    return {w: Math.max(content[i].width, Math.ceil(2 * (across + CLEAR)), flat), h: Math.max(content[i].height, Math.ceil(2 * (reach('h') + CLEAR + (n.role === 'store' ? RY : 0))))};
  });
  const single = r => cells.map((p, i) => p.r0 === r && p.r1 === r ? i : -1).filter(i => i >= 0);
  for (let r = 0; r < rows; r++) {
    const row = single(r), h = Math.max(0, ...row.map(i => size[i].h));
    for (const role of new Set(row.map(i => input.nodes[i].role))) {
      const peers = row.filter(i => input.nodes[i].role === role), w = Math.max(...peers.map(i => size[i].w));
      for (const i of peers) size[i] = {w, h};
    }
  }
  // A cell holds its boxes; a row also keeps the text of its wires clear of the next row's in the gutter between.
  const rowH = rb.map((b, r) => Math.max(110, b.size + CLEAR, ...single(r).map(i => size[i].h)));
  const colW = cb.map((b, c) => Math.max(232, b.size + 2 * CLEAR, ...cells.map((p, i) => p.c === c ? size[i].w : 0)));
  const gapW = vv.map(b => b.size + 2 * CLEAR + 24), gapH = hh.map(b => b.size + 2 * CLEAR + 24);
  for (const run of runs) if (run.type === 'straight') {
    const a = cells[run.a], b = cells[run.b];
    if (run.axis === 'h') { const gap = Math.min(a.c, b.c) + 1; gapW[gap] = Math.max(gapW[gap], vv[gap].size + 2 * CLEAR + (vv[gap].lanes.size ? 2 : 1) * (Math.max(...run.wires.map(i => labels[i].w)) + 2 * CLEAR)); }
    else { const gap = Math.min(a.r1, b.r1) + 1; gapH[gap] = Math.max(gapH[gap], hh[gap].size + 2 * CLEAR + (hh[gap].lanes.size ? 2 : 1) * (Math.max(...run.wires.map(i => labels[i].h)) + 2 * CLEAR)); }
  }
  for (const run of runs.filter(r => r.type === 'bent')) for (const p of run.path) if (p.x % 2 && run.home.axis === 'h' && p.y === 2 * run.home.index)
    colW[(p.x - 1) / 2] = Math.max(colW[(p.x - 1) / 2], Math.max(...run.wires.map(i => labels[i].w)) + 2 * CLEAR);
  const titleH = measured.boundary.lines.length * 22;
  gapH[block.r0] = Math.max(gapH[block.r0], 2 * (hh[block.r0].size + 3 * CLEAR + titleH + 40));
  gapH[block.r1 + 1] = Math.max(gapH[block.r1 + 1], 2 * (hh[block.r1 + 1].size + 3 * CLEAR + 24));
  for (const c of [block.c0, block.c1 + 1]) gapW[c] = Math.max(gapW[c], 2 * (vv[c].size + 3 * CLEAR + 24));
  for (const run of runs.filter(r => r.type === 'straight' && r.axis === 'h' && model.inside[r.a] !== model.inside[r.b])) {
    const c = Math.min(cells[run.a].c, cells[run.b].c) + 1;
    gapW[c] = Math.max(gapW[c], 2 * (Math.max(...run.wires.map(i => labels[i].w)) + 2 * CLEAR));
  }
  const positions = (tracks, gaps) => {
    let at = 0; const centers = [], starts = [], gutters = [];
    for (let i = 0; i < gaps.length; i++) { gutters.push(at + gaps[i] / 2); at += gaps[i]; if (i < tracks.length) { starts.push(at); centers.push(at + tracks[i] / 2); at += tracks[i]; } }
    return {centers, starts, gutters};
  };
  const X = positions(colW, gapW), Y = positions(rowH, gapH);
  const portAt = m => (m.axis === 'h' ? Y : X).centers[m.track] + m.off;
  // Boxes sit centred in their cells. A box over several rows reaches only from its first wire to its last, and fills its
  // cell instead when a same-role box shares its rows and it would not stand at least twice as tall (or when that box also spans).
  const box = cells.map((p, i) => {
    const {w, h} = size[i], x = X.centers[p.c] - w / 2;
    if (p.r0 === p.r1) return {x, y: Y.centers[p.r0] - h / 2, w, h};
    const top = Y.starts[p.r0], bottom = Y.starts[p.r1] + rowH[p.r1], margin = CLEAR + (input.nodes[i].role === 'store' ? RY : 0);
    const along = meets[i].filter(m => m.axis === 'h').map(portAt), lo = Math.min(...along) - margin, hi = Math.max(...along) + margin;
    const kin = cells.map((q, j) => j !== i && input.nodes[j].role === input.nodes[i].role && q.r1 >= p.r0 && q.r0 <= p.r1 ? j : -1).filter(j => j >= 0);
    const beside = Math.max(0, ...kin.map(j => cells[j].r0 === cells[j].r1 ? size[j].h : Infinity));
    const height = Math.min(bottom - top, Math.max(h, hi - lo)), y = Math.max(top, Math.min(bottom - height, (lo + hi) / 2 - height / 2));
    return along.length && height >= 2 * beside ? {x, y, w, h: height} : {x, y: top, w, h: bottom - top};
  });
  const lane = (axis, index, run, wire) => {
    const b = (axis === 'h' ? hh : vv)[index], group = b.lanes.get(run.id), base = (axis === 'h' ? Y : X).gutters[index];
    if (!group) return base;
    const at = group.center + group.slots.find(s => s.wire === wire).at;
    const lo = axis === 'h' ? block.r0 : block.c0, hi = axis === 'h' ? block.r1 + 1 : block.c1 + 1;
    const internal = model.inside[run.a] && model.inside[run.b];
    const shift = index === lo ? (internal ? b.size / 2 + CLEAR + (axis === 'h' ? titleH + 24 : 0) : -b.size / 2 - CLEAR) : index === hi ? (internal ? -b.size / 2 - CLEAR : b.size / 2 + CLEAR) : 0;
    return base + at + shift;
  };
  const port = (i, side, at) => {
    const b = box[i], cyl = input.nodes[i].role === 'store', curve = RY * Math.sqrt(Math.max(0, 1 - ((at - b.x - b.w / 2) / (b.w / 2)) ** 2));
    if (side === 'L') return {x: b.x, y: at}; if (side === 'R') return {x: b.x + b.w, y: at};
    return {x: at, y: side === 'T' ? b.y + (cyl ? RY - curve : 0) : b.y + b.h - (cyl ? RY - curve : 0)};
  };
  const routes = new Array(input.edges.length), labelRects = new Array(input.edges.length);
  for (const run of runs) for (const wire of run.wires) {
    let points;
    if (run.type === 'straight') { const [a, b] = [0, 1].map(end => endOf(run, wire, end)); points = [port(run.a, a.side, portAt(a)), port(run.b, b.side, portAt(b))]; }
    else {
      points = run.path.map(p => ({x: p.x % 2 ? X.centers[(p.x - 1) / 2] : lane('v', p.x / 2, run, wire), y: p.y % 2 ? Y.centers[(p.y - 1) / 2] : lane('h', p.y / 2, run, wire)}));
      for (const [k, end] of [[0, 0], [points.length - 1, 1]]) {
        const m = endOf(run, wire, end); if (m.axis === 'h') points[k].y = portAt(m); else points[k].x = portAt(m);
      }
      const a = points[0], b = points.at(-1);
      points.unshift(port(run.a, run.sa, run.sa === 'L' || run.sa === 'R' ? a.y : a.x)); points.push(port(run.b, run.sb, run.sb === 'L' || run.sb === 'R' ? b.y : b.x)); points = simplify(points);
    }
    if (input.edges[wire].from !== input.nodes[run.a].id) points.reverse(); routes[wire] = points;
  }

  const boundary = {id: input.boundary.id, x: X.gutters[block.c0], y: Y.gutters[block.r0], w: X.gutters[block.c1 + 1] - X.gutters[block.c0], h: Y.gutters[block.r1 + 1] - Y.gutters[block.r0]};
  boundary.w = Math.max(boundary.w, Math.ceil(measured.boundary.width) + 40);
  boundary.title = {x: boundary.x + 20, lines: measured.boundary.lines.map((text, k) => ({text, y: boundary.y + 16 + (k + 0.5) * 22 + 0.32 * FONT.boundary}))};
  const badges = box.flatMap((b, i) => marksOf(input.nodes[i], b, measured));
  placeLabels(input, runs, routes, labels, [...box, ...badges], boundary, titleH, labelRects, spend);
  return {box, content, boundary, routes, labels: labelRects};
}
// Text stays on its own lane; solve only its position along that lane's segment.
function placeLabels(input, runs, routes, labels, boxes, boundary, titleH, result, spend) {
  const all = routes.flatMap((ps, wire) => ps.slice(1).map((b, k) => ({a: ps[k], b, wire, h: b.y === ps[k].y, length: Math.abs(b.x - ps[k].x) + Math.abs(b.y - ps[k].y)})));
  const overlap = (a, b, p = 0) => a.x < b.x + b.w + p && b.x < a.x + a.w + p && a.y < b.y + b.h + p && b.y < a.y + a.h + p;
  const borders = [
    {x: boundary.x, y: boundary.y, w: boundary.w, h: titleH + 44},
    {x: boundary.x - 3, y: boundary.y, w: 6, h: boundary.h},
    {x: boundary.x + boundary.w - 3, y: boundary.y, w: 6, h: boundary.h},
    {x: boundary.x, y: boundary.y + boundary.h - 3, w: boundary.w, h: 6},
  ];
  for (const run of runs) for (const wire of run.wires) {
    const lb = labels[wire], sign = run.band.slots.find(s => s.wire === wire).sign;
    const segments = all.filter(s => s.wire === wire).sort((a, b) => Number(b.h) - Number(a.h) || b.length - a.length);
    let picked;
    for (const s of segments) {
      spend(all.length + boxes.length + result.length);
      const at = s.h ? s.a.y + (sign < 0 ? -lb.h - 10 : 10) : s.a.x + (sign < 0 ? -lb.w - 10 : 10);
      const size = s.h ? lb.w : lb.h, crossSize = s.h ? lb.h : lb.w;
      const lo = Math.min(s.h ? s.a.x : s.a.y, s.h ? s.b.x : s.b.y) + 8, hi = Math.max(s.h ? s.a.x : s.a.y, s.h ? s.b.x : s.b.y) - 8;
      let intervals = [[lo, hi - size]];
      const cut = (a, b) => { intervals = intervals.flatMap(([l, r]) => b <= l || a >= r ? [[l, r]] : [[l, Math.min(r, a)], [Math.max(l, b), r]].filter(([x, y]) => x <= y)); };
      for (const b of [...boxes, ...borders, ...result.filter(Boolean)]) {
        const crossLo = s.h ? b.y : b.x, crossHi = crossLo + (s.h ? b.h : b.w);
        if (at < crossHi + 5 && at + crossSize > crossLo - 5) cut((s.h ? b.x : b.y) - size - 6, (s.h ? b.x + b.w : b.y + b.h) + 6);
      }
      for (const t of all) {
        const b = {x: Math.min(t.a.x, t.b.x) - 4, y: Math.min(t.a.y, t.b.y) - 4, w: Math.abs(t.a.x - t.b.x) + 8, h: Math.abs(t.a.y - t.b.y) + 8};
        const crossLo = s.h ? b.y : b.x, crossHi = crossLo + (s.h ? b.h : b.w);
        if (at < crossHi && at + crossSize > crossLo) cut((s.h ? b.x : b.y) - size - 1, (s.h ? b.x + b.w : b.y + b.h) + 1);
      }
      const ideal = (lo + hi - size) / 2;
      const positions = intervals.filter(([l, r]) => l <= r).map(([l, r]) => Math.max(l, Math.min(r, ideal))).sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal));
      if (positions.length) { const p = positions[0]; picked = s.h ? {x: p, y: at, ...lb} : {x: at, y: p, ...lb}; break; }
    }
    if (!picked || boxes.some(b => overlap(picked, b, 2))) throw new LayoutError('관계 문구를 자기 통로에 놓지 못했습니다.', `edges[${wire}].label`);
    result[wire] = picked;
  }
}
function simplify(points) {
  const out = [];
  for (const p of points) {
    if (out.length && out.at(-1).x === p.x && out.at(-1).y === p.y) continue;
    while (out.length > 1 && ((out.at(-2).x === out.at(-1).x && out.at(-1).x === p.x) || (out.at(-2).y === out.at(-1).y && out.at(-1).y === p.y))) out.pop(); out.push(p);
  }
  return out;
}
function scoreCandidate(input, geo, spend) {
  const nodes = new Map(geo.nodes.map(n => [n.id, n]));
  const contains = (r, p) => p.x >= r.x - 0.5 && p.y >= r.y - 0.5 && p.x <= r.x + r.w + 0.5 && p.y <= r.y + r.h + 0.5;
  const rectInside = (r, b) => contains(r, b) && contains(r, {x: b.x + b.w, y: b.y + b.h});
  const segments = geo.edges.map(e => e.points.slice(1).map((b, k) => ({a: e.points[k], b, h: b.y === e.points[k].y})));
  // Wrong pictures (boxes overlap, wires through boxes or out of the boundary) are rejected; reading rules a picture misses only count.
  let wrong = 0, crossings = 0, perimeter = 0, worst = 0, bends = 0;
  // Gap between each connected pair of boxes (a request and its result count once).
  const gaps = new Map();
  const reading = new Map(), miss = (rule, target) => reading.set(`${rule} ${target}`, {rule, target});
  const hull = {x: Math.min(...geo.nodes.map(n => n.x)), y: Math.min(...geo.nodes.map(n => n.y))};
  hull.w = Math.max(...geo.nodes.map(n => n.x + n.w)) - hull.x; hull.h = Math.max(...geo.nodes.map(n => n.y + n.h)) - hull.y;
  const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const badges = geo.nodes.flatMap(n => n.marks.map(k => ({x: k.x - 4, y: k.y - 4, w: k.w + 8, h: k.h + 8})));
  // The marker is a 10x10 triangle, sized 7 in stroke-width units (1.8px), with refX=9.
  const arrowHits = (points, rect) => {
    const end = points.at(-1), prev = points.at(-2);
    const dx = Math.sign(end.x - prev.x), dy = Math.sign(end.y - prev.y);
    const triangle = [
      {x: end.x + 1.26 * dx, y: end.y + 1.26 * dy},
      {x: end.x - 11.34 * dx - 6.3 * dy, y: end.y - 11.34 * dy + 6.3 * dx},
      {x: end.x - 11.34 * dx + 6.3 * dy, y: end.y - 11.34 * dy - 6.3 * dx},
    ];
    const corners = [rect, {x: rect.x + rect.w, y: rect.y}, {x: rect.x + rect.w, y: rect.y + rect.h}, {x: rect.x, y: rect.y + rect.h}];
    const axes = [{x: 1, y: 0}, {x: 0, y: 1}, ...triangle.map((p, i) => ({x: p.y - triangle[(i + 1) % 3].y, y: triangle[(i + 1) % 3].x - p.x}))];
    return axes.every(axis => {
      const project = p => p.x * axis.x + p.y * axis.y;
      const a = triangle.map(project), b = corners.map(project);
      return Math.max(...a) > Math.min(...b) && Math.max(...b) > Math.min(...a);
    });
  };
  const families = new Map();
  input.nodes.forEach(n => {
    spend(input.edges.length);
    const partners = [...new Set(input.edges.flatMap(e => e.from === n.id ? [e.to] : e.to === n.id ? [e.from] : []))].sort().join(',');
    const key = n.role + '|' + partners;
    if (!families.has(key)) families.set(key, []);
    families.get(key).push(nodes.get(n.id));
  });
  for (const family of families.values()) if (family.length > 1) {
    const vertical = Math.abs(family[0].x - family[1].x) < Math.abs(family[0].y - family[1].y);
    if (family.some((n, i) => i && (vertical ? n.y < family[i - 1].y : n.x < family[i - 1].x))) miss('R11', family.map(n => n.id).join(','));
  }
  for (let i = 0; i < geo.nodes.length; i++) for (const b of geo.nodes.slice(i + 1)) {
    spend(); const a = geo.nodes[i];
    if (overlap(a, b)) wrong++;
    const sameRow = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) >= 0.5 * Math.min(a.h, b.h);
    if (a.role === b.role && sameRow && Math.max(a.h, b.h) < 2 * Math.min(a.h, b.h) && (Math.abs(a.y - b.y) > 1 || Math.abs(a.h - b.h) > 1)) miss('R5', `${a.id},${b.id}`);
  }
  for (const [i, e] of geo.edges.entries()) {
    const a = nodes.get(e.from), b = nodes.get(e.to), internal = INSIDE.includes(a.role) && INSIDE.includes(b.role);
    const gap = Math.max(0, b.x - a.x - a.w, a.x - b.x - b.w) + Math.max(0, b.y - a.y - a.h, a.y - b.y - b.h);
    const length = segments[i].reduce((s, p) => s + Math.abs(p.a.x - p.b.x) + Math.abs(p.a.y - p.b.y), 0);
    worst = Math.max(worst, length / Math.max(80, gap)); bends += e.points.length - 2;
    gaps.set([e.from, e.to].sort().join('|'), gap);
    if (e.points.some(p => !contains(hull, p))) perimeter++;
    if (internal && (e.points.some(p => !contains(geo.boundary, p)) || !rectInside(geo.boundary, e.label.box))) wrong++;
    const need = e.pair === undefined ? 20 : 40;
    const xOverlap = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), yOverlap = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    const band = yOverlap >= need && xOverlap <= 0 ? {x: Math.min(a.x + a.w, b.x + b.w), y: Math.max(a.y, b.y), w: -xOverlap, h: yOverlap} : xOverlap >= need && yOverlap <= 0 ? {x: Math.max(a.x, b.x), y: Math.min(a.y + a.h, b.y + b.h), w: xOverlap, h: -yOverlap} : null;
    spend(geo.nodes.length);
    if (e.points.length > 2 && band && !geo.nodes.some(n => n !== a && n !== b && overlap(n, band))) miss('R1', `edges[${i}]`);
    for (const s of segments[i]) {
      spend(geo.nodes.length);
      if (badges.some(b => overlap(b, {x: Math.min(s.a.x, s.b.x), y: Math.min(s.a.y, s.b.y), w: Math.abs(s.a.x - s.b.x), h: Math.abs(s.a.y - s.b.y)}))) wrong++;
      if (e.points.length > 2 && Math.abs(s.a.x - s.b.x) + Math.abs(s.a.y - s.b.y) < 30) miss('R10', `edges[${i}]`);
      for (const n of geo.nodes) {
        if (n === a || n === b) continue;
        if (s.h ? s.a.y > n.y + 1 && s.a.y < n.y + n.h - 1 && Math.max(s.a.x, s.b.x) > n.x + 1 && Math.min(s.a.x, s.b.x) < n.x + n.w - 1 : s.a.x > n.x + 1 && s.a.x < n.x + n.w - 1 && Math.max(s.a.y, s.b.y) > n.y + 1 && Math.min(s.a.y, s.b.y) < n.y + n.h - 1) wrong++;
      }
    }
    if (badges.some(b => arrowHits(e.points, b))) wrong++;
    for (let j = i + 1; j < geo.edges.length; j++) {
      const hits = new Set();
      for (const s of segments[i]) for (const t of segments[j]) {
        spend(); if (s.h === t.h) continue;
        const h = s.h ? s : t, v = s.h ? t : s, x = v.a.x, y = h.a.y;
        if (Math.min(h.a.x, h.b.x) < x && x < Math.max(h.a.x, h.b.x) && Math.min(v.a.y, v.b.y) < y && y < Math.max(v.a.y, v.b.y)) hits.add(`${x},${y}`);
      }
      crossings += hits.size;
    }
  }
  const ratio = Math.max(geo.width / geo.height, geo.height / geo.width) <= 2.5 ? 0 : 1;
  return {score: [wrong, crossings, perimeter, +worst.toFixed(2), Math.max(0, ...gaps.values()), ratio, reading.size, [...gaps.values()].reduce((s, g) => s + g, 0), bends, geo.scoreArea], reading: [...reading.values()]};
}

// Placement search. Greedy placement never looks back, so each finished grid is improved by moving one box to an empty cell
// or swapping two boxes, as long as a proxy computed from grid coordinates alone shrinks. Only the grids it ends on go
// through the full route, size, text and score steps. The proxy follows the user's order for what a grid can tell:
// wires that cannot run straight, the farthest and the total distance between connected boxes (estimated in pixels from
// box sizes), proportions beyond 2.5, area. `crossFirst` puts centre-line crossings in front.
// GUTTER: typical gap between neighbouring columns and rows. Search quota in work units for one call: the hardest inputs finish
// in about 31M units (0.5 s here), 15M already cuts the five big drawings' crossings only from 133 to 82 instead of 71.
// Crossing-first climbs cost about 8 times more, so only the two best starting grids get one.
const GUTTER = {w: 250, h: 120};
const SEARCH_LIMIT = 60000000, CROSS_STARTS = 2;
function improve(model, content, start, crossFirst, budget) {
  const {links, inside} = model, n = start.length, m = links.length, wires = links.map(l => l.wires.length);
  let C = start.map(p => p.c), R0 = start.map(p => p.r0), R1 = start.map(p => p.r1), changed = false;
  const unit = i => R0[i] === R1[i];
  const cc = new Array(n), rr0 = new Array(n), rr1 = new Array(n), occupant = new Map();
  // Key of the arrangement in C/R0/R1 (empty rows and columns do not count), or null when an outside box would sit inside the block.
  const measure = () => {
    let c0 = Infinity, c1 = -Infinity, r0 = Infinity, r1 = -Infinity;
    for (let i = 0; i < n; i++) if (inside[i]) { c0 = Math.min(c0, C[i]); c1 = Math.max(c1, C[i]); r0 = Math.min(r0, R0[i]); r1 = Math.max(r1, R1[i]); }
    for (let i = 0; i < n; i++) if (!inside[i] && !(C[i] < c0 || C[i] > c1 || R0[i] > r1 || R1[i] < r0)) return null;
    const cols = [...new Set(C)].sort((a, b) => a - b), rows = [...new Set(R0)].sort((a, b) => a - b);
    for (let i = 0; i < n; i++) { cc[i] = cols.indexOf(C[i]); rr0[i] = rows.indexOf(R0[i]); rr1[i] = rows.filter(r => r <= R1[i]).length - 1; }
    occupant.clear();
    for (let i = 0; i < n; i++) for (let r = rr0[i]; r <= rr1[i]; r++) { const k = cc[i] * n + r; if (!occupant.has(k)) occupant.set(k, i); }
    const free = (c, r) => !occupant.has(c * n + r);
    const blockTop = Math.min(...rr0.filter((_, i) => inside[i]));
    let bent = 0;
    links.forEach((l, k) => {
      const a = l.a, b = l.b;
      let straight = false;
      const lo = Math.max(rr0[a], rr0[b]), hi = Math.min(rr1[a], rr1[b]);
      if (cc[a] !== cc[b] && lo <= hi) for (let r = lo; r <= hi && !straight; r++) {
        straight = true;
        for (let c = Math.min(cc[a], cc[b]) + 1; c < Math.max(cc[a], cc[b]); c++) if (!free(c, r)) { straight = false; break; }
      }
      if (cc[a] === cc[b] && !(inside[a] !== inside[b] && (inside[a] ? rr1[b] : rr1[a]) < blockTop)) {
        straight = true;
        for (let r = Math.min(rr1[a], rr1[b]) + 1; r < Math.max(rr0[a], rr0[b]); r++) if (!free(cc[a], r)) { straight = false; break; }
      }
      if (!straight) bent += wires[k];
    });
    // Pixel positions of the compact grid: column widths and row heights from box content, constant gutters.
    const nc = cols.length, nr = rows.length, W = new Array(nc).fill(232), H = new Array(nr).fill(120);
    for (let i = 0; i < n; i++) { W[cc[i]] = Math.max(W[cc[i]], content[i].width); if (rr0[i] === rr1[i]) H[rr0[i]] = Math.max(H[rr0[i]], content[i].height); }
    const X = [], Y = []; let width = 0, height = 0;
    for (const w of W) { X.push(width); width += w + GUTTER.w; }
    for (const h of H) { Y.push(height); height += h + GUTTER.h; }
    width -= GUTTER.w; height -= GUTTER.h;
    let far = 0, total = 0;
    for (const l of links) {
      const a = l.a, b = l.b;
      const gap = Math.max(0, X[cc[b]] - X[cc[a]] - W[cc[a]], X[cc[a]] - X[cc[b]] - W[cc[b]]) + Math.max(0, Y[rr0[b]] - Y[rr1[a]] - H[rr1[a]], Y[rr0[a]] - Y[rr1[b]] - H[rr1[b]]);
      far = Math.max(far, gap); total += gap;
    }
    const excess = Math.round(Math.max(0, Math.max(width / height, height / width) - 2.5) * 100) / 100;
    const key = [bent, far, total, excess, width * height];
    if (crossFirst) {
      // Centre lines of connected pairs that share no box, crossing or touching.
      const at = (p, q) => ({x: cc[p], y: Math.max(rr0[p], Math.min(rr1[p], (rr0[q] + rr1[q]) / 2))});
      const segs = links.map(l => [at(l.a, l.b), at(l.b, l.a)]);
      const side = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
      const on = (p, q, r) => side(p, q, r) === 0 && r.x >= Math.min(p.x, q.x) && r.x <= Math.max(p.x, q.x) && r.y >= Math.min(p.y, q.y) && r.y <= Math.max(p.y, q.y);
      let cross = 0;
      for (let k = 0; k < m; k++) for (let j = k + 1; j < m; j++) {
        const u = links[k], v = links[j];
        if (u.a === v.a || u.a === v.b || u.b === v.a || u.b === v.b) continue;
        const [p, q] = segs[k], [r, t] = segs[j];
        if ((side(p, q, r) !== side(p, q, t) && side(r, t, p) !== side(r, t, q)) || on(p, q, r) || on(p, q, t) || on(r, t, p) || on(r, t, q)) cross += Math.min(wires[k], wires[j]);
      }
      key.unshift(cross);
    }
    return key;
  };
  const cost = n + 2 * m + (crossFirst ? m * m / 2 : 0);
  const less = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };
  // Moves a box to (c, r) or swaps two boxes, measures, then puts everything back.
  const trial = (i, j, c, r) => {
    if (budget.left < cost) { budget.left = -1; return undefined; }
    budget.left -= cost;
    const keep = [C[i], R0[i], R1[i]], other = j === undefined ? null : [C[j], R0[j], R1[j]];
    if (j === undefined) { C[i] = c; R0[i] = R1[i] = r; } else { [C[i], R0[i], R1[i]] = other; [C[j], R0[j], R1[j]] = keep; }
    const key = measure();
    [C[i], R0[i], R1[i]] = keep; if (other) [C[j], R0[j], R1[j]] = other;
    return key;
  };
  let best = measure();
  if (!best) return null;
  for (;;) {
    let pick = null;
    const empty = (c, r, i) => { for (let j = 0; j < n; j++) if (j !== i && C[j] === c && R0[j] <= r && R1[j] >= r) return false; return true; };
    const c0 = Math.min(...C) - 1, c1 = Math.max(...C) + 1, r0 = Math.min(...R0) - 1, r1 = Math.max(...R1) + 1;
    for (let i = 0; i < n && budget.left >= 0; i++) {
      if (!unit(i)) continue;
      for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) {
        if ((C[i] === c && R0[i] === r) || !empty(c, r, i)) continue;
        const key = trial(i, undefined, c, r);
        if (key && less(key, pick ? pick.key : best)) pick = {key, i, c, r};
      }
      for (let j = i + 1; j < n; j++) {
        if (!unit(j)) continue;
        const key = trial(i, j);
        if (key && less(key, pick ? pick.key : best)) pick = {key, i, j};
      }
    }
    if (!pick) break;
    if (pick.j === undefined) { C[pick.i] = pick.c; R0[pick.i] = R1[pick.i] = pick.r; }
    else { const t = [C[pick.i], R0[pick.i], R1[pick.i]]; [C[pick.i], R0[pick.i], R1[pick.i]] = [C[pick.j], R0[pick.j], R1[pick.j]]; [C[pick.j], R0[pick.j], R1[pick.j]] = t; }
    measure(); C = cc.slice(); R0 = rr0.slice(); R1 = rr1.slice(); best = pick.key; changed = true;
    if (budget.left < 0) break;
  }
  return changed ? C.map((c, i) => ({c, r0: R0[i], r1: R1[i]})) : null;
}

export function layoutCandidates(input, measured) {
  let work = 0;
  const spend = (count = 1) => { work += count; if (work > WORK_LIMIT) throw new LayoutError('배치 계산량 한도를 넘었습니다.', 'nodes/edges', 'LIMIT_EXCEEDED'); };
  const model = normalize(input, spend), content = boxContent(input, measured), candidates = [];
  const headings = [['side', 'side'], ['side', 'down'], ['side', 'up'], ['side', 'fold'], ['down', 'side'], ['up', 'side'], ['down', 'down'], ['up', 'up']].slice(0, input.nodes.length < 4 ? 2 : input.nodes.length < 8 ? 4 : 8);
  // Full calculation of one placement: routes, sizes, text, score. Only pictures with nothing wrong become candidates.
  const finish = (grid, policy, order) => {
    const runs = topology(model, grid, spend);
    const geo = compose(input, measured, dimensions(input, model, grid, runs, measured, content, spend));
    if (geo.width > 100000 || geo.height > 100000) throw new LayoutError('문구와 관계가 너무 커서 그림을 배치할 수 없습니다.', 'nodes/edges', 'LIMIT_EXCEEDED');
    const {score, reading} = scoreCandidate(input, geo, spend);
    if (score[0] === 0) candidates.push({geo, policy, score, order, grid, reading});
  };
  let order = 0;
  for (const outside of ['left', 'split']) for (const [root, direction] of headings) {
    const policy = {outside, root, direction}, index = order++;
    try { finish(place(input, model, spend, policy), policy, index); }
    catch (error) {
      if (!(error instanceof LayoutError) || error.layoutCode === 'LIMIT_EXCEEDED') throw error;
    }
  }
  // Each distinct greedy grid, best first, is improved (the best two also crossing-first). The quota is shared and ends the search quietly.
  const budget = {left: SEARCH_LIMIT}, seen = new Set(), key = grid => grid.cells.map(p => `${p.c},${p.r0},${p.r1}`).join(';');
  const starts = [...candidates].sort((a, b) => compare(a.score, b.score) || a.order - b.order).filter(c => !seen.has(key(c.grid)) && seen.add(key(c.grid)));
  try {
    for (const [k, start] of starts.entries()) for (const crossFirst of [false, true]) {
      if (budget.left < 0) break;
      if (crossFirst && k >= CROSS_STARTS) continue;
      const cells = improve(model, content, start.grid.cells, crossFirst, budget);
      if (!cells) continue;
      const grid = settle(input, model, cells, spend);
      if (seen.has(key(grid))) continue;
      seen.add(key(grid));
      try { finish(grid, {...start.policy, improved: true}, order++); }
      catch (error) { if (!(error instanceof LayoutError)) throw error; if (error.layoutCode === 'LIMIT_EXCEEDED') throw error; }
    }
  } catch (error) {
    // The quota for improved candidates is not a failure: keep what the greedy placements already gave.
    if (!(error instanceof LayoutError) || error.layoutCode !== 'LIMIT_EXCEEDED') throw error;
  }
  candidates.sort((a, b) => compare(a.score, b.score) || a.order - b.order);
  if (!candidates.length) throw new LayoutError('보장 규칙을 지키는 배치 후보가 없습니다.', 'nodes/edges');
  return {candidates, work: {used: work, limit: WORK_LIMIT}};
}

function compose(input, measured, parts) {
  const {box, content, boundary, routes, labels} = parts;
  // content bounds before the legend
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x1, y1, x2, y2) => { minX = Math.min(minX, x1); minY = Math.min(minY, y1); maxX = Math.max(maxX, x2); maxY = Math.max(maxY, y2); };
  for (const b of box) grow(b.x, b.y, b.x + b.w, b.y + b.h);
  grow(boundary.x, boundary.y, boundary.x + boundary.w, boundary.y + boundary.h);
  for (const pts of routes) for (const p of pts) grow(p.x, p.y, p.x, p.y);
  for (const l of labels) grow(l.x, l.y, l.x + l.w, l.y + l.h);
  const legend = measured.legend.map(({kind, text, width}) => {
    const badge = kind === 'undecided' ? measured.pill : kind.startsWith('change-') ? measured.badges[kind.slice(7)] : 0;
    return {kind, text, badge, width: kind === 'core' ? measured.coreWidth + 18 : badge ? badge + 8 + Math.ceil(width) : 38 + Math.ceil(width)};
  });
  const dx = 30 - minX, dy = 30 - minY, width = Math.ceil(maxX + dx + 30), height = Math.ceil(maxY + dy + 30);
  const mv = p => ({x: p.x + dx, y: p.y + dy});
  return {
    width, height,
    boundary: {id: boundary.id, x: boundary.x + dx, y: boundary.y + dy, w: boundary.w, h: boundary.h,
      title: {x: boundary.title.x + dx, lines: boundary.title.lines.map(l => ({text: l.text, y: l.y + dy}))}},
    nodes: input.nodes.map((n, i) => ({
      id: n.id, role: n.role, core: n.core === true, ...(n.change ? {change: n.change} : {}), x: box[i].x + dx, y: box[i].y + dy, w: box[i].w, h: box[i].h, cylinder: n.role === 'store', ry: 14,
      marks: marksOf(n, box[i], measured).map(k => ({...k, x: k.x + dx, y: k.y + dy})),
      texts: content[i].texts.map(t => ({...t, lines: t.lines.map(l => ({text: l.text, y: l.y + (box[i].h - content[i].height) / 2 + box[i].y + dy}))})),
      fill: n.role === 'person' || n.role === 'external' ? COLOR.tint : ROLE.paper,
    })),
    edges: input.edges.map((e, i) => {
      const m = measured.labels[i], box2 = labels[i], removed = e.change === 'removed', pill = m.pillPart > 0;
      // [미정 pill] label [change badge] stand in one bundle on the first row (24px tall with a pill); the technology and the
      // reason lines are centred under it. The rows after the first sit 20px apart.
      const cx = box2.x + dx + box2.w / 2, left = cx - m.bundle / 2, textX = left + m.pillPart + m.labelWidth / 2;
      const rowY = (k, size) => box2.y + dy + (pill ? (k === 0 ? 12 : 18 + k * LABEL_LINE) : (k + 0.5) * LABEL_LINE) + 0.32 * size;
      const main = m.lines.map((text, k) => ({text, size: FONT.label, fill: removed ? COLOR.muted : COLOR.ink, x: textX, y: rowY(k, FONT.label)}));
      const tech = m.tech.map((text, k) => ({text, size: FONT.tech, fill: COLOR.muted, x: cx, y: rowY(m.lines.length + k, FONT.tech)}));
      const why = m.whyLines.map((text, k) => ({text, size: FONT.tech, fill: UND_INK, x: cx, y: rowY(m.lines.length + m.tech.length + k, FONT.tech)}));
      return {
        from: e.from, to: e.to, kind: e.kind, pair: e.pair, ...(e.change ? {change: e.change} : {}), points: routes[i].map(mv),
        label: {x: cx, box: {x: box2.x + dx, y: box2.y + dy, w: box2.w, h: box2.h}, lines: [...main, ...tech], why,
          ...(pill ? {pill: {kind: 'undecided', x: left, y: box2.y + dy, w: measured.pill, h: 24}} : {}),
          ...(e.change ? {badge: {kind: 'change', change: e.change, x: left + m.pillPart + m.labelWidth + 8, y: box2.y + dy, w: measured.badges[e.change], h: 24}} : {})},
      };
    }),
    legend,
    scoreArea: width * height,
    coreWidth: measured.coreWidth + 18,
    pill: measured.pill,
    colors,
  };
}
