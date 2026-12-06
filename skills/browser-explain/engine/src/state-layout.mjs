// State-machine placement, no DOM. Three data, built in this order and never mixed:
//   model    = the input as given (from/to untouched; "reversed" and "self" are marks kept on the side)
//   graph    = layers of nodes (states on even layers, label squares and pass-through points on odd/in-between layers)
//   geometry = plain numbers the drawing and the final check read
// Layers run top to bottom. A line going back up is drawn one of three ways, chosen line by line (see layoutState): as a
// chain beside the states (end points right beside its two states, straight pieces between the rows), or through an
// outside lane, left or right of every state. A line from a state to itself is a loop on the state's right side, outside
// the layer graph (it only widens and heightens its state). A line with `final` ends in a bullseye that is laid out like
// one more state, one row below the state the line leaves.
// A state's "미정" pill (left) and change badge (right) straddle its top edge, where the lines come in: a state that
// has them keeps its top-edge ports clear of them (the box widens when that takes room). No frame is drawn.
const K = {stateH: 70, minW: 160, gap: 25, port: 24, sidePort: 14, inset: 14, insetMin: 8, step: 16, arrow: 1.26, markGap: 10, markIn: 14, markHalf: 12,
  track: 12, runGap: 14, chTop: 14, chBottom: 26, chMin: 30, stub0: 24, stubStep: 12, lanePad: 24, dotR: 11,
  maxHole: 100, loopH: 28, loopDx: 28, loopGap: 8, loopStack: 8, finalR: 13};
const even = v => Math.ceil(v / 2) * 2;
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const round2 = v => Math.round(v * 100) / 100;

// Isotonic fit: positions closest to `desired` that keep spacing[i] between neighbours i and i+1.
function pava(desired, spacing) {
  const cum = [0];
  spacing.forEach((s, i) => cum.push(cum[i] + s));
  const blocks = [];
  desired.forEach((d, i) => {
    blocks.push({sum: d - cum[i], n: 1});
    while (blocks.length > 1) {
      const b = blocks.at(-1), a = blocks.at(-2);
      if (a.sum / a.n <= b.sum / b.n) break;
      blocks.splice(-2, 2, {sum: a.sum + b.sum, n: a.n + b.n});
    }
  });
  const out = [];
  for (const b of blocks) for (let k = 0; k < b.n; k++) out.push(b.sum / b.n);
  return out.map((y, i) => y + cum[i]);
}

// Horizontal coordinates after Brandes & Koepf (GD 2001): align every node with a median neighbour above into
// vertical blocks (a label square and the pass-through points of one line form a block, a state joins the block of
// one incoming and one outgoing line), then place whole blocks with the least room that keeps the order (longest path
// over the blocks), once packed left and once packed right. Their mean keeps every block straight. Unlike the paper only this one alignment
// (down, left median) is used: averaging four different alignments gave blocks a few pixels of slant.
function brandesKoepf(layers, nodes, links, up, down, ext, gap) {
  const n = nodes.length, pos = new Map();
  layers.forEach(l => l.forEach((id, i) => pos.set(id, i)));
  const inner = (a, b) => nodes[a].kind !== 's' && nodes[b].kind !== 's';
  // Type 1 conflicts: a line between two points never gives way to a line that crosses it.
  const marked = new Set();
  const byLayer = layers.map(() => []);
  for (const k of links) byLayer[nodes[k.a].layer]?.push(k);
  for (let l = 0; l + 1 < layers.length; l++) {
    const segs = byLayer[l];
    for (const a of segs) if (inner(a.a, a.b)) for (const b of segs) if (!inner(b.a, b.b) && (pos.get(a.a) - pos.get(b.a)) * (pos.get(a.b) - pos.get(b.b)) < 0) marked.add(`${b.a}>${b.b}`);
  }
  const root = [...Array(n).keys()], align = [...Array(n).keys()];
  // A state joins the block of its longest line (a line across many rows is the one that would otherwise become a
  // staircase); among equally long ones the median, as in the paper.
  const long = new Map();
  for (const nd of nodes) if (nd.kind !== 's') long.set(nd.t, (long.get(nd.t) || 0) + 1);
  const pick = cands => {
    const top = Math.max(...cands.map(id => long.get(nodes[id].t) ?? 0)), best = cands.filter(id => (long.get(nodes[id].t) ?? 0) === top);
    return best[Math.floor((best.length - 1) / 2)];
  };
  for (let l = 1; l < layers.length; l++) {
    let r = -1;
    for (const v of layers[l]) {
      const ups = [...up[v]].sort((a, b) => pos.get(a) - pos.get(b)), d = ups.length;
      let order = d % 2 ? [ups[(d - 1) / 2]] : d ? [ups[d / 2 - 1], ups[d / 2]] : [];
      if (nodes[v].kind === 's' && d) { const first = pick(ups); order = [first, ...ups.filter(u => u !== first)]; }
      else if (d === 1 && nodes[ups[0]].kind === 's') { const kids = down[ups[0]].filter(c => nodes[c].kind !== 's'); if (kids.length > 1 && pick(kids) !== v) order = []; }
      for (const u of order) {
        if (align[v] === v && !marked.has(`${u}>${v}`) && r < pos.get(u)) { align[u] = v; root[v] = root[u]; align[v] = root[v]; r = pos.get(u); }
      }
    }
  }
  const compact = (lay, before, after) => {
    const at = new Map();
    lay.forEach(l => l.forEach((id, i) => at.set(id, i)));
    // Longest path over the blocks (the paper's "class shift" step is left out: its erratum shows it can overlap nodes).
    const xs = Array(n).fill(undefined);
    const place = v => {
      if (xs[v] !== undefined) return;
      xs[v] = 0;
      let w = v;
      do {
        const i = at.get(w);
        if (i > 0) {
          const pred = lay[nodes[w].layer][i - 1], u = root[pred];
          place(u);
          xs[v] = Math.max(xs[v], xs[u] + after[pred] + before[w] + gap);
        }
        w = align[w];
      } while (w !== v);
    };
    for (let v = 0; v < n; v++) if (root[v] === v) place(v);
    return nodes.map((_, v) => xs[root[v]]);
  };
  const left = compact(layers, nodes.map((_, i) => ext[i].l), nodes.map((_, i) => ext[i].r));
  const mirrored = compact(layers.map(l => [...l].reverse()), nodes.map((_, i) => ext[i].r), nodes.map((_, i) => ext[i].l)).map(v => -v);
  const farRight = xs => Math.max(...nodes.map((_, i) => xs[i] + ext[i].r));
  const slide = farRight(left) - farRight(mirrored);
  const out = Array(n);
  for (let v = 0; v < n; v++) if (root[v] === v) { const avg = Math.round((left[v] + mirrored[v] + slide) / 2); for (let w = v; ; ) { out[w] = avg; w = align[w]; if (w === v) break; } }
  return {x: out, root};
}

// 1. Break cycles: DFS from initial (input order), then from whatever is left. Back edges and every line into the
// start state are marked reversed; the start state therefore sits on the top row.
function markReversed(trs, n, init) {
  const out = Array.from({length: n}, () => []);
  trs.forEach(t => out[t.u].push(t));
  const color = Array(n).fill(0);
  const dfs = u => {
    color[u] = 1;
    for (const t of out[u]) {
      if (t.v === init || color[t.v] === 1) t.rev = true;
      else if (color[t.v] === 0) dfs(t.v);
    }
    color[u] = 2;
  };
  dfs(init);
  for (let i = 0; i < n; i++) if (!color[i]) dfs(i);
}

// 2. Longest path from the roots over the lines that go down.
function rankStates(trs, n) {
  const edges = trs.map(t => t.rev ? [t.v, t.u] : [t.u, t.v]);
  const indeg = Array(n).fill(0), rank = Array(n).fill(0);
  edges.forEach(([, b]) => indeg[b]++);
  const queue = [...Array(n).keys()].filter(i => !indeg[i]);
  for (let q = 0; q < queue.length; q++) {
    for (const [a, b] of edges) if (a === queue[q]) { rank[b] = Math.max(rank[b], rank[a] + 1); if (!--indeg[b]) queue.push(b); }
  }
  return rank;
}

// Left-edge track assignment; `above` pairs [a, b] say a's track must lie above b's. When every net left waits for
// another (a cycle of constraints) the cycle is returned as `cycle` so the caller can split one net (dogleg);
// with split=false it is broken by force instead (the final check then decides whether the result is still clean).
function assignTracks(nets, above, split) {
  const preds = new Map(nets.map(n => [n.id, []]));
  for (const [a, b] of above) if (a !== b && preds.has(a) && preds.has(b)) preds.get(b).push(a);
  const placed = new Set();
  let remaining = [...nets].sort((x, y) => x.l - y.l || x.r - y.r || x.id - y.id), track = 0, forced = 0;
  while (remaining.length) {
    let right = -Infinity;
    const took = [];
    for (const n of remaining) {
      if (n.l < right + K.runGap || preds.get(n.id).some(p => !placed.has(p))) continue;
      took.push(n); right = n.r;
    }
    if (!took.length) {
      if (split) {
        const waiting = n => preds.get(n.id).filter(p => !placed.has(p)), walk = [remaining[0]];
        for (;;) {
          const next = remaining.find(n => n.id === waiting(walk.at(-1))[0]), at = walk.indexOf(next);
          if (at >= 0) return {cycle: walk.slice(at)};
          walk.push(next);
        }
      }
      took.push(remaining[0]); forced++;
    }
    for (const n of took) { n.track = track; placed.add(n.id); }
    remaining = remaining.filter(n => !took.includes(n));
    track++;
  }
  return {count: track, forced};
}

// Ports along one edge of a state: as close to the wanted x as the spacing allows, inside the edge (and clear of the
// mark zones zoneL and zoneR, measured from the corners). A port that
// would end up a few pixels off its line (a step under 16) is moved further inward so the step is a real 16, or
// the inset is narrowed so the line stays straight; the placement with the fewest such steps wins.
function placePorts(items, cx, w, zoneL = 0, zoneR = 0) {
  const sorted = items.map((it, i) => ({...it, i})).sort((a, b) => a.desired - b.desired || a.i - b.i);
  if (!sorted.length) return new Map();
  const k = sorted.length;
  const at = (inset, desired) => {
    const lo = cx - w / 2 + Math.max(inset, zoneL), hi = cx + w / 2 - Math.max(inset, zoneR);
    const want = desired.map((d, i) => Math.min(hi - K.port * (k - 1 - i), Math.max(lo + K.port * i, d)));
    return pava(want, sorted.slice(1).map(() => K.port)).map(Math.round);
  };
  const real = sorted.map(s => s.desired);
  const small = xs => xs.filter((x, i) => x !== real[i] && Math.abs(x - real[i]) < K.step).length;
  const pushed = xs => xs.map((x, i) => x !== real[i] && Math.abs(x - real[i]) < K.step ? real[i] - K.step * Math.sign(real[i] - x) : real[i]);
  const tries = [at(K.inset, real), at(K.insetMin, real)];
  tries.push(at(K.inset, pushed(tries[0])), at(K.insetMin, pushed(tries[1])));
  const xs = tries.reduce((best, c) => small(c) < small(best) ? c : best);
  return new Map(sorted.map((s, i) => [s.key, xs[i]]));
}

// One placement. `laneSide` maps a going-back line to -1 (outside lane left of every state) or 1 (right); the going-back
// lines not in it become chains beside the states.
function layoutOnce(input, m, laneSide) {
  const states = input.states, nS = states.length;
  const index = new Map(states.map((s, i) => [s.id, i]));
  // Items 0..nS-1 are the states; after them one bullseye per final line (item index by transition number).
  const finalItem = new Map();
  input.transitions.forEach((t, i) => { if (t.final) finalItem.set(i, nS + finalItem.size); });
  const n = nS + finalItem.size;
  const trs = input.transitions.map((t, i) => ({i, u: index.get(t.from), v: t.final ? finalItem.get(i) : index.get(t.to), rev: false, self: !t.final && t.from === t.to}));
  const flow = trs.filter(t => !t.self);   // the lines that are part of the layer graph
  const init = index.get(input.initial);
  markReversed(flow, n, init);
  const rank = rankStates(flow, n), L = 2 * Math.max(0, ...rank);

  // 3. Layer graph. A forward line gets a node on every layer it crosses: its label square on the layer right
  // below the sender (a plain point when it has no label), plain points further down.
  const nodes = [], layers = Array.from({length: L + 1}, () => []);
  const add = (kind, layer, extra = {}) => { const id = nodes.length; nodes.push({id, kind, layer, ...extra}); layers[layer].push(id); return id; };
  const stateNode = Array.from({length: n}, (_, s) => add('s', 2 * rank[s], {s}));
  const links = [];
  for (const t of flow) {
    if (t.rev) continue;
    let prev = stateNode[t.u];
    for (let l = 2 * rank[t.u] + 1; l < 2 * rank[t.v]; l++) {
      const id = add(l === 2 * rank[t.u] + 1 && m.labels[t.i] ? 'l' : 'd', l, {t: t.i});
      links.push({t: t.i, a: prev, b: id}); prev = id;
    }
    links.push({t: t.i, a: prev, b: stateNode[t.v]});
  }
  // A going-back line goes into the layer graph as a chain too, downward from its target (top end, a point right
  // beside the target state) through the layers to its source (bottom end, a point right beside the source). The
  // end points are "satellites": not ordered with the rest, they are glued to their state after ordering.
  const sat = new Map();   // state node -> its satellites
  const satNodes = [];
  const addSat = (host, t, role, layer) => { const id = nodes.length; nodes.push({id, kind: 'e', layer, t, host, role}); satNodes.push(id); (sat.get(host) || sat.set(host, []).get(host)).push(id); return id; };
  for (const t of trs) {
    if (!t.rev || laneSide.has(t.i)) continue;
    let prev = addSat(stateNode[t.v], t.i, 'tgt', 2 * rank[t.v]);
    for (let l = 2 * rank[t.v] + 1; l < 2 * rank[t.u]; l++) {
      const id = add(l === 2 * rank[t.u] - 1 && m.labels[t.i] ? 'l' : 'd', l, {t: t.i});
      links.push({t: t.i, a: prev, b: id, rev: true}); prev = id;
    }
    links.push({t: t.i, a: prev, b: addSat(stateNode[t.u], t.i, 'src', 2 * rank[t.u]), rev: true});
  }
  const up = nodes.map(() => []), down = nodes.map(() => []);
  links.forEach(k => { down[k.a].push(k.b); up[k.b].push(k.a); });

  // 4. Order inside layers: barycenter sweeps, keep the order with the fewest crossings (ties keep the earlier).
  // A satellite counts as sitting at its state (a little to its side once the side is chosen). First sweeps decide
  // the side of every going-back line (the side of its source state's half of the row); then more sweeps; then the
  // satellites are put right beside their states, outermost the one whose chain lies farthest that way. (A lane line's
  // side is overwritten in step 7; it only takes part here in balancing the sides of the middle states.)
  const side = new Map(), shade = new Map();
  const positions = () => {
    const p = new Array(nodes.length); layers.forEach(l => l.forEach((id, i) => { p[id] = i; }));
    for (const id of satNodes) p[id] = p[nodes[id].host] + (shade.get(nodes[id].t) ?? 0);
    return p;
  };
  // Links by the layer they start in (the order of `links` kept), for counting crossings layer by layer.
  const linksFrom = Array.from({length: L}, () => []);
  for (const k of links) if (nodes[k.a].layer < L) linksFrom[nodes[k.a].layer].push(k);
  const crossings = (p = positions()) => {
    let c = 0;
    for (let l = 0; l < L; l++) {
      const from = linksFrom[l].map(k => p[k.a]), to = linksFrom[l].map(k => p[k.b]);
      for (let i = 0; i < from.length; i++) for (let j = i + 1; j < from.length; j++) if ((from[i] - from[j]) * (to[i] - to[j]) < 0) c++;
    }
    return c;
  };
  const sweeps = count => {
    // `p` is the positions of everything in the layers as they stand now; only the layer just reordered is updated.
    const p = positions();
    const settle = l => layers[l].forEach((id, i) => {
      p[id] = i;
      for (const sid of sat.get(id) ?? []) p[sid] = i + (shade.get(nodes[sid].t) ?? 0);
    });
    let best = layers.map(l => [...l]), bestCross = crossings(p);
    for (let it = 0; it < count; it++) {
      const goDown = it % 2 === 0, order = [];
      for (let l = goDown ? 1 : L - 1; goDown ? l <= L : l >= 0; l += goDown ? 1 : -1) order.push(l);
      for (const l of order) {
        const nb = goDown ? up : down;
        const key = id => {
          const list = nb[id];
          if (!list.length) return p[id];
          let sum = 0;
          for (const x of list) sum += p[x];
          return sum / list.length;
        };
        layers[l] = layers[l].map(id => [id, key(id)]).sort((a, b) => a[1] - b[1]).map(([id]) => id);
        settle(l);
      }
      const c = crossings(p);
      if (c < bestCross) { bestCross = c; best = layers.map(l => [...l]); }
    }
    best.forEach((l, i) => { layers[i] = l; });
    return bestCross;
  };
  sweeps(12);
  {
    const lefts = {'-1': 0, 1: 0};
    for (const t of trs) if (t.rev) {
      const row = layers[2 * rank[t.u]].filter(id => nodes[id].kind === 's'), at = row.indexOf(stateNode[t.u]), mid = (row.length - 1) / 2;
      const sd = at < mid ? -1 : at > mid ? 1 : lefts[-1] <= lefts[1] ? -1 : 1;
      side.set(t.i, sd); lefts[sd]++; shade.set(t.i, sd * .4);
    }
  }
  sweeps(12);
  {
    const p = positions();
    const neighbour = id => p[(nodes[id].role === 'tgt' ? down[id] : up[id])[0]];
    for (const [host, list] of sat) {
      const l = nodes[host].layer, row = layers[l], at = row.indexOf(host);
      const sides = sd => list.filter(id => side.get(nodes[id].t) === sd).sort((a, b) => neighbour(a) - neighbour(b));
      row.splice(at, 1, ...sides(-1), host, ...sides(1));
    }
  }

  // 5. Sizes before coordinates: state width (text, ports), label squares.
  const topN = Array(n).fill(0), botN = Array(n).fill(0);
  topN[init]++;
  links.forEach(k => { if (nodes[k.a].kind === 's') botN[nodes[k.a].s]++; if (nodes[k.b].kind === 's') topN[nodes[k.b].s]++; });
  // The marks on a state's top edge: the "미정" pill 14px in from the left corner, the change badge 14px in from the right.
  // zone = how far from the left/right corner the top-edge ports must stay (0: nothing there).
  const zone = states.map((s, i) => {
    const pill = s.undecided !== undefined ? m.pillW : 0, badge = m.states[i].badge;
    return {pill, badge, l: pill ? K.markIn + pill + K.markGap : 0, r: badge ? K.markIn + badge + K.markGap : 0,
      need: pill || badge ? 2 * K.markIn + pill + badge + (pill && badge ? 8 : 0) : 0};
  });
  // The text of a state, top to bottom: name, value, description lines, the reason it is undecided. `steps` are the
  // baseline distances; the stack is centred in the box (a marked box keeps the top edge's marks clear of the name).
  const stackOf = i => {
    const st = m.states[i], kinds = ['name', ...(st.valueW ? ['value'] : []), ...st.desc.map(() => 'desc'), ...(st.whyW ? ['why'] : [])];
    const steps = kinds.map((kind, k) => k === 0 ? 0 : kind === 'value' ? 23 : kinds[k - 1] === 'name' ? 22 : 20);
    const sum = steps.reduce((a, v) => a + v, 0), top = zone[i].need ? 18 : 10;
    return {kinds, steps, sum, top, bottom: 10, need: top + 26 + sum + 10};
  };
  const sw = Array.from({length: n}, (_, i) => i >= nS ? 2 * K.finalR
    : even(Math.max(K.minW, m.states[i].nameW + 40, m.states[i].valueW + 40, ...m.states[i].desc.map(w => w + 40), m.states[i].whyW + 40, zone[i].need,
      K.port * Math.max(topN[i], botN[i]) + 28, topN[i] ? Math.max(K.inset, zone[i].l) + Math.max(K.inset, zone[i].r) + K.port * (topN[i] - 1) : 0)));
  // A label square: the words (a "미정" pill before them on the first line), then (when the line is marked) a change
  // badge on the first line, then the reason under the words. The line runs through the middle of the words, so
  // `left`/`right` (from the line) are not equal when a pill or a badge sits beside them.
  const labelBox = i => {
    const l = m.labels[i];
    if (!l) return null;
    const wx = 7 + (l.pill ? l.pill + 6 : 0);
    const w = even(wx + Math.max(l.w + (l.badge ? (l.lines.length ? 8 : 0) + l.badge : 0), l.whyW) + 7), left = (l.badge && l.lines.length) || l.pill ? Math.ceil(wx + l.w / 2) : w / 2;
    return {w, h: l.h + 6, lines: l.lines, textW: l.w, badge: l.badge, pill: l.pill, why: l.whyW > 0, wx, left, right: w - left};
  };
  // Loops of a state (input order) and the room they take on its right: the loop, a gap, its label.
  const loopsOf = Array.from({length: n}, () => []);
  trs.forEach(t => { if (t.self) loopsOf[t.u].push(t.i); });
  const loopSlot = i => Math.max(K.loopH, labelBox(i)?.h ?? 0);
  const loopW = loopsOf.map(list => list.length ? K.loopDx + (list.some(labelBox) ? K.loopGap + Math.max(...list.map(i => labelBox(i)?.w ?? 0)) : 0) : 0);

  // 6. X: Brandes-Koepf blocks (see above). Satellites are ordinary zero-width points here, so a going-back chain
  // is one straight block like any other line.
  const placeX = pad => {
    const ext = nodes.map(nd => nd.kind === 's' ? {l: sw[nd.s] / 2 + pad(nd.s, -1), r: sw[nd.s] / 2 + pad(nd.s, 1)}
      : nd.kind === 'l' ? {l: labelBox(nd.t).left, r: labelBox(nd.t).right} : {l: 0, r: 0});
    const {x, root} = brandesKoepf(layers, nodes, links, up, down, ext, K.gap);
    refineChains(x, root, ext);
    return {x, ext};
  };
  // A line whose block lies outside the port range of both its states bends at both ends. Try moving such a block to
  // where one end, or both, can be straight (pushing the blocks next to it along), and keep the move when the steps
  // of all lines together get better (fewer ends with a step).
  const refineChains = (x, root, ext) => {
    const members = new Map();
    nodes.forEach(nd => { const r = root[nd.id]; (members.get(r) || members.set(r, []).get(r)).push(nd.id); });
    // (A bullseye takes its line at its centre only.)
    const rangeOf = (xs, s, top = false) => s >= nS ? [xs[stateNode[s]], xs[stateNode[s]]]
      : [xs[stateNode[s]] - sw[s] / 2 + Math.max(K.insetMin, top ? zone[s].l : 0), xs[stateNode[s]] + sw[s] / 2 - Math.max(K.insetMin, top ? zone[s].r : 0)];
    const away = (v, [lo, hi]) => v < lo ? lo - v : v > hi ? v - hi : 0;
    const bad = d => d > 0 ? 1 : 0;
    // Straightening must not tear the drawing apart: a move pushes every block beside it along, and a long push (one
    // staircase line fixed at the price of a few thousand pixels) leaves a wide strip with nothing in it from top to
    // bottom. `hole` is the widest such strip (states, labels, chain points, bullseyes); a move is kept only when it
    // leaves no strip wider than K.maxHole (or wider than the one the placement already had).
    const hole = xs => {
      const spans = nodes.map(nd => [xs[nd.id] - ext[nd.id].l, xs[nd.id] + ext[nd.id].r]).sort((a, b) => a[0] - b[0]);
      let reach = spans[0][1], widest = 0;
      for (const [a, b] of spans) { widest = Math.max(widest, a - reach); reach = Math.max(reach, b); }
      return widest;
    };
    const room = Math.max(hole(x), K.maxHole);
    const chains = flow.filter(t => !t.rev).map(t => ({t, ids: links.filter(k => k.t === t.i).flatMap(k => [k.a, k.b]).filter((id, i, all) => nodes[id].kind !== 's' && all.indexOf(id) === i)}));
    // A line that steps at both ends is worse the more rows it crosses (a staircase); one step is the price of an ordering.
    const cost = xs => chains.reduce((sum, {t, ids}) => {
      const a = bad(away(xs[ids[0]], rangeOf(xs, t.u))), b = bad(away(xs[ids[0]], rangeOf(xs, t.v, true)));
      return sum + (a && b ? a + b + 2 * ids.length : a + b);
    }, 0);
    const move = (xs, r, v) => {
      const dir = Math.sign(v - xs[members.get(r)[0]]);
      for (const id of members.get(r)) xs[id] = v;
      for (const id of members.get(r)) {
        const row = layers[nodes[id].layer], i = row.indexOf(id), nb = row[i + dir];
        if (nb === undefined || root[nb] === r) continue;
        const need = dir > 0 ? v + ext[id].r + ext[nb].l + K.gap : v - ext[id].l - ext[nb].r - K.gap;
        if (dir > 0 ? xs[nb] < need : xs[nb] > need) move(xs, root[nb], need);
      }
    };
    for (let pass = 0; pass < 3; pass++) for (const {t, ids} of chains) {
      if (!ids.length || ids.some(id => root[id] !== root[ids[0]])) continue;
      const here = cost(x);
      if (!here) continue;
      const x0 = x[ids[0]], rs = rangeOf(x, t.u), rd = rangeOf(x, t.v, true), clamp = (v, [lo, hi]) => Math.min(Math.max(v, lo), hi);
      const both = [Math.max(rs[0], rd[0]), Math.min(rs[1], rd[1])];
      let best = {cost: here, xs: null};
      for (const v of new Set([clamp(x0, rs), clamp(x0, rd), ...(both[0] <= both[1] ? [clamp(x0, both)] : [])].map(Math.round))) {
        if (v === x0) continue;
        const xs = [...x];
        move(xs, root[ids[0]], v);
        const c = cost(xs);
        if (c < best.cost && hole(xs) <= room) best = {cost: c, xs};
      }
      if (best.xs) best.xs.forEach((v, i) => { x[i] = v; });
    }
    // A fan: a state with two or more lines going down sits over the middle of the states they reach (as in the
    // hand sketch) instead of over its first child. Only this state moves (its lines stay straight as long as their
    // blocks still lie inside its port range); the states beside it are pushed along. Children first, so the
    // middle is measured on final positions.
    for (const s of [...states.keys()].sort((a, b) => rank[b] - rank[a])) {
      const kids = flow.filter(t => !t.rev && t.u === s).map(t => x[stateNode[t.v]]);
      if (kids.length < 2) continue;
      const id = stateNode[s], v = Math.round((Math.min(...kids) + Math.max(...kids)) / 2);
      const incoming = links.filter(k => k.b === id).map(k => x[k.a]);
      const [inLo, inHi] = [v - sw[s] / 2 + Math.max(K.insetMin, zone[s].l), v + sw[s] / 2 - Math.max(K.insetMin, zone[s].r)];
      if (v === x[id] || incoming.some(a => a < inLo || a > inHi)) continue;
      const dir = Math.sign(v - x[id]), row = layers[nodes[id].layer], i = row.indexOf(id), nb = row[i + dir];
      // Leave the state's block (the lines that were aligned with it keep their x), so later pushes treat it alone.
      // Tried on copies: when the push would tear the drawing apart the state stays where it was.
      const before = {x: [...x], root: [...root], members: new Map([...members].map(([k, list]) => [k, [...list]]))};
      const r = root[id], rest = members.get(r).filter(n => n !== id);
      if (rest.length) { members.delete(r); members.set(rest[0], rest); rest.forEach(n => { root[n] = rest[0]; }); }
      root[id] = id; members.set(id, [id]);
      x[id] = v;
      if (nb !== undefined) {
        const need = dir > 0 ? v + ext[id].r + ext[nb].l + K.gap : v - ext[id].l - ext[nb].r - K.gap;
        if (dir > 0 ? x[nb] < need : x[nb] > need) move(x, root[nb], need);
      }
      if (hole(x) > room) { before.x.forEach((v0, k) => { x[k] = v0; }); before.root.forEach((v0, k) => { root[k] = v0; }); members.clear(); before.members.forEach((list, k) => members.set(k, list)); }
    }
  };

  // 7. Lanes (only the lines in laneSide), on the side given there. Longer lines are outer; a lane is a column as wide
  // as its label.
  const laneTrs = trs.filter(t => laneSide.has(t.i));
  for (const t of laneTrs) side.set(t.i, laneSide.get(t.i));
  const lanes = [...laneTrs].sort((a, b) => (rank[b.u] - rank[b.v]) - (rank[a.u] - rank[a.v]) || a.i - b.i);
  const laneIdx = new Map(), perSide = {'-1': [], 1: []};
  lanes.forEach(t => { laneIdx.set(t.i, perSide[side.get(t.i)].length); perSide[side.get(t.i)].push(t); });
  const colOf = t => 2 * Math.max(labelBox(t.i)?.left ?? 0, labelBox(t.i)?.right ?? 0) + K.lanePad;
  // 8. Ends beside each state. A lane end is "free" when no other state of its row lies between the state and the
  // lane (the line then leaves the state's side straight); otherwise it goes round through a stub beside the state.
  // Satellites (chain ends) and lane ends share a state's side. Top to bottom: chain sources (inner to outer), lane
  // sources (inner lane first), lane targets (outer lane first), chain targets (outer to inner): then a straight
  // piece never crosses a chain or a stub.
  const laneEnds = Array.from({length: n}, () => ({'-1': [], 1: []}));
  const isFree = (s, sd) => { const row = layers[2 * rank[s]].filter(id => nodes[id].kind === 's'); return row[sd < 0 ? 0 : row.length - 1] === stateNode[s]; };
  for (const t of lanes) {
    const sd = side.get(t.i);
    laneEnds[t.u][sd].push({t: t.i, role: 'src', free: isFree(t.u, sd)});
    laneEnds[t.v][sd].push({t: t.i, role: 'tgt', free: isFree(t.v, sd)});
  }
  const stubCount = (s, sd) => laneEnds[s][sd].filter(e => !e.free).length;
  const padOf = (s, sd) => (sd > 0 ? loopW[s] : 0) + (stubCount(s, sd) ? K.stub0 + K.stubStep * (stubCount(s, sd) - 1) : 0);
  const sideOf = id => side.get(nodes[id].t);
  const sidePorts = new Map();   // satellite id or `${t}:${role}` -> {j, count}
  const rightEnds = new Map();   // state with loops -> its right side's ends that leave (above the loops) and arrive (below)
  let busiest = 0;
  for (const s of states.keys()) for (const sd of [-1, 1]) {
    const host = stateNode[s], row = layers[nodes[host].layer];
    const sats = (sat.get(host) || []).filter(id => sideOf(id) === sd).sort((a, b) => sd * (row.indexOf(a) - row.indexOf(b)));   // nearest first
    const src = laneEnds[s][sd].filter(e => e.role === 'src').sort((a, b) => laneIdx.get(b.t) - laneIdx.get(a.t));
    const tgt = laneEnds[s][sd].filter(e => e.role === 'tgt').sort((a, b) => laneIdx.get(a.t) - laneIdx.get(b.t));
    const order = [...sats.filter(id => nodes[id].role === 'src'), ...src.map(e => `${e.t}:src`), ...tgt.map(e => `${e.t}:tgt`), ...sats.filter(id => nodes[id].role === 'tgt').reverse()];
    order.forEach((key, j) => sidePorts.set(key, {j, count: order.length}));
    if (sd > 0 && loopsOf[s].length) {
      // Going-back ends on this side: the leaving ones (they run up) above the loops, the arriving ones below. Not counted
      // in `busiest`: this state alone grows for them (below), the other states keep the common height.
      const leaving = sats.filter(id => nodes[id].role === 'src').length + src.length;
      rightEnds.set(s, {above: order.slice(0, leaving), below: order.slice(leaving)});
      continue;
    }
    busiest = Math.max(busiest, order.length);
  }
  const H = Math.max(K.stateH, even(K.sidePort * (busiest - 1) + 36));
  // Height of each box: the common H, or more for a state whose right side holds loops: top to bottom its leaving
  // going-back ends, the loops stacked (each in a slot as high as its label), its arriving ends.
  const Hs = Array.from({length: n}, (_, s) => s >= nS ? 2 * K.finalR : Math.max(H, even(stackOf(s).need)));
  const portOff = new Map(), loopOff = new Map();   // right-side end key -> y below the box top; loop transition -> its centre
  for (const [s, {above, below}] of rightEnds) {
    const slots = loopsOf[s].map(loopSlot);
    const zoneTop = above.length ? 18 + K.sidePort * above.length : 16;
    const zoneEnd = zoneTop + slots.reduce((a, v) => a + v, 0) + K.loopStack * (slots.length - 1);
    const need = even(zoneEnd + (below.length ? K.sidePort * below.length + 18 : 16));
    Hs[s] = Math.max(Hs[s], need);
    const shift = (Hs[s] - need) / 2;
    above.forEach((key, j) => portOff.set(key, shift + 18 + K.sidePort * j));
    below.forEach((key, j) => portOff.set(key, shift + zoneEnd + K.sidePort * (j + 1)));
    let at = shift + zoneTop;
    loopsOf[s].forEach((i, k) => { loopOff.set(i, at + slots[k] / 2); at += slots[k] + K.loopStack; });
  }
  const {x, ext} = placeX(padOf);
  const colSum = sd => perSide[sd].reduce((a, t) => a + colOf(t), 0);
  const x0 = K.lanePad + colSum(-1) + (perSide[-1].length ? K.lanePad : 0);
  const minLeft = Math.min(...nodes.map(nd => x[nd.id] - ext[nd.id].l));
  const X = nodes.map(nd => x[nd.id] - minLeft + x0);
  const nodesRight = Math.max(...nodes.map(nd => X[nd.id] + ext[nd.id].r));
  // Lane x: left lanes from the picture edge inward (outer first); right lanes from the states outward (inner first).
  const laneX = new Map();
  perSide[-1].reduce((at, t) => { laneX.set(t.i, at + colOf(t) / 2); return at + colOf(t); }, K.lanePad);
  [...perSide[1]].reverse().reduce((at, t) => { laneX.set(t.i, at + colOf(t) / 2); return at + colOf(t); }, nodesRight + K.lanePad);
  const rightEdge = nodesRight + (perSide[1].length ? K.lanePad + colSum(1) : 0);
  const edgeX = (s, sd) => X[stateNode[s]] + sd * sw[s] / 2;
  const ends = new Map();   // `${t}:src|tgt` -> {s, side, free, stub}
  states.forEach((_, s) => {
    for (const sd of [-1, 1]) {
      const src = laneEnds[s][sd].filter(e => e.role === 'src').sort((a, b) => laneIdx.get(b.t) - laneIdx.get(a.t)).filter(e => !e.free);
      const tgt = laneEnds[s][sd].filter(e => e.role === 'tgt').sort((a, b) => laneIdx.get(a.t) - laneIdx.get(b.t)).filter(e => !e.free);
      for (const e of laneEnds[s][sd]) {
        const off = e.free ? 0 : (sd > 0 ? loopW[s] : 0) + (e.role === 'src' ? K.stub0 + K.stubStep * src.indexOf(e) : K.stub0 + K.stubStep * (src.length + tgt.length - 1 - tgt.indexOf(e)));
        ends.set(`${e.t}:${e.role}`, {s, side: sd, free: e.free, stub: Math.round(edgeX(s, sd) + sd * off)});
      }
    }
  });

  // 9. Ports on the top and bottom edges follow the node at the other end of each line.
  const boxLeft = s => X[stateNode[s]] - sw[s] / 2;
  const topPort = new Map(), botPort = new Map(), initPort = [];
  // The links ending at / starting from each state item, in link order.
  const linksTo = [], linksFromState = [];
  links.forEach((k, ki) => {
    if (nodes[k.b].kind === 's') (linksTo[nodes[k.b].s] ??= []).push(ki);
    if (nodes[k.a].kind === 's') (linksFromState[nodes[k.a].s] ??= []).push(ki);
  });
  for (let s = 0; s < n; s++) {
    const cx = X[stateNode[s]];
    const tops = (linksTo[s] ?? []).map(ki => ({key: ki, desired: X[links[ki].a]}));
    if (s >= nS) { tops.forEach(({key}) => topPort.set(key, cx)); continue; }   // a bullseye takes its line at the top centre
    if (s === init) tops.push({key: 'init', desired: cx});
    placePorts(tops, cx, sw[s], zone[s].l, zone[s].r).forEach((v, key) => key === 'init' ? initPort.push(v) : topPort.set(key, v));
    const bots = (linksFromState[s] ?? []).map(ki => ({key: ki, desired: X[links[ki].b]}));
    placePorts(bots, cx, sw[s]).forEach((v, key) => botPort.set(key, v));
  }

  // 10. Channel nets. Net = one horizontal jog between a stem from the layer above (xt) and one to the layer below (xb).
  const nets = Array.from({length: Math.max(L, 0)}, () => []);
  let netId = 0;
  const linkNet = links.map((k, ki) => {
    const net = {id: netId++, kind: 'f', xt: nodes[k.a].kind === 's' ? botPort.get(ki) : X[k.a], xb: nodes[k.b].kind === 's' ? topPort.get(ki) : X[k.b]};
    nets[nodes[k.a].layer].push(net);
    return net;
  });
  const runNet = new Map();   // only the lane ends that go round a state
  for (const t of lanes) {
    const a = ends.get(`${t.i}:src`), b = ends.get(`${t.i}:tgt`);
    if (!a.free) { const net = {id: netId++, kind: 'rs', xt: laneX.get(t.i), xb: a.stub}; nets[2 * rank[t.u] - 1].push(net); runNet.set(`${t.i}:src`, net); }
    if (!b.free) { const net = {id: netId++, kind: 'rt', xt: b.stub, xb: laneX.get(t.i)}; nets[2 * rank[t.v]].push(net); runNet.set(`${t.i}:tgt`, net); }
  }
  // Per channel: tracks by left-edge. Two lines whose stems almost coincide at both ends wait for each other;
  // the one with the longer jog is split in two (dogleg) so a track of another line fits between its two halves.
  let forcedTracks = 0, doglegs = 0;
  const near = jogs => jogs.flatMap(a => jogs.filter(b => a !== b && a.sibling !== b && Math.abs(a.xt - b.xb) < 10).map(b => [a.id, b.id]));
  // Preferred, not required: a stem should not run into another line's horizontal run. A stem from above that lies
  // inside another run wants its own run above it; a stem going down inside another run wants that run above its own.
  const noCross = jogs => jogs.flatMap(a => jogs.filter(b => a !== b && a.sibling !== b).flatMap(b => [
    ...(a.xt > b.l + .5 && a.xt < b.r - .5 ? [[a.id, b.id]] : []),
    ...(a.xb > b.l + .5 && a.xb < b.r - .5 ? [[b.id, a.id]] : [])]));
  const channelTracks = nets.map(list => {
    let jogs = list.filter(net => net.xt !== net.xb);
    const fixed = [];
    // Lane ends of one state on one side: targets outer above inner, sources inner above outer (no crossings among them).
    for (const e of laneEnds) for (const sd of [-1, 1]) {
      const tg = e[sd].filter(v => v.role === 'tgt').sort((a, b) => laneIdx.get(a.t) - laneIdx.get(b.t)).map(v => runNet.get(`${v.t}:tgt`)).filter(Boolean);
      const sr = e[sd].filter(v => v.role === 'src').sort((a, b) => laneIdx.get(b.t) - laneIdx.get(a.t)).map(v => runNet.get(`${v.t}:src`)).filter(Boolean);
      for (const chain of [tg, sr]) chain.slice(1).forEach((net, i) => fixed.push([chain[i].id, net.id]));
    }
    let soft = true;
    for (let tries = 0; ; tries++) {
      jogs.forEach(net => { net.l = Math.min(net.xt, net.xb); net.r = Math.max(net.xt, net.xb); });
      const result = assignTracks(jogs, [...fixed, ...near(jogs), ...(soft ? noCross(jogs) : [])], tries < 6);
      if (!result.cycle) { forcedTracks += result.forced; return result.count; }
      if (soft) { soft = false; tries--; continue; }
      const victim = result.cycle.filter(net => net.kind === 'f' && !net.sibling).sort((a, b) => Math.abs(b.xt - b.xb) - Math.abs(a.xt - a.xb))[0];
      const used = list.flatMap(net => [net.xt, net.xb]), lo = Math.min(victim?.xt, victim?.xb) + K.step, hi = Math.max(victim?.xt, victim?.xb) - K.step;
      let xm;
      for (let d = 0; victim && d <= hi - lo && xm === undefined; d += 2)
        for (const c of [Math.round((lo + hi) / 2) + d, Math.round((lo + hi) / 2) - d]) if (c >= lo && c <= hi && used.every(t => Math.abs(t - c) >= 10)) { xm = c; break; }
      if (xm === undefined) { tries = 6; continue; }
      const one = {id: netId++, kind: 'f', xt: victim.xt, xb: xm}, two = {id: netId++, kind: 'f', xt: xm, xb: victim.xb};
      one.sibling = two; two.sibling = one;
      victim.dog = [one, two];
      fixed.push([one.id, two.id]);
      jogs = [...jogs.filter(net => net !== victim), one, two];
      doglegs++;
    }
  });

  // 11. Rows: state rows, label rows, channels between them (height from the tracks).
  const dotCy = K.lanePad + K.dotR, rowTop0 = dotCy + K.dotR + 36;
  const layerTop = [], layerH = [], chTop = [], chH = [];
  let y = rowTop0;
  for (let l = 0; l <= L; l++) {
    layerTop[l] = y;
    layerH[l] = Math.max(0, ...layers[l].filter(id => nodes[id].kind === (l % 2 === 0 ? 's' : 'l')).map(id => l % 2 === 0 ? Hs[nodes[id].s] : labelBox(nodes[id].t).h));
    y += layerH[l];
    if (l < L) { chTop[l] = y; chH[l] = channelTracks[l] ? K.chTop + (channelTracks[l] - 1) * K.track + K.chBottom : K.chMin; y += chH[l]; }
  }
  const trackY = (c, net) => chTop[c] + K.chTop + net.track * K.track;
  const stateY = s => layerTop[2 * rank[s]];

  // 12. Lines.
  const lines = new Array(trs.length);
  const linksOfLine = new Map();   // line number -> its link numbers, in link order
  links.forEach((k, ki) => { if (!linksOfLine.has(k.t)) linksOfLine.set(k.t, []); linksOfLine.get(k.t).push(ki); });
  const clean = pts => {
    const out = [];
    for (const p of pts.map(([a, b]) => [round2(a), round2(b)])) {
      if (out.length && out.at(-1)[0] === p[0] && out.at(-1)[1] === p[1]) continue;
      while (out.length > 1 && ((out.at(-2)[0] === out.at(-1)[0] && out.at(-1)[0] === p[0]) || (out.at(-2)[1] === out.at(-1)[1] && out.at(-1)[1] === p[1]))) out.pop();
      out.push(p);
    }
    return out;
  };
  const portY = (id, s) => stateY(s) + (portOff.get(id) ?? Hs[s] / 2 + (sidePorts.get(id).j - (sidePorts.get(id).count - 1) / 2) * K.sidePort);
  for (const t of trs) {
    if (t.self) {   // a loop: out of the right side, round to the right, back into the same side
      const right = edgeX(t.u, 1), lx = right + K.loopDx, yc = stateY(t.u) + loopOff.get(t.i);
      lines[t.i] = clean([[right, yc - K.loopH / 2], [lx, yc - K.loopH / 2], [lx, yc + K.loopH / 2], [right + K.arrow, yc + K.loopH / 2]]);
      continue;
    }
    // The chain from its first to its last node, downward; a going-back line is this same chain between two side ports.
    const pts = [];
    (linksOfLine.get(t.i) ?? []).forEach(ki => {
      const k = links[ki];
      // A line leaves a state at the bottom of its box (a box lower than its row's other boxes ends above the channel).
      const net = linkNet[ki], c = nodes[k.a].layer, yT = nodes[k.a].kind === 's' ? stateY(nodes[k.a].s) + Hs[nodes[k.a].s] : chTop[c], yB = chTop[c] + chH[c];
      pts.push([net.xt, yT]);
      if (net.dog) pts.push([net.xt, trackY(c, net.dog[0])], [net.dog[0].xb, trackY(c, net.dog[0])], [net.dog[0].xb, trackY(c, net.dog[1])], [net.xb, trackY(c, net.dog[1])]);
      else if (net.xt !== net.xb) pts.push([net.xt, trackY(c, net)], [net.xb, trackY(c, net)]);
      pts.push([net.xb, yB]);
    });
    if (!t.rev) { pts[pts.length - 1][1] -= K.arrow; lines[t.i] = clean(pts); continue; }
    if (laneSide.has(t.i)) {
      const a = ends.get(`${t.i}:src`), b = ends.get(`${t.i}:tgt`), lx = laneX.get(t.i), sd = a.side;
      const ya = portY(`${t.i}:src`, t.u), yb = portY(`${t.i}:tgt`, t.v);
      const head = a.free ? [[edgeX(t.u, sd), ya], [lx, ya]]
        : [[edgeX(t.u, sd), ya], [a.stub, ya], [a.stub, trackY(2 * rank[t.u] - 1, runNet.get(`${t.i}:src`))], [lx, trackY(2 * rank[t.u] - 1, runNet.get(`${t.i}:src`))]];
      const tail = b.free ? [[lx, yb]]
        : [[lx, trackY(2 * rank[t.v], runNet.get(`${t.i}:tgt`))], [b.stub, trackY(2 * rank[t.v], runNet.get(`${t.i}:tgt`))], [b.stub, yb]];
      lines[t.i] = clean([...head, ...tail, [edgeX(t.v, sd) + sd * K.arrow, yb]]);
      continue;
    }
    const sd = side.get(t.i), tops = satNodes.find(id => nodes[id].t === t.i && nodes[id].role === 'tgt'), bots = satNodes.find(id => nodes[id].t === t.i && nodes[id].role === 'src');
    const yt = portY(tops, t.v), yb = portY(bots, t.u);
    const full = [[edgeX(t.v, sd), yt], [X[tops], yt], ...pts, [X[bots], yb], [edgeX(t.u, sd), yb]].reverse();
    full[full.length - 1][0] += sd * K.arrow;
    lines[t.i] = clean(full);
  }

  // 13. Labels: squares on their rows (a going-back line's label is in the row above its source state).
  const labels = [];
  const shape = box => ({w: box.w, h: box.h, lines: box.lines, textW: box.textW, badge: box.badge, pill: box.pill, why: box.why, wx: box.wx});
  for (const nd of nodes) if (nd.kind === 'l') {
    const box = labelBox(nd.t);
    labels.push({i: nd.t, x: X[nd.id] - box.left, y: layerTop[nd.layer] + (layerH[nd.layer] - box.h) / 2, ...shape(box)});
  }
  for (const t of trs) {   // a loop's label stands right of the loop
    const box = t.self && labelBox(t.i);
    if (box) labels.push({i: t.i, x: edgeX(t.u, 1) + K.loopDx + K.loopGap, y: stateY(t.u) + loopOff.get(t.i) - box.h / 2, ...shape(box)});
  }
  for (const t of lanes) {
    const box = labelBox(t.i);
    if (!box) continue;
    const lx = laneX.get(t.i), ys = lines[t.i].filter(p => p[0] === lx).map(p => p[1]);
    const lo = Math.min(...ys) + 8 + box.h / 2, hi = Math.max(...ys) - 8 - box.h / 2, middle = Math.round((lo + hi) / 2);
    const blocked = lines.flatMap((pts, i) => i === t.i ? [] : pts.slice(1).map((q, k) => [pts[k], q]).filter(([p, q]) => p[1] === q[1] && Math.min(p[0], q[0]) < lx + box.right && Math.max(p[0], q[0]) > lx - box.left).map(([p]) => p[1]));
    let at;
    for (let d = 0; d <= Math.max(0, hi - lo) && at === undefined; d += 2)
      for (const c of [middle + d, middle - d]) if (c >= lo && c <= hi && blocked.every(b => Math.abs(c - b) >= box.h / 2 + 8)) { at = c; break; }
    if (at === undefined) throw Object.assign(new Error(`되돌아가는 선 transitions[${t.i}]의 라벨을 놓을 자리가 없습니다.`), {stage: 'layout'});
    labels.push({i: t.i, x: lx - box.left, y: at - box.h / 2, ...shape(box)});
  }
  labels.sort((a, b) => a.i - b.i);

  // 14. The picture's size: no frame, the same margin all round.
  const width = Math.ceil(rightEdge + 24);
  const height = Math.ceil(y + 24);
  const dotX = initPort[0];
  // Where the lines of a state's text sit (baselines), the stack centred between its top and bottom padding.
  const textRows = s => {
    const {kinds, steps, sum, top, bottom} = stackOf(s), b0 = stateY(s) + Hs[s] / 2 + (top - bottom) / 2 + 7 - sum / 2, at = [];
    steps.reduce((y0, step) => { at.push(y0 + step); return y0 + step; }, b0);
    const pick = kind => kinds.flatMap((k, i) => k === kind ? [at[i]] : []);
    return {nameY: at[0], valueY: pick('value')[0], descY: pick('desc'), whyY: pick('why')[0]};
  };
  const routeOf = Object.fromEntries(trs.filter(t => t.rev).map(t => [t.i, !laneSide.has(t.i) ? 'chain' : laneSide.get(t.i) < 0 ? 'left' : 'right']));
  const routes = {chain: 0, left: 0, right: 0};
  Object.values(routeOf).forEach(r => routes[r]++);
  return {
    width, height, H,
    dot: {cx: dotX, cy: dotCy, r: K.dotR}, initArrow: [[dotX, dotCy + K.dotR], [dotX, rowTop0 - K.arrow]],
    states: states.map((_, s) => ({x: boxLeft(s), y: stateY(s), w: sw[s], h: Hs[s], ...textRows(s)})),
    finals: [...finalItem].map(([i, s]) => ({i, cx: X[stateNode[s]], cy: stateY(s) + K.finalR, r: K.finalR})),
    lines, labels, reversed: trs.filter(t => t.rev).map(t => t.i),
    legend: {guard: input.transitions.some(t => t.guard !== undefined), action: input.transitions.some(t => t.action !== undefined)},
    summary: {layers: L + 1, nodes: nodes.length, loops: trs.filter(t => t.self).length, finals: finalItem.size, routes, routeOf, tracks: channelTracks, doglegs, forcedTracks},
  };
}

// Crossings between different lines in a drawing (perpendicular, strictly inside both segments); `only` limits the
// count to the crossings that involve that line.
function crossingsOf(lines, only) {
  const segs = pts => pts.slice(1).map((b, i) => [pts[i], b]).filter(([a, b]) => a[0] !== b[0] || a[1] !== b[1]);
  let count = 0;
  const parts = lines.map(segs);
  for (let a = 0; a < lines.length; a++) for (let b = a + 1; b < lines.length; b++) {
    if (only !== undefined && a !== only && b !== only) continue;
    for (const [p, r] of parts[a]) for (const [q, u] of parts[b]) {
      const pv = Math.abs(p[0] - r[0]) < .5, qv = Math.abs(q[0] - u[0]) < .5;
      if (pv === qv) continue;
      const [v, h] = pv ? [[p, r], [q, u]] : [[q, u], [p, r]];
      if (v[0][0] > Math.min(h[0][0], h[1][0]) + .5 && v[0][0] < Math.max(h[0][0], h[1][0]) - .5 && h[0][1] > Math.min(v[0][1], v[1][1]) + .5 && h[0][1] < Math.max(v[0][1], v[1][1]) - .5) count++;
    }
  }
  return count;
}

function lengthOf(pts) { return pts.slice(1).reduce((sum, q, i) => sum + Math.abs(q[0] - pts[i][0]) + Math.abs(q[1] - pts[i][1]), 0); }

// A line going back up is drawn as a chain beside the states, through the outside lane on the left, or through the one
// on the right. Start with all chains; then for each going-back line in input order (two rounds) draw the three
// ways, the other lines keeping their choice, and keep the cheapest (`score`); ties go to the chain, then left, then
// right. No randomness: the same input gives the same drawing.
export function layoutState(input, m) {
  // One placement per distinct set of lane choices: the second round meets the same sets the first round already drew
  // (a drawing depends only on the set), so each is drawn once. A set with no room for a label is remembered as null.
  const drawn = new Map();
  const once = laneSide => {
    const key = [...laneSide].sort((a, b) => a[0] - b[0]).join(';');
    if (!drawn.has(key)) {
      try { drawn.set(key, layoutOnce(input, m, laneSide)); } catch (error) { if (error.stage !== 'layout') throw error; drawn.set(key, null); }   // only an expected "no room" skips the way
    }
    return drawn.get(key);
  };
  let laneSide = new Map(), geo = layoutOnce(input, m, laneSide);
  drawn.set('', geo);
  // cost = 300 per crossing on this line + its length; a chain that crosses anything is charged 100 more (it is left
  // in the middle of the drawing, between the states, where an outside lane would not touch them). Then the
  // crossings of the whole drawing.
  const score = (g, i, choice) => {
    const own = crossingsOf(g.lines, i);
    return [own * 300 + lengthOf(g.lines[i]) + (choice === 0 && own ? 100 : 0), crossingsOf(g.lines)];
  };
  const less = (a, b) => { for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return a[k] < b[k]; return false; };
  for (let round = 0; round < 2; round++) for (const i of geo.reversed) {
    const now = laneSide.get(i) ?? 0;
    let best;
    for (const [rank, choice] of [0, -1, 1].entries()) {
      let trial = laneSide, g = geo;
      if (choice !== now) {
        trial = new Map(laneSide);
        if (choice) trial.set(i, choice); else trial.delete(i);
        g = once(trial);
        if (!g) continue;
      }
      const sc = [...score(g, i, choice), rank];
      if (!best || less(sc, best.sc)) best = {laneSide: trial, geo: g, sc};
    }
    ({laneSide, geo} = best);
  }
  return geo;
}
