// Test-only fault injection for ERD: damages the serialized SVG so the engine's final check must fail.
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
          // One relation's line replaced by a short stub far from its tables: both end marks stay, nothing joins them.
          const line = doc.querySelector('path[data-relation]');
          const [x, y] = line.getAttribute('d').match(/-?[\d.]+/g).map(Number);
          line.setAttribute('d', `M ${x} ${y + 400} L ${x + 20} ${y + 400}`);
        } else if (mode === 'drop-trunks') {
          // Merged entries removed: the merged relations stop short of the key row.
          doc.querySelectorAll('path[data-trunk]').forEach(t => t.remove());
        } else if (mode === 'parallel') {
          // A copy of one relation's line, 2px below it, claimed by another relation: two lines running together.
          const lines = [...doc.querySelectorAll('path[data-relation]')];
          const other = lines.find(l => l.getAttribute('data-relation') !== lines[0].getAttribute('data-relation'));
          const copy = lines[0].cloneNode(true);
          copy.setAttribute('data-relation', other.getAttribute('data-relation'));
          copy.setAttribute('transform', 'translate(0,2)');
          lines[0].after(copy);
        } else if (mode === 'wrong-column') {
          // The first relation's "to" end, its mark and its line moved down one row to the next column of the same table:
          // a drawing that is whole and tidy in itself but joins a column the input never named.
          const to = doc.querySelector('[data-end="to"]'), from = doc.querySelector(`[data-end="from"][data-relations="${to.getAttribute('data-relations')}"]`);
          const [x, y] = to.getAttribute('data-port').split(',').map(Number), [fx, fy] = from.getAttribute('data-port').split(',').map(Number);
          const next = [...doc.querySelectorAll(`[data-column^="${to.getAttribute('data-end-table')}."]`)].map(c => c.getAttribute('data-column').split('.')[1]);
          to.setAttribute('transform', 'translate(0,30)');
          to.setAttribute('data-port', `${x},${y + 30}`);
          to.setAttribute('data-end-column', next[next.indexOf(to.getAttribute('data-end-column')) + 1]);
          doc.querySelector(`path[data-relation="${to.getAttribute('data-relations')}"]`).setAttribute('d', `M ${fx} ${fy} L ${(x + fx) / 2} ${fy} L ${(x + fx) / 2} ${y + 30} L ${x} ${y + 30}`);
        } else if (mode === 'wrong-count') {
          // The first relation's two ends trade their counts: every mark is drawn, but "one" and "many" are the wrong way round.
          const to = doc.querySelector('[data-end="to"]'), from = doc.querySelector(`[data-end="from"][data-relations="${to.getAttribute('data-relations')}"]`);
          const a = to.getAttribute('data-count'), b = from.getAttribute('data-count');
          to.setAttribute('data-count', b); from.setAttribute('data-count', a);
        } else {
          const text = doc.querySelector('text');
          text.setAttribute('font-size', '9');
          text.style && text.style.removeProperty && text.style.removeProperty('font-size');
        }
        return new XMLSerializer().serializeToString(doc.documentElement);
      }, {svg: result, mode: process.env.DIAGRAM_ERD_FAULT || 'tiny-text'});
    };
    return page;
  };
  return browser;
};
