// Counts places where two different relation wires cross each other in a saved C4 SVG.
// A crossing is a horizontal segment of one wire and a vertical segment of another meeting strictly inside both.
export function crossings(svg) {
  const wires = [...svg.matchAll(/<path\b[^>]*data-from="[^"]*"[^>]*>/g)].map(m => {
    const d = m[0].match(/\sd="([^"]*)"/)[1];
    const pts = [...d.matchAll(/[ML]\s*(-?[\d.]+)[ ,]+(-?[\d.]+)/g)].map(p => ({x: +p[1], y: +p[2]}));
    return pts.slice(1).map((q, i) => ({a: pts[i], b: q}));
  });
  const inner = (v, lo, hi) => v > Math.min(lo, hi) + 0.5 && v < Math.max(lo, hi) - 0.5;
  let n = 0;
  for (let i = 0; i < wires.length; i++) for (let j = i + 1; j < wires.length; j++)
    for (const s of wires[i]) for (const t of wires[j]) {
      const [h, v] = s.a.y === s.b.y && t.a.x === t.b.x ? [s, t] : t.a.y === t.b.y && s.a.x === s.b.x ? [t, s] : [];
      if (h && inner(v.a.x, h.a.x, h.b.x) && inner(h.a.y, v.a.y, v.b.y)) n++;
    }
  return n;
}
