// Measures the reading rules R1-R11 on a saved C4 SVG, independent of the engine's own scores.
// Usage: node scripts/c4-rules.mjs <svg> [input.json] [--json]
// Geometry comes from the rendered SVG (Chrome getBBox); roles, pairs and input order come from the input file.
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import cdp from '../../scripts/cdp.cjs';

// Thresholds are provisional until the user calibrates them on judged pictures (layer 6).
export const LIMITS = {pairGap: 60, minSeparation: 20, parallelOverlap: 40, minSegment: 30, labelRatio: 1.5, emptyRatio: 1.35, sizeTolerance: 1,
  detourRatio: 3, detourFloor: 80, passBy: 120, boxPadding: 40, wirePitch: 40, spanFactor: 2, farGap: 300};
const INSIDE = ['app', 'store', 'system'];

async function extract(svgPath) {
  const executablePath = process.env.CHROME_PATH || cdp.findChrome() || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const browser = await cdp.launch({executablePath});
  try {
    const page = await browser.newPage();
    await page.goto(pathToFileURL(svgPath).href);
    return await page.evaluate(async () => {
      await document.fonts.ready;
      const svg = document.documentElement;
      const box = e => { const b = e.getBBox(); return {x: b.x, y: b.y, w: b.width, h: b.height}; };
      const shape = g => g.querySelector('rect,path');
      const union = els => {
        const bs = els.map(box); if (!bs.length) return null;
        const x = Math.min(...bs.map(b => b.x)), y = Math.min(...bs.map(b => b.y));
        return {x, y, w: Math.max(...bs.map(b => b.x + b.w)) - x, h: Math.max(...bs.map(b => b.y + b.h)) - y};
      };
      const nodes = [...svg.querySelectorAll('[data-node-id]')].map(g => ({id: g.dataset.nodeId, box: box(g), shape: box(shape(g)), content: union([...g.querySelectorAll('text')])}));
      const edges = [...svg.querySelectorAll('path[data-edge-index]')].map(p => ({
        index: Number(p.dataset.edgeIndex), from: p.dataset.from, to: p.dataset.to, kind: p.dataset.kind || null, pair: p.dataset.pair ?? null,
        points: [...p.getAttribute('d').matchAll(/[ML]\s*(-?[\d.]+)[ ,]+(-?[\d.]+)/g)].map(m => ({x: +m[1], y: +m[2]})),
      }));
      const byIndex = {};
      for (const t of svg.querySelectorAll('[data-edge-label-index]')) (byIndex[t.dataset.edgeLabelIndex] ||= []).push(t);
      const labels = Object.fromEntries(Object.entries(byIndex).map(([i, els]) => [i, union(els)]));
      const b = svg.querySelector('rect[data-boundary-id]');
      return {width: svg.viewBox.baseVal.width, height: svg.viewBox.baseVal.height, nodes, edges, labels, boundary: b && box(b)};
    });
  } finally { await browser.close(); }
}

const segs = pts => pts.slice(1).map((p, i) => ({a: pts[i], b: p, h: pts[i].y === p.y, len: Math.abs(p.x - pts[i].x) + Math.abs(p.y - pts[i].y)})).filter(s => s.len > 0);
const length = pts => segs(pts).reduce((s, x) => s + x.len, 0);
const range = (s, axis) => axis === 'x' ? [Math.min(s.a.x, s.b.x), Math.max(s.a.x, s.b.x)] : [Math.min(s.a.y, s.b.y), Math.max(s.a.y, s.b.y)];
const overlap1 = ([a, b], [c, d]) => Math.max(0, Math.min(b, d) - Math.max(a, c));
const inside = (p, r, pad = 0) => p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;
const rectsOverlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
function segRectDist(s, r) {
  const [x1, x2] = range(s, 'x'), [y1, y2] = range(s, 'y');
  const dx = Math.max(0, r.x - x2, x1 - (r.x + r.w)), dy = Math.max(0, r.y - y2, y1 - (r.y + r.h));
  return Math.hypot(dx, dy);
}
function pointPolyDist(p, pts) {
  return Math.min(...segs(pts).map(s => segRectDist({a: p, b: p}, {x: Math.min(s.a.x, s.b.x), y: Math.min(s.a.y, s.b.y), w: Math.abs(s.b.x - s.a.x), h: Math.abs(s.b.y - s.a.y)})));
}

// Pairs: explicit data-pair when present, otherwise the first opposite edge between the same two boxes (marked inferred).
function pairsOf(edges, input) {
  const out = [], used = new Set();
  const explicit = edges.some(e => e.pair !== null);
  if (explicit) {
    const by = new Map();
    for (const e of edges) if (e.pair !== null) by.set(e.pair, [...(by.get(e.pair) || []), e]);
    for (const list of by.values()) if (list.length === 2) {
      const req = list.find(e => e.kind === 'request') || list[0];
      out.push({request: req, result: list.find(e => e !== req), inferred: false});
    }
    return out;
  }
  for (const e of edges) {
    if (used.has(e.index)) continue;
    const o = edges.find(f => !used.has(f.index) && f !== e && f.from === e.to && f.to === e.from);
    if (!o) continue;
    used.add(e.index); used.add(o.index);
    out.push({request: e, result: o, inferred: true});
  }
  return out;
}

export function evaluate(g, input = null, L = LIMITS) {
  const node = id => g.nodes.find(n => n.id === id);
  const role = id => input?.nodes.find(n => n.id === id)?.role;
  const pairs = pairsOf(g.edges, input);
  const pairOf = e => pairs.find(p => p.request === e || p.result === e);
  const r = {};

  // R1: two facing boxes with nothing between them -> every wire between them is straight.
  const facing = (a, b, need) => {
    const ya = [a.shape.y, a.shape.y + a.shape.h], yb = [b.shape.y, b.shape.y + b.shape.h];
    const xa = [a.shape.x, a.shape.x + a.shape.w], xb = [b.shape.x, b.shape.x + b.shape.w];
    const between = (band) => g.nodes.some(n => n !== a && n !== b && rectsOverlap(n.shape, band));
    if (overlap1(ya, yb) >= need && overlap1(xa, xb) === 0) {
      const lo = Math.max(ya[0], yb[0]), hi = Math.min(ya[1], yb[1]), l = Math.min(xa[1], xb[1]), rr = Math.max(xa[0], xb[0]);
      return !between({x: l, y: lo, w: rr - l, h: hi - lo});
    }
    if (overlap1(xa, xb) >= need && overlap1(ya, yb) === 0) {
      const lo = Math.max(xa[0], xb[0]), hi = Math.min(xa[1], xb[1]), t = Math.min(ya[1], yb[1]), bb = Math.max(ya[0], yb[0]);
      return !between({x: lo, y: t, w: hi - lo, h: bb - t});
    }
    return false;
  };
  r.R1 = g.edges.filter(e => facing(node(e.from), node(e.to), pairOf(e) ? 2 * L.minSeparation : L.minSeparation) && e.points.length !== 2)
    .map(e => ({edge: e.index, why: `마주 보는 ${e.from}–${e.to} 사이 선에 꺾임 ${e.points.length - 2}개`}));

  // R2: pair wires stay together and the request runs above (horizontal) / left (vertical).
  r.R2 = [];
  for (const p of pairs) {
    const far = Math.max(...p.request.points.map(q => pointPolyDist(q, p.result.points)), ...p.result.points.map(q => pointPolyDist(q, p.request.points)));
    if (far > L.pairGap) r.R2.push({edge: p.request.index, why: `짝이 최대 ${Math.round(far)}px 벌어짐`});
    // A pair must never cross itself. Which wire runs inside may flip at a bend; crossing is what misleads.
    const cross = segs(p.request.points).reduce((n, u) => n + segs(p.result.points).filter(v => u.h !== v.h &&
      (u.h ? v.a.x > Math.min(u.a.x, u.b.x) && v.a.x < Math.max(u.a.x, u.b.x) && u.a.y > Math.min(v.a.y, v.b.y) && u.a.y < Math.max(v.a.y, v.b.y)
        : u.a.x > Math.min(v.a.x, v.b.x) && u.a.x < Math.max(v.a.x, v.b.x) && v.a.y > Math.min(u.a.y, u.b.y) && v.a.y < Math.max(u.a.y, u.b.y))).length, 0);
    if (cross) r.R2.push({edge: p.request.index, why: `요청선과 결과선이 ${cross}번 교차`});
    if (p.inferred) continue;
    const s = segs(p.request.points).sort((x, y) => y.len - x.len)[0];
    const t = s && segs(p.result.points).filter(u => u.h === s.h && overlap1(range(u, s.h ? 'x' : 'y'), range(s, s.h ? 'x' : 'y')) > 0).sort((x, y) => y.len - x.len)[0];
    if (s && t && (s.h ? s.a.y > t.a.y : s.a.x > t.a.x)) r.R2.push({edge: p.request.index, why: s.h ? '요청선이 결과선 아래' : '요청선이 결과선 오른쪽'});
  }

  // R3: no wire crosses an unrelated box or runs outside the hull of all boxes; report worst detour.
  const hull = g.nodes.reduce((h, n) => h ? {x: Math.min(h.x, n.shape.x), y: Math.min(h.y, n.shape.y), w: Math.max(h.x + h.w, n.shape.x + n.shape.w) - Math.min(h.x, n.shape.x), h: Math.max(h.y + h.h, n.shape.y + n.shape.h) - Math.min(h.y, n.shape.y)} : {...n.shape}, null);
  r.R3 = []; let worst = 0;
  // Placement: directly connected boxes sit near each other. A straight wire between far boxes has detour 1,
  // so distance is judged separately. Gutter widths are shared by every wire in them, so a pair's own labels do
  // not set its floor; the floor is "the next cell over". A pair is far when, along the axis that separates them,
  // the gap could hold one more cell: the drawing's smallest box on that axis plus its smallest gap on each side.
  const gapOf = e => { const a = node(e.from).shape, b = node(e.to).shape;
    return {dx: Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w)), dy: Math.max(0, b.y - (a.y + a.h), a.y - (b.y + b.h))}; };
  const least = xs => xs.length ? Math.min(...xs) : Infinity;
  const ds = g.edges.map(gapOf);
  // Smallest gap between any two boxes side by side (or one above the other), connected or not.
  const sideGaps = [], stackGaps = [];
  for (const [i, p] of g.nodes.entries()) for (const q of g.nodes.slice(i + 1)) {
    const a = p.shape, b = q.shape, d = gapOf({from: p.id, to: q.id});
    if (d.dx > 0 && !d.dy && a.y < b.y + b.h && b.y < a.y + a.h) sideGaps.push(d.dx);
    if (d.dy > 0 && !d.dx && a.x < b.x + b.w && b.x < a.x + a.w) stackGaps.push(d.dy);
  }
  const cell = {x: least(g.nodes.map(n => n.shape.w)) + 2 * least(sideGaps), y: least(g.nodes.map(n => n.shape.h)) + 2 * least(stackGaps)};
  const seenPair = new Set();
  g.edges.forEach((e, i) => { const key = [e.from, e.to].sort().join('|'); if (seenPair.has(key)) return; seenPair.add(key);
    const {dx, dy} = ds[i];
    // A box between them that is connected to both is the middle of a chain drawn in a line (unavoidable when
    // four boxes are all connected), not wasted room, as long as only that one cell is skipped.
    const a = node(e.from).shape, b = node(e.to).shape, linked = (p, q) => g.edges.some(f => f.from === p && f.to === q || f.from === q && f.to === p);
    const middle = g.nodes.some(n => n.id !== e.from && n.id !== e.to && linked(n.id, e.from) && linked(n.id, e.to) &&
      (dy && !dx ? n.shape.y >= Math.min(a.y + a.h, b.y + b.h) && n.shape.y + n.shape.h <= Math.max(a.y, b.y) && dy <= 2 * cell.y
          && overlap1([n.shape.x, n.shape.x + n.shape.w], [Math.max(a.x, b.x), Math.min(a.x + a.w, b.x + b.w)]) > 0
        : dx && !dy ? n.shape.x >= Math.min(a.x + a.w, b.x + b.w) && n.shape.x + n.shape.w <= Math.max(a.x, b.x) && dx <= 2 * cell.x
          && overlap1([n.shape.y, n.shape.y + n.shape.h], [Math.max(a.y, b.y), Math.min(a.y + a.h, b.y + b.h)]) > 0 : false));
    if (!middle && dx + dy > L.farGap && (dx > cell.x || dy > cell.y))
      r.R3.push({edge: e.index, why: `연결된 ${e.from}–${e.to}가 ${Math.round(dx + dy)}px 떨어짐(사이에 칸 하나가 더 들어감: 가로 ${Math.round(cell.x)}, 세로 ${Math.round(cell.y)}px)`}); });
  for (const e of g.edges) {
    for (const n of g.nodes) if (n.id !== e.from && n.id !== e.to && segs(e.points).some(s => segRectDist(s, {x: n.shape.x + 1, y: n.shape.y + 1, w: n.shape.w - 2, h: n.shape.h - 2}) === 0))
      r.R3.push({edge: e.index, why: `관계없는 상자 ${n.id}를 지나감`});
    if (e.points.some(q => !inside(q, hull, 1))) r.R3.push({edge: e.index, why: '모든 상자 바깥 둘레로 돎'});
    const a = node(e.from).shape, b = node(e.to).shape;
    const gap = Math.max(0, b.x - (a.x + a.w), a.x - (b.x + b.w)) + Math.max(0, b.y - (a.y + a.h), a.y - (b.y + b.h));
    const detour = length(e.points) / Math.max(gap, L.detourFloor);
    worst = Math.max(worst, detour);
    if (detour > L.detourRatio) r.R3.push({edge: e.index, why: `두 상자 사이 거리의 ${detour.toFixed(1)}배를 돌아감`});
    // Placement: a direct relation whose wire runs alongside several unrelated boxes means the partners sit far apart.
    const passed = g.nodes.filter(n => n.id !== e.from && n.id !== e.to && segs(e.points).some(s => {
      const along = overlap1(range(s, s.h ? 'x' : 'y'), s.h ? [n.shape.x, n.shape.x + n.shape.w] : [n.shape.y, n.shape.y + n.shape.h]);
      return along >= 0.5 * (s.h ? n.shape.w : n.shape.h) && segRectDist(s, n.shape) < L.passBy;
    }));
    if (passed.length >= 2) r.R3.push({edge: e.index, why: `관계없는 상자 ${passed.length}개(${passed.map(n => n.id).join(', ')}) 옆을 지나감`});
  }

  // R4: a box grows only as far as its content, the wires on each side and same-row matching need; size never marks importance.
  // Needed height = max(content + padding, wire ends on the busier left/right side x pitch); width likewise with top/bottom ends.
  const ends = n => {
    const c = {L: 0, R: 0, T: 0, B: 0};
    for (const e of g.edges) for (const p of [e.points[0], e.points[e.points.length - 1]]) {
      const s = n.shape;
      if (!inside(p, s, 2)) continue;
      const d = {L: Math.abs(p.x - s.x), R: Math.abs(p.x - s.x - s.w), T: Math.abs(p.y - s.y), B: Math.abs(p.y - s.y - s.h)};
      c[Object.keys(d).sort((a, b) => d[a] - d[b])[0]]++;
    }
    return c;
  };
  const need = n => {
    const c = ends(n), content = n.content || {w: 0, h: 0};
    return {h: Math.max(content.h + L.boxPadding, Math.max(c.L, c.R) * L.wirePitch + 28), w: Math.max(content.w + L.boxPadding, Math.max(c.T, c.B) * L.wirePitch + 28)};
  };
  const rowMates = n => g.nodes.filter(m => m !== n && role(m.id) === role(n.id) &&
    overlap1([m.shape.y, m.shape.y + m.shape.h], [n.shape.y, n.shape.y + n.shape.h]) >= 0.5 * Math.min(m.shape.h, n.shape.h));
  r.R4 = [];
  for (const n of g.nodes) {
    const k = need(n), mates = input ? rowMates(n).map(need) : [];
    const h = Math.max(k.h, ...mates.map(m => m.h)), w = Math.max(k.w, ...mates.map(m => m.w));
    if (n.shape.h > h * L.emptyRatio) r.R4.push({node: n.id, why: `필요한 높이보다 큼(${Math.round(n.shape.h)} / 필요 ${Math.round(h)})`});
    if (n.shape.w > w * L.emptyRatio) r.R4.push({node: n.id, why: `필요한 폭보다 큼(${Math.round(n.shape.w)} / 필요 ${Math.round(w)})`});
  }

  // R5: same role in the same row share height and top edge. Only a box that really spans several rows is exempt
  // (judged as at least twice the height of the smallest same-role box it overlaps); being core is never an exemption.
  r.R5 = [];
  if (input) for (const a of g.nodes) for (const b of g.nodes) {
    if (a.id >= b.id || role(a.id) !== role(b.id)) continue;
    const ov = overlap1([a.shape.y, a.shape.y + a.shape.h], [b.shape.y, b.shape.y + b.shape.h]);
    if (ov < 0.5 * Math.min(a.shape.h, b.shape.h)) continue;
    if (Math.max(a.shape.h, b.shape.h) >= L.spanFactor * Math.min(a.shape.h, b.shape.h)) continue;
    if (Math.abs(a.shape.h - b.shape.h) > L.sizeTolerance || Math.abs(a.shape.y - b.shape.y) > L.sizeTolerance)
      r.R5.push({node: `${a.id},${b.id}`, why: `같은 줄 같은 역할인데 높이 ${Math.round(a.shape.h)}/${Math.round(b.shape.h)}, 윗변 ${Math.round(a.shape.y)}/${Math.round(b.shape.y)}`});
  }

  // R6: record only (threshold decided by the user later).
  r.R6 = {width: g.width, height: g.height, ratio: +(g.width / g.height).toFixed(2), worstDetour: +worst.toFixed(2)};

  // R7: wires of different relations (not a pair) do not run close and parallel; nor along box sides or the boundary.
  r.R7 = [];
  const same = (e, f) => { const p = pairOf(e); return p && (p.request === f || p.result === f); };
  for (let i = 0; i < g.edges.length; i++) for (let j = i + 1; j < g.edges.length; j++) {
    const e = g.edges[i], f = g.edges[j];
    if (same(e, f)) continue;
    for (const s of segs(e.points)) for (const t of segs(f.points)) {
      if (s.h !== t.h) continue;
      const ov = overlap1(range(s, s.h ? 'x' : 'y'), range(t, s.h ? 'x' : 'y')), d = s.h ? Math.abs(s.a.y - t.a.y) : Math.abs(s.a.x - t.a.x);
      if (ov >= L.parallelOverlap && d < L.minSeparation) r.R7.push({edge: `${e.index},${f.index}`, why: `다른 관계 선이 ${Math.round(d)}px 간격으로 ${Math.round(ov)}px 나란히 달림`});
    }
  }
  const sides = [...g.nodes.map(n => ({id: n.id, r: n.shape})), ...(g.boundary ? [{id: 'boundary', r: g.boundary}] : [])];
  for (const e of g.edges) for (const s of segs(e.points)) for (const {id, r: q} of sides) {
    const lines = s.h ? [q.y, q.y + q.h] : [q.x, q.x + q.w];
    const ov = overlap1(range(s, s.h ? 'x' : 'y'), s.h ? [q.x, q.x + q.w] : [q.y, q.y + q.h]);
    const d = Math.min(...lines.map(v => Math.abs((s.h ? s.a.y : s.a.x) - v)));
    if (ov >= L.parallelOverlap && d > 0.5 && d < L.minSeparation) r.R7.push({edge: e.index, why: `선이 ${id} 변에 ${Math.round(d)}px로 붙어 ${Math.round(ov)}px 달림`});
  }

  // R8: each label is nearest to its own wire, clearly.
  r.R8 = [];
  for (const [i, lb] of Object.entries(g.labels)) {
    const ds = g.edges.map(e => ({e, d: Math.min(...segs(e.points).map(s => segRectDist(s, lb)))})).sort((a, b) => a.d - b.d);
    const own = ds.find(x => x.e.index === Number(i));
    if (!own) continue;
    if (ds[0].e !== own.e && ds[0].d < own.d) r.R8.push({edge: Number(i), why: `문구가 다른 선(${ds[0].e.index})에 더 가까움`});
    else { const other = ds.find(x => x.e !== own.e && !same(x.e, own.e)); if (other && other.d < own.d * L.labelRatio + 4) r.R8.push({edge: Number(i), why: `다른 선(${other.e.index})과 거리 차이가 작음(${Math.round(own.d)} vs ${Math.round(other.d)})`}); }
  }

  // R9: wires between two inside boxes and their labels stay within the boundary.
  r.R9 = [];
  if (input && g.boundary) for (const e of g.edges) {
    if (!INSIDE.includes(role(e.from)) || !INSIDE.includes(role(e.to))) continue;
    if (e.points.some(q => !inside(q, g.boundary, 0.5))) r.R9.push({edge: e.index, why: '경계 안 두 상자 사이 선이 경계 밖으로 나감'});
    const lb = g.labels[e.index];
    if (lb && !(lb.x >= g.boundary.x && lb.y >= g.boundary.y && lb.x + lb.w <= g.boundary.x + g.boundary.w && lb.y + lb.h <= g.boundary.y + g.boundary.h)) r.R9.push({edge: e.index, why: '문구가 경계 밖'});
  }

  // R10: bent wires have no stub shorter than the minimum, especially before the arrowhead.
  r.R10 = [];
  for (const e of g.edges) {
    const ss = segs(e.points);
    if (ss.length < 2) continue;
    ss.forEach((s, k) => { if (s.len < L.minSegment) r.R10.push({edge: e.index, why: `${k === ss.length - 1 ? '화살촉 앞 ' : ''}${Math.round(s.len)}px 토막`}); });
  }

  // R11: boxes with the same role and the same partners keep input order (only judged when everything else is equal; reported for review).
  r.R11 = [];
  if (input) {
    const partners = id => [...new Set(input.edges.flatMap(e => e.from === id ? [e.to] : e.to === id ? [e.from] : []))].sort().join(',');
    const groups = new Map();
    input.nodes.forEach((n, k) => { const key = n.role + '|' + partners(n.id); groups.set(key, [...(groups.get(key) || []), {id: n.id, k}]); });
    for (const list of groups.values()) if (list.length > 1) {
      const pos = list.map(x => ({...x, b: node(x.id).shape}));
      const vertical = Math.abs(pos[0].b.x - pos[1].b.x) < Math.abs(pos[0].b.y - pos[1].b.y);
      const placed = [...pos].sort((a, b) => vertical ? a.b.y - b.b.y : a.b.x - b.b.x).map(x => x.k);
      if (placed.some((k, i) => i && k < placed[i - 1])) r.R11.push({node: list.map(x => x.id).join(','), why: `입력 순서와 다름: ${[...pos].sort((a, b) => vertical ? a.b.y - b.b.y : a.b.x - b.b.x).map(x => x.id).join(' → ')}`});
    }
  }
  const counts = Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'R6').map(([k, v]) => [k, v.length]));
  return {counts, R6: r.R6, details: r, pairs: pairs.length, inferredPairs: pairs.some(p => p.inferred)};
}

export async function checkC4Rules(svgPath, inputPath = null, limits = LIMITS) {
  const g = await extract(svgPath);
  const input = inputPath ? JSON.parse(await readFile(inputPath, 'utf8')) : null;
  return evaluate(g, input, limits);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [svg, input] = process.argv.slice(2).filter(a => !a.startsWith('--'));
  const out = await checkC4Rules(svg, input);
  console.log(process.argv.includes('--json') ? JSON.stringify(out) : JSON.stringify(out.counts) + ' ' + JSON.stringify(out.R6));
}
