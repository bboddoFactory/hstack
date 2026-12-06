// Test-only producer fault injection. The CLI must reject the damaged SVG.
import cdp from '../../../scripts/cdp.cjs';
import {appendFile} from 'node:fs/promises';

const connect = cdp.connect.bind(cdp);
cdp.connect = async (...args) => {
  const browser = await connect(...args);
  const newPage = browser.newPage.bind(browser);
  browser.newPage = async (...pageArgs) => {
    const page = await newPage(...pageArgs);
    const evaluate = page.evaluate.bind(page);
    page.evaluate = async (fn, ...values) => {
      const result = await evaluate(fn, ...values);
      if (typeof result !== 'string' || !result.startsWith('<svg')) return result;
      const mode = process.env.DIAGRAM_TEST_CORRUPTION;
      const corrupted = await evaluate(({svg, mode}) => {
        const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
        if (mode === 'duplicate-edge') {
          const paths = [...doc.querySelectorAll('[data-edge-index]')];
          paths.at(-1).replaceWith(paths[0].cloneNode(true));
        } else if (mode === 'duplicate-label') {
          const labels = [...doc.querySelectorAll('[data-edge-label-index]')];
          labels.at(-1).setAttribute('data-edge-label-index', labels[0].getAttribute('data-edge-label-index'));
          labels.at(-1).textContent = labels[0].textContent;
        } else if (mode === 'empty-arrow') {
          doc.querySelector('marker#arrow path').setAttribute('d', '');
        } else throw new Error(`Unknown test corruption: ${mode}`);
        return new XMLSerializer().serializeToString(doc.documentElement);
      }, {svg: result, mode});
      await appendFile(process.env.DIAGRAM_TEST_CORRUPTION_LOG, JSON.stringify({mode, changed: corrupted !== result}) + '\n');
      return corrupted;
    };
    return page;
  };
  return browser;
};
