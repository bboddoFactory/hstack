// Test-only fault injection for the state-machine diagram: damages the serialized SVG so the engine's final check
// must fail. The failure is the engine's, not the input's: the agent gets ENGINE_FAILED, details go to --log only.
// Mode from DIAGRAM_STATE_FAULT:
//   reverse   one transition's path drawn backwards (its arrowhead now sits at the "from" state)
//   drop-part one label loses its guard or action part (the words no longer match the input)
//   tiny-text one text drawn at 9px
//   marker-empty / marker-missing   the arrowhead not drawn
//   marker-reverse   the arrowhead's triangle mirrored so it points back along the line (the drawing really changes)
//   marker-zero      the arrowhead marker drawn at zero size (shape still there, nothing visible)
// DIAGRAM_STATE_FAULT_DUMP=<file> also writes the damaged SVG there, so a test can check the damage is visible.
//   label-move / name-move / dot-move   a label off its line, a name out of its box, the start dot off its arrow
//   badge-word / badge-drop / badge-move   a change badge saying the wrong word, missing, or moved off its name or label
import cdp from '../../../scripts/cdp.cjs';
import {writeFileSync} from 'node:fs';
const connect = cdp.connect.bind(cdp);
cdp.connect = async (...args) => {
  const browser = await connect(...args), newPage = browser.newPage.bind(browser);
  browser.newPage = async (...pageArgs) => {
    const page = await newPage(...pageArgs), evaluate = page.evaluate.bind(page);
    page.evaluate = async (fn, ...values) => {
      const result = await evaluate(fn, ...values);
      if (typeof result !== 'string' || !result.startsWith('<svg')) return result;
      return await evaluate(({svg, mode}) => {
        const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
        if (mode === 'reverse') {
          const line = doc.querySelector('path[data-transition]');
          const pts = [...line.getAttribute('d').matchAll(/([MLHV])([^MLHVZ]*)/g)];
          let x = 0, y = 0; const abs = [];
          for (const [, c, rest] of pts) { const v = rest.trim().split(/[\s,]+/).filter(Boolean).map(Number);
            if (c === 'H') for (const a of v) { x = a; abs.push([x, y]); } else if (c === 'V') for (const a of v) { y = a; abs.push([x, y]); }
            else for (let i = 0; i < v.length; i += 2) { x = v[i]; y = v[i + 1]; abs.push([x, y]); } }
          abs.reverse();
          line.setAttribute('d', 'M ' + abs.map(p => p.join(' ')).join(' L '));
          line.setAttribute('data-head', abs.at(-1).join(','));
        } else if (mode === 'marker-empty') {
          // The arrowhead shape is gone: the line still says url(#...) but nothing is drawn at its end.
          doc.querySelectorAll('marker > *').forEach(n => n.remove());
        } else if (mode === 'marker-missing') {
          // Every line points at a marker that does not exist.
          doc.querySelectorAll('[marker-end]').forEach(p => p.setAttribute('marker-end', 'url(#nowhere)'));
        } else if (mode === 'marker-reverse') {
          // The triangle is mirrored left to right inside its marker: same box, tip now on the line's side.
          doc.querySelectorAll('marker path, marker polygon').forEach(shape => {
            const attr = shape.tagName === 'path' ? 'd' : 'points', v = shape.getAttribute(attr);
            const xs = [...v.matchAll(/(-?[\d.]+)[\s,]+(-?[\d.]+)/g)].map(m => +m[1]), sum = Math.min(...xs) + Math.max(...xs);
            shape.setAttribute(attr, v.replace(/(-?[\d.]+)([\s,]+)(-?[\d.]+)/g, (_, x, sep, y) => `${sum - +x}${sep}${y}`));
          });
        } else if (mode === 'marker-zero') {
          doc.querySelectorAll('marker').forEach(m => { m.setAttribute('markerWidth', '0'); m.setAttribute('markerHeight', '0'); });
        } else if (mode === 'label-move') {
          // One label moved 80px down, away from its own line, into empty space.
          const g = doc.querySelector('[data-transition-label]');
          g.setAttribute('transform', `${g.getAttribute('transform') || ''} translate(0,80)`.trim());
        } else if (mode === 'name-move') {
          // One state's name moved 240px right, out of its box.
          const t = doc.querySelector('[data-state-name]');
          t.setAttribute('transform', `${t.getAttribute('transform') || ''} translate(240,0)`.trim());
        } else if (mode === 'dot-move') {
          // The start dot moved away from the start arrow.
          const c = doc.querySelector('circle[data-initial]');
          c.setAttribute('cx', String(Number(c.getAttribute('cx')) - 60));
        } else if (mode === 'badge-word') {
          const t = doc.querySelector('[data-change-badge] text'); t.textContent = t.textContent === '새로' ? '바뀜' : '새로';
        } else if (mode === 'badge-drop') {
          doc.querySelector('[data-change-badge]:not(defs *)').remove();
        } else if (mode === 'badge-move') {
          const g = doc.querySelector('[data-change-badge]:not(defs *)');
          g.setAttribute('transform', `${g.getAttribute('transform') || ''} translate(0,60)`.trim());
        } else if (mode === 'drop-part') {
          const part = doc.querySelector('[data-part="guard"], [data-part="action"]');
          part.remove();
        } else {
          const text = doc.querySelector('text');
          text.setAttribute('font-size', '9');
          text.style && text.style.removeProperty && text.style.removeProperty('font-size');
        }
        return new XMLSerializer().serializeToString(doc.documentElement);
      }, {svg: result, mode: process.env.DIAGRAM_STATE_FAULT || 'tiny-text'}).then(svg => { if (process.env.DIAGRAM_STATE_FAULT_DUMP) writeFileSync(process.env.DIAGRAM_STATE_FAULT_DUMP, svg); return svg; });
    };
    return page;
  };
  return browser;
};
