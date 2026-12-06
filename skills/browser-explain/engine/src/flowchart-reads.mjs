// The one rule for a word (a label, a change badge) beside a line, kept while laying out and again on the finished SVG:
// the layout imports `readsTools`, the browser-side check gets its source (like domTools), so the two cannot drift apart.
//
// A word is read as belonging to the nearest line. So it stands within 14px of a piece only its own line runs along (a stem
// shared with other lines says nothing about one of them), and every other line is at least 8px further away. Lines that
// leave the same step are held to this at every piece, shared ones too. The one allowance: an arrival label of a loop may
// stand close to a line of another colour (colour and label together tell the loops apart); the same colour must be spaced.
//
// Edges here are {i, from, segs: [[[x, y], [x, y]], ...], color, loop}; a box is {x, y, w, h}.
export function readsTools() {
  const horizontal = ([a, b]) => Math.abs(a[1] - b[1]) < .5;
  const dist = ([a, b], r) => Math.hypot(Math.max(0, r.x - Math.max(a[0], b[0]), Math.min(a[0], b[0]) - (r.x + r.w)), Math.max(0, r.y - Math.max(a[1], b[1]), Math.min(a[1], b[1]) - (r.y + r.h)));
  // The pieces of segment sg that no segment of `others` runs along (same level or column within 3px), in sg's direction.
  const exclusive = (sg, others) => {
    const h = horizontal(sg), k = h ? 0 : 1, fix = sg[0][1 - k];
    let pieces = [[Math.min(sg[0][k], sg[1][k]), Math.max(sg[0][k], sg[1][k])]];
    for (const o of others) {
      if (horizontal(o) !== h || Math.abs(o[0][1 - k] - fix) >= 3) continue;
      const [c0, c1] = [Math.min(o[0][k], o[1][k]), Math.max(o[0][k], o[1][k])];
      pieces = pieces.flatMap(([a, b]) => (c1 <= a || c0 >= b) ? [[a, b]] : [[a, Math.max(a, c0)], [Math.min(b, c1), b]].filter(([x, y]) => y - x > 1));
    }
    const dir = Math.sign(sg[1][k] - sg[0][k]);
    return pieces.map(([a, b]) => { const [u, v] = dir > 0 ? [a, b] : [b, a]; return h ? [[u, fix], [v, fix]] : [[fix, u], [fix, v]]; });
  };
  // For one edge among the others: its own pieces, and a function that tells whether a box reads as this edge's.
  const readsOf = (own, edges) => {
    const others = edges.filter(o => o.i !== own.i), all = others.flatMap(o => o.segs);
    const mine = own.segs.flatMap(sg => exclusive(sg, all));
    const apart = others.map(o => ({o, own: o.segs.flatMap(sg => exclusive(sg, own.segs)), sibling: o.from === own.from}));
    const verdict = box => {
      const dOwn = Math.min(Infinity, ...mine.map(sg => dist(sg, box)));
      if (!(dOwn <= 14)) return {ok: false, why: `자기만 쓰는 토막에서 ${Math.round(dOwn)}px`};
      for (const {o, own: pieces, sibling} of apart) {
        if (sibling && Math.min(...o.segs.map(sg => dist(sg, box))) < dOwn + 8) return {ok: false, why: `같은 출발의 다른 갈래 선과 구별되지 않습니다: edges[${o.i}]`};
        if (Math.min(Infinity, ...pieces.map(sg => dist(sg, box))) < dOwn + 8 && !(own.loop && o.color !== own.color)) return {ok: false, why: `다른 선보다 8px 이상 가깝지 않습니다: edges[${o.i}]${o.color === own.color ? ' (같은 색)' : ''}`};
      }
      return {ok: true, dOwn};
    };
    return {mine, verdict};
  };
  return {exclusive, readsOf};
}
