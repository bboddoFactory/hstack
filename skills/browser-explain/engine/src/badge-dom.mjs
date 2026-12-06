// The change badge (새로·바뀜·없어짐) shared by every diagram kind: its words, its width, and how it is drawn. DESIGN.md
// 「범례·변경 표시」 is the original; where a badge goes and how a finished drawing is checked stay with each engine.
// The function is stringified and evaluated inside Chrome (like domTools), so it must stay self-contained; Node may
// call it too, for the words.
export function badgeTools() {
  const WORD = {new: '새로', changed: '바뀜', removed: '없어짐'};

  // width(word, size, weight) is the engine's own text measurer. A badge is the word's width rounded up, plus 16.
  const badgeWidths = (width, size = 14) => Object.fromEntries(Object.entries(WORD).map(([change, word]) => [change, Math.ceil(width(word, size, 650)) + 16]));

  // el(tag, attrs, parent) and text(parent, content, x, y, size, weight, fill, attrs) are the engine's own drawing helpers;
  // C is the engine's colour roles (src/colors.mjs).
  // Green with white words (new, changed), white with a grey rim and grey words (removed). `target` marks it as the badge
  // of that item; without one it is a legend badge. `bare` skips the wrapping group (the caller's parent is it). The shared
  // look is 24 high with 14px words (DESIGN.md 「그림 위 표시」); `height`, `size` and `dy` (the words' baseline below the
  // middle) are there for what is still drawn differently: a legend badge is 15px, a flowchart line's badge 22 high.
  const badgeDrawer = ({el, text, C}) => (parent, change, x, y, w, {size = 14, height = 24, dy = 4.48, target, bare = false} = {}) => {
    const removed = change === 'removed', g = bare ? parent : el('g', target ? {'data-change-badge': target} : {}, parent);
    el('rect', {x, y, width: w, height, rx: height / 2, fill: removed ? C.paper : C.new, ...(removed ? {stroke: C.edge} : {})}, g);
    text(g, WORD[change], x + w / 2, y + height / 2 + dy, size, 650, removed ? C.muted : C.onAccent, {'text-anchor': 'middle'});
  };

  return {WORD, badgeWidths, badgeDrawer};
}
