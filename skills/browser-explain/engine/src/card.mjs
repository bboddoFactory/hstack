import {C} from './colors.mjs';

// This function runs inside Chrome for both measurement and final SVG creation.
export function createCard(doc, node, font, minHeight = 0) {
  const html = 'http://www.w3.org/1999/xhtml';
  const card = doc.createElementNS(html, 'div');
  card.setAttribute('class', 'card' + (node.inside === null ? ' external' : '') + (node.change === 'new' ? ' new' : node.change === 'removed' ? ' removed' : ''));
  card.style.fontFamily = JSON.stringify(font);
  if (minHeight) card.style.minHeight = `${minHeight}px`;
  const add = (tag, cls, text) => {
    const el = doc.createElementNS(html, tag);
    if (cls) el.setAttribute('class', cls);
    el.textContent = text;
    card.append(el);
    return el;
  };
  add('p', 'kind', node.kind);
  add('h3', '', node.name);
  const description = add('p', 'description', '');
  (Array.isArray(node.description) ? node.description : [node.description]).forEach((text, i) => {
    if (i) description.append(doc.createElementNS(html, 'br'));
    description.append(doc.createTextNode(text));
  });
  if (node.undecided !== undefined) add('p', 'why', node.undecided);
  if (node.implementation) add('p', 'code', node.implementation.join(', '));
  return card;
}

// The block of one relation: [미정 pill] the label [change badge] in a row, the reason of an undecided one under it.
// (The label itself stays a plain element holding only the label.) Runs inside Chrome like createCard.
export function createBlock(doc, edge, index, font) {
  const html = 'http://www.w3.org/1999/xhtml';
  const make = (tag, cls, text) => {
    const el = doc.createElementNS(html, tag);
    if (cls) el.setAttribute('class', cls);
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const block = make('div', 'block'), row = make('div', 'row'), label = make('div', 'label', edge.label);
  block.setAttribute('data-edge-block-index', index);
  block.style.fontFamily = JSON.stringify(font);
  label.setAttribute('data-edge-label-index', index);
  if (edge.change === 'removed') label.classList.add('removed');
  if (edge.undecided !== undefined) row.append(make('span', 'pill', '미정'));
  row.append(label);
  if (edge.change) row.append(make('span', `badge ${edge.change}`, { new: '새로', changed: '바뀜', removed: '없어짐' }[edge.change]));
  block.append(row);
  if (edge.undecided !== undefined) block.append(make('div', 'why', edge.undecided));
  return block;
}
export const cardCss =
    `*{box-sizing:border-box} .card{width:280px;min-height:240px;padding:15px 17px;border:1.5px solid ${C.soft};border-radius:7px;background:${C.paper};color:${C.ink};line-height:1.45;word-break:keep-all;overflow-wrap:anywhere} .card.new{border-color:${C.new};border-width:2px} .card.removed{border-style:dashed} .card.removed h3{color:${C.muted};text-decoration:line-through} .kind{font-size:14px;color:${C.muted};margin:0 0 7px} h3{font-size:21px;line-height:1.3;margin:0 0 13px} .description{font-size:17px;margin:0;line-height:1.45} .why{font-size:14px;font-weight:500;color:${C.noteInk};margin:4px 0 0;line-height:1.45} .code{font-size:14px;margin:16px 0 0;padding-top:10px;border-top:1px solid ${C.soft};overflow-wrap:anywhere}`;
// A relation's block: the label (as before, max 220px) between its pill and badge; the reason under, as wide as the row.
export const blockCss =
    `.block{display:inline-block;width:max-content;max-width:300px;text-align:center;font-size:15px;color:${C.ink}} .row{display:flex;justify-content:center;align-items:flex-start;gap:6px} .label{display:inline-block;width:max-content;max-width:220px;font-size:15px;font-weight:550;line-height:1.45;color:${C.ink};word-break:keep-all;overflow-wrap:anywhere} .label.removed{color:${C.muted};text-decoration:line-through} .pill,.badge{flex:none;box-sizing:border-box;height:24px;line-height:24px;border-radius:12px;padding:0 7.5px;font-size:14px;font-weight:650} .pill{background:${C.note};border:1.5px solid ${C.noteEdge};color:${C.noteInk};line-height:21px} .badge{padding:0 8px;background:${C.new};color:${C.onAccent}} .badge.removed{background:${C.paper};border:1px solid ${C.edge};color:${C.muted};line-height:22px} .why{max-width:220px;margin:2px auto 0;font-size:14px;font-weight:500;line-height:1.45;color:${C.noteInk};word-break:keep-all;overflow-wrap:anywhere}`;
