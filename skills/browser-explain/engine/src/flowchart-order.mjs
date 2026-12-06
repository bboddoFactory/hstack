// The picture reads top to bottom in steps order. An edge to an earlier step in the list is a loop (it goes back);
// validate (input check) and the layout (drawing) both ask these two functions, so they cannot disagree.
export const loopEdges = input => {
  const at = new Map(input.steps.map((s, i) => [s.id, i]));
  return new Set(input.edges.map((e, i) => at.get(e.to) < at.get(e.from) ? i : -1).filter(i => i >= 0));
};

// A loop must be a way back: its target leads forward (by edges that are not loops) to its source.
export const loopsWithoutWayBack = input => {
  const loops = loopEdges(input), forward = new Map();
  input.edges.forEach((e, i) => { if (!loops.has(i)) forward.set(e.from, [...(forward.get(e.from) || []), e.to]); });
  return [...loops].filter(i => {
    const seen = new Set([input.edges[i].to]), todo = [input.edges[i].to];
    while (todo.length) for (const next of forward.get(todo.pop()) || []) if (!seen.has(next)) { seen.add(next); todo.push(next); }
    return !seen.has(input.edges[i].from);
  });
};
