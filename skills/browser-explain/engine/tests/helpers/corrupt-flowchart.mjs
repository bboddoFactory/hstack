// Test-only fault injection for the flowchart: damages the serialized SVG so the engine's final check must fail.
// The failure is the engine's, not the input's, so the agent gets ENGINE_FAILED and the details go to --log only.
import cdp from '../../../scripts/cdp.cjs';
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
        if (mode === 'disconnect') {
          // One edge's line replaced by a short stub far below its steps: the edge is still listed, but joins nothing.
          const line = doc.querySelector('path[data-edge]');
          const [x, y] = line.getAttribute('d').match(/-?[\d.]+/g).map(Number);
          line.setAttribute('d', `M ${x} ${y + 600} L ${x + 20} ${y + 600}`);
        } else if (mode === 'wrong-target') {
          // The first edge claims to end at another step: a tidy drawing that says something the input never said.
          const line = doc.querySelector('path[data-edge]'), steps = [...doc.querySelectorAll('[data-step]')].map(s => s.getAttribute('data-step'));
          line.setAttribute('data-to', steps.find(s => s !== line.getAttribute('data-to') && s !== line.getAttribute('data-from')));
        } else {
          const text = [...doc.querySelectorAll('text')].find(t => !t.closest('defs'));
          text.setAttribute('font-size', '9');
          text.style && text.style.removeProperty && text.style.removeProperty('font-size');
        }
        return new XMLSerializer().serializeToString(doc.documentElement);
      }, {svg: result, mode: process.env.DIAGRAM_FLOW_FAULT || 'tiny-text'});
    };
    return page;
  };
  return browser;
};
