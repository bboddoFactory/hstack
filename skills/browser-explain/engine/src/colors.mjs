// Every colour of every diagram, by role (DESIGN.md "어두운 모드와 처음 배율"). A picture defines them once, in its own
// <style> (CSS variables on its root svg, with the dark values under prefers-color-scheme), and the drawing code only
// names roles: C.line is `var(--line)`. Each root svg carries the class below so that several pictures in one page, and
// the legend samples the viewer copies out, take the same values without touching any other svg of the page.
// [light, dark]. Two roles may share a light value (line and edge are both #718095) because they differ in the dark.
export const ROLES = {
  paper: ['#fff', '#0b0c0c'],            // background, box faces, the patch under a text
  ink: ['#17202c', '#fff'],              // text
  muted: ['#526173', '#b1b4b6'],         // secondary text
  line: ['#718095', '#b1b4b6'],          // lines, arrowheads, lifelines
  edge: ['#718095', '#8f979b'],          // borders of boxes, boundaries, frames
  result: ['#8b96a5', '#8f979b'],        // result / return lines and their arrowheads
  soft: ['#d6dde5', '#505a5f'],          // card borders, dividers, lane edges
  alt: ['#edf1f5', '#1f2325'],           // grey faces (external, person, lane head, name tags)
  core: ['#2f6fb0', '#367fc9'],          // core
  new: ['#2e7d4f', '#348e5a'],           // new / changed
  onAccent: ['#fff', '#0b0c0c'],         // text on a core or new face
  note: ['#fff5df', '#342b19'],          // undecided face
  noteEdge: ['#a07b36', '#d5b477'],      // undecided border
  noteInk: ['#67430b', '#f4d49a'],       // undecided text
  loopOrange: ['#c2410c', '#f15d0e'],    // flowchart loop lines, by track from the inside
  loopPurple: ['#7b2fbe', '#a56cda'],
};
export const C = Object.fromEntries(Object.keys(ROLES).map(role => [role, `var(--${role.replace(/[A-Z]/g, c => '-' + c.toLowerCase())})`]));
export const ROOT_CLASS = 'hd';
const declare = index => Object.entries(ROLES).map(([role, values]) => `${C[role].slice(4, -1)}:${values[index]}`).join(';');
export const COLOR_STYLE = `svg.${ROOT_CLASS}{${declare(0)}}@media (prefers-color-scheme:dark){svg.${ROOT_CLASS}{${declare(1)}}}`;
// A page that measures boxes outside any picture needs the roles too: a border written with an undefined variable is
// no border at all, and the box would be measured 3px too small.
export const MEASURE_STYLE = `body{${declare(0)}}`;
// The engine's own checks read the light values of the roles, whatever the scheme of the machine it runs on; the picture
// itself follows its reader's scheme. Every renderer pins its page to light before it measures and checks.
export const pinLight = page => page.emulateMediaFeatures([{name: 'prefers-color-scheme', value: 'light'}]);
// What the browser-side drawing code receives (it cannot import).
export const colors = {C, style: COLOR_STYLE, root: ROOT_CLASS};
