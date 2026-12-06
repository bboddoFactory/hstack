// Marks every diagram kind shares (DESIGN.md "그림 위 표시"): a short description under a box's name, an "undecided"
// pill with its reason on a box or a line, and the change marks. The input checks and the numbers live here (colours: colors.mjs); each kind
// draws them in its own layer (the browser-side code is stringified, so it repeats these few values).
export const CHANGES = ['new', 'changed', 'removed'];
export const MARK = {pillHeight: 24, pillRadius: 12, inset: 14, undecidedWord: '미정'};   // the colours are roles of colors.mjs

// description: one string or a list of strings (a list is one line each)
export const descriptionLines = value => value === undefined ? [] : Array.isArray(value) ? value : [value];

// The three input checks, built on the caller's own `bad` (throws INVALID_INPUT) and `text` (checks one string).
export function markChecks({bad, text}) {
  return {
    description(value, at) {
      if (typeof value === 'string') return text(value, at);
      if (!Array.isArray(value) || !value.length || value.length > 100) bad(at, 'description은 문구 하나 또는 문구 목록이어야 합니다.');
      value.forEach((line, i) => text(line, `${at}[${i}]`));
    },
    undecided(value, at) {
      if (typeof value !== 'string' || !value.trim().length || value.length > 4000)
        bad(`${at}`, 'undecided에는 아직 정하지 않은 이유를 공백이 아닌 문구로 적어야 합니다.');
    },
    change(value, at) {
      if (value !== undefined && !CHANGES.includes(value)) bad(at, '변경 상태가 올바르지 않습니다.');
    },
  };
}
