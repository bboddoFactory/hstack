// Seeded random flows for the flowchart fuzz test (task 흐름도-엔진, final review 2026-11-18). Taken from reviewer 2's
// harness: start, then tasks, decisions with 2-3 ways (a task run, an end, or a loop back to an earlier step) and
// parallel fork/join, 2-6 lanes. 'mixed' puts a note on 15% of tasks and a change mark on 6% of steps and edges;
// 'change' marks 25%. Same seed, same input. The layer 4 and 6 fuzz runs were one-off and never put a note in a cell
// or a change mark on an inner loop, which is how two engine failures got through.
const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const WORDS = ['대본', '초안', '확인', '검토', '장면', '코드', '렌더', '음성', '업로드', '브리프', '결정', '자료', '정리', '요청', '다시', '패널', '평가', '기록', '실행', '판정', '사례', '준비', '보고', '수정'];
export function gen(seed, profile = 'mixed') {
  const R = rng(seed), int = n => Math.floor(R() * n), pick = a => a[int(a.length)], chance = p => R() < p;
  const phrase = (min, max) => Array.from({length: min + int(max - min + 1)}, () => pick(WORDS)).join(' ');
  const nL = 2 + int(5);
  const lanes = Array.from({length: nL}, (_, k) => ({id: `L${k}`, name: `${pick(['사용자', '메인', '에이전트', '도구', '패널', '서버'])} ${k}`}));
  const steps = [], edges = [];
  let n = 0;
  const plain = profile === 'plain' || profile === 'big' || profile === 'long';   // no notes, no change marks
  const changed = () => plain ? undefined : profile === 'change' ? (chance(.25) ? pick(['new', 'changed', 'removed']) : undefined) : (chance(.06) ? pick(['new', 'changed', 'removed']) : undefined);
  const add = (kind, extra = {}) => {
    const s = {id: `${kind[0]}${n++}`, kind, lane: `L${int(nL)}`, ...extra};
    if (kind === 'task') { s.name = phrase(1, profile === 'long' ? 6 : 3); if (chance(.5)) s.number = String(n); if (!plain && chance(.15)) s.note = '? ' + phrase(2, 6); }
    if (kind === 'decision') { s.name = phrase(1, profile === 'long' ? 5 : 2) + '?'; if (chance(.4)) s.number = String(n); }
    if (kind === 'start' || kind === 'end') if (chance(.6)) s.name = phrase(1, 2);
    const c = changed(); if (c) s.change = c;
    steps.push(s); return s.id;
  };
  const link = (from, to, label) => { const e = {from, to}; if (label) e.label = label; const c = changed(); if (c) e.change = c; edges.push(e); };
  const lbl = () => profile === 'long' && chance(.3) ? phrase(3, 6) : phrase(1, 2);
  const spine = [];   // steps that lead forward to the current frontier (loop targets)
  let frontier = [{id: add('start')}];
  const connect = to => { for (const f of frontier) link(f.id, to, f.label); frontier = [{id: to}]; spine.push(to); };
  const target = profile === 'big' ? 45 : 10 + int(20);
  while (steps.length < target) {
    const r = R();
    if (r < .4) connect(add('task'));
    else if (r < .8) {
      const d = add('decision'); connect(d);
      const k = 2 + (chance(.25) ? 1 : 0), next = [];
      for (let b = 0; b < k; b++) {
        const label = lbl(), what = R();
        if (what < .3 && spine.length > 2) { const t = pick(spine.slice(0, -1).filter(id => !id.startsWith('s'))); if (t) { link(d, t, label + ' 다시'); continue; } }
        if (what < .45 && b > 0) { const e = add('end'); link(d, e, label); continue; }
        let last = d, lab = label;
        for (let j = 0, m = 1 + int(2); j < m; j++) { const t = add('task'); link(last, t, lab); lab = undefined; last = t; }
        next.push({id: last});
      }
      if (!next.length) { const t = add('task'); link(d, t, '그 외'); next.push({id: t}); }
      frontier = next;
    } else {
      const p = add('parallel'); connect(p);
      const k = 2 + int(2), next = [];
      for (let b = 0; b < k; b++) { let last = p; for (let j = 0, m = 1 + int(2); j < m; j++) { const t = add('task'); link(last, t); last = t; } next.push({id: last}); }
      const j = add('parallel'); for (const f of next) link(f.id, j); frontier = [{id: j}]; spine.push(j);
    }
  }
  const e = add('end'); for (const f of frontier) link(f.id, e, f.label);
  return {diagram: 'flowchart', title: `무작위 흐름 ${seed}`, lanes, steps, edges};
}
