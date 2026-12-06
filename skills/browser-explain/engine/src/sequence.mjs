import {domTools} from './c4-dom.mjs';
import {badgeTools} from './badge-dom.mjs';
import {colors, pinLight} from './colors.mjs';

// Sequence diagrams share the CLI's browser, timeout and atomic save lifecycle.
export async function renderSequence(page, input, font) {
  await pinLight(page);
  await page.setViewport({ width: 2400, height: 1600, deviceScaleFactor: 2 });
  await page.setContent('<!doctype html><body></body>');
  const messages = [], conditions = [];
  const kinds = ['alt', 'opt', 'loop', 'par', 'break'];
  const names = { call: '호출', return: '반환', async: '비동기 호출' };
  const meanings = { call: '응답을 기다림', return: '돌려줌', async: '보내고 기다리지 않음', store: '원통은 데이터 저장소', alt: '조건별 대안', opt: '조건이 맞을 때만', loop: '반복', par: '동시에', break: '조건이면 나머지 건너뜀' };
  const changeWords = badgeTools().WORD;
  Object.assign(meanings, { new: '이번에 새로 생김', changed: '이번에 바뀜', removed: '이번에 없어짐' });
  Object.assign(meanings, { undecided: '아직 정하지 않음' });
  Object.assign(names, { note: '메모', ref: 'ref' });
  Object.assign(meanings, { note: '설명 덧붙임', ref: '다른 시퀀스 그림을 이 상자로 대신함' });
  const collect = (items, path) => items.forEach((m, i) => {
    const at = `${path}[${i}]`;
    if (kinds.includes(m.kind)) m.branches.forEach((b, j) => {
      if (b.condition !== undefined) conditions.push({ path: `${at}.branches[${j}]`, value: b.condition });
      collect(b.messages, `${at}.branches[${j}].messages`);
    });
    else messages.push({ message: m, path: at });
  });
  collect(input.messages, 'messages');
  const measured = await page.evaluate(
    async ({ input, messages, conditions, meanings, names, font, domSource, badgeSource }) => {
      const sample = document.createElement('span');
      sample.textContent = '한글 측정 sample';
      sample.style.cssText = `font: 550 16px ${JSON.stringify(font)}`;
      document.body.append(sample);
      await document.fonts.ready;
      const ctx = document.createElement('canvas').getContext('2d');
      const {wrapText} = (0, eval)(`(${domSource})`)();
      const { badgeWidths } = (0, eval)(`(${badgeSource})`)();
      const wrap = (value, size = 16, max = 240, weight = 550) => {
        const {lines, width} = wrapText(ctx, font, value, size, weight, max);
        return {
          lines,
          width: Math.ceil(Math.max(1, width)),
          height: lines.length * 22,
        };
      };
      const list = (v) => v === undefined ? [] : Array.isArray(v) ? v : [v];
      return {
        participants: input.participants.map((p) => {
          // name, then the description lines, then the reason of an undecided one: all 22px apart
          const name = wrap(p.name), items = list(p.description).map((t) => wrap(t, 14, 240, 500).lines), desc = items.flat(),
            why = p.undecided ? wrap(p.undecided, 14, 240, 500).lines : [];
          ctx.font = `500 14px ${JSON.stringify(font)}`;
          const width = Math.max(name.width, ...[...desc, ...why].map((l) => Math.ceil(ctx.measureText(l).width)));
          return { lines: name.lines, items, desc, why, width, height: (name.lines.length + desc.length + why.length) * 22 };
        }),
        labels: messages.map((entry) => {
          const m = entry.message, base = wrap(m.kind === 'note' ? m.text : m.label, m.kind === 'note' ? 14 : 16, 240, m.kind === 'note' ? 500 : m.kind === 'ref' ? 600 : 550);
          if (!m.undecided) return base;
          const why = wrap(m.undecided, 14, 240, 500);
          ctx.font = `500 14px ${JSON.stringify(font)}`;
          return { ...base, whyLines: why.lines, whyWidth: Math.ceil(Math.max(...why.lines.map((l) => ctx.measureText(l).width))), height: base.height + why.height };
        }),
        conditions: conditions.map((c) => ({ path: c.path, ...wrap(`[${c.value}]`, 14) })),
        legendNames: Object.fromEntries(Object.entries(names).map(([kind, value]) => {
          ctx.font = `600 15px ${JSON.stringify(font)}`;
          return [kind, Math.ceil(ctx.measureText(value).width)];
        })),
        legend: Object.fromEntries(Object.entries(meanings).map(([kind, value]) => {
          ctx.font = `500 15px ${JSON.stringify(font)}`;
          return [kind, Math.ceil(ctx.measureText(value).width)];
        })),
        badges: badgeWidths((value, size, weight) => {
          ctx.font = `${weight} ${size}px ${JSON.stringify(font)}`;
          return ctx.measureText(value).width;
        }),
        pill: (ctx.font = `650 14px ${JSON.stringify(font)}`, Math.ceil(ctx.measureText('미정').width) + 18),
      };
    },
    { input, messages, conditions, meanings, names, font, domSource: String(domTools), badgeSource: String(badgeTools) },
  );
  const session = await page.createCDPSession();
  try {
    await session.send('DOM.enable');
    await session.send('CSS.enable');
    const { root } = await session.send('DOM.getDocument', { depth: -1 });
    const { nodeId } = await session.send('DOM.querySelector', {
      nodeId: root.nodeId,
      selector: 'span',
    });
    const { fonts } = await session.send('CSS.getPlatformFontsForNode', {
      nodeId,
    });
    if (
      !fonts.length ||
      fonts.some((f) => f.familyName.toLowerCase() !== font.toLowerCase())
    )
      throw Object.assign(new Error(`글꼴을 사용할 수 없습니다: ${font}`), {
        code: 'FONT_UNAVAILABLE',
        stage: 'font',
        target: 'span',
        unchecked: ['측정', '배치', '최종 SVG', '저장'],
      });
  } finally {
    await session.detach();
  }
  const labels = new Map(messages.map((entry, i) => [entry.message, measured.labels[i]]));
  // All horizontal positions are derived from the participant centers and this item's measured content.
  const itemBounds = (m, positions) => {
    const xOf = (id) => positions[input.participants.findIndex((p) => p.id === id)];
    if (m.kind === 'note' || m.kind === 'ref') {
      const xs = m.over.map(xOf), lo = Math.min(...xs), hi = Math.max(...xs);
      if (m.kind === 'note' && xs.length === 1) return { left: lo, right: lo + 298, x: lo + 30, width: 268, connector: lo };
      const x = lo - 30, width = Math.max(hi - lo + 60, m.kind === 'note' ? 268 : 280);
      return { left: x, right: x + width, x, width };
    }
    const from = xOf(m.from), to = xOf(m.to), self = m.from === m.to;
    // [미정 pill] label [change badge] stand in one bundle, the reason under it (centred; a self call starts at its label)
    const label = labels.get(m), badgeWidth = m.change ? measured.badges[m.change] : 0, pillWidth = m.undecided ? measured.pill + 8 : 0;
    const whyWidth = label.whyWidth || 0, mid = (from + to) / 2, bundle = pillWidth + label.width + (m.change ? badgeWidth + 8 : 0);
    const bundleLeft = self ? from + 65 : mid - bundle / 2, labelX = self ? bundleLeft + pillWidth : bundleLeft + pillWidth + label.width / 2;
    const badgeX = bundleLeft + pillWidth + label.width + 8, whyX = self ? from + 65 : mid;
    return { left: Math.min(from, to, bundleLeft, self ? from : mid - whyWidth / 2),
      right: Math.max(from, to, self ? from + 65 : to, bundleLeft + bundle, self ? whyX + whyWidth : mid + whyWidth / 2),
      labelX, badgeX, pillX: bundleLeft, whyX, lineRight: self ? from + 65 : Math.max(from, to) };
  };
  // A participant box is as wide as its words and the two marks on its top edge (each 14px in); a person has no box, so
  // its extent is how far the marks and the name reach from the centre.
  const markWidth = (p) => (p.undecided ? measured.pill : 0) + (p.change ? measured.badges[p.change] : 0);
  const boxWidth = (i) => Math.max(160, measured.participants[i].width + 36, markWidth(input.participants[i]) ? markWidth(input.participants[i]) + 40 : 0);
  const extent = (i) => input.participants[i].role === 'person'
    ? Math.max(measured.participants[i].width / 2, input.participants[i].undecided ? 14 + measured.pill : 0, input.participants[i].change ? 14 + measured.badges[input.participants[i].change] : 0)
    : boxWidth(i) / 2;
  // Each gap between two neighbouring lifelines is as wide as what is drawn in it needs, not as wide as the widest gap:
  // the two participant boxes beside it, a one-sided item (self call, note over one) that hangs to its right, and the
  // messages that cross it. A message across several gaps shares its width among them (shorter spans are settled first).
  const indexOf = (id) => input.participants.findIndex((p) => p.id === id);
  const zeros = input.participants.map(() => 0);
  const gaps = input.participants.slice(1).map((_, i) => Math.max(200, extent(i) + extent(i + 1) + 20));
  const needs = [];   // the lifelines a..b must be at least `size` apart
  const need = (a, b, size) => { if (b < input.participants.length) needs.push({ a, b, size }); };
  for (const { message: m } of messages) {
    if (m.kind === 'note' && m.over.length === 1) {
      const i = indexOf(m.over[0]);
      need(i, i + 1, itemBounds(m, zeros).right + 20);
    } else if (m.from !== undefined && m.from === m.to) {
      const i = indexOf(m.from);
      need(i, i + 1, itemBounds(m, zeros).right + 20);
    } else if (m.kind === 'ref') {
      need(Math.min(...m.over.map(indexOf)), Math.max(...m.over.map(indexOf)) + 1, itemBounds(m, zeros).width);
    } else if (m.kind !== 'note') {
      const bounds = itemBounds(m, zeros), a = indexOf(m.from), b = indexOf(m.to);
      need(Math.min(a, b), Math.max(a, b), bounds.right - bounds.left + 40);
    }
  }
  for (const { a, b, size } of needs.sort((x, y) => (x.b - x.a) - (y.b - y.a))) {
    const have = gaps.slice(a, b).reduce((sum, g) => sum + g, 0);
    if (have < size) for (let i = a; i < b; i++) gaps[i] += Math.ceil((size - have) / (b - a));
  }
  // Lifelines are laid from x = 0; once everything is placed the picture is shifted so its leftmost content (a box,
  // a label, a frame) sits 30px from the edge, the same margin as on the right.
  const centers = input.participants.map((_, i) => gaps.slice(0, i).reduce((sum, g) => sum + g, 0));
  const widestCondition = Math.max(
    0,
    ...measured.conditions.map((x) => x.width),
  );
  let width = Math.ceil(Math.max(650, widestCondition + 160));
  const headerY = 28,
    headerHeight = Math.max(
      56,
      ...measured.participants.map((m, i) => m.height + (input.participants[i].role === 'person' ? 70 : 44)),
    ),
    // the marks straddle the top edge (12px above it); a person's top edge is its head
    headTop = Math.min(...input.participants.map((p, i) =>
      (p.role === 'person' ? headerY + headerHeight - measured.participants[i].height - 70 : headerY) - (p.change || p.undecided ? 12 : 0),
    )) - 1,
    // A person's last text baseline is headerY + headerHeight - 23; allow 8 below it.
    headBottom = Math.max(...input.participants.map((p) =>
      p.role === 'person' ? headerY + headerHeight - 15 : headerY + headerHeight + 1,
    ));
  let y = headerY + headerHeight + 30,
    index = 0;
  const routes = [],
    frames = [], extras = [];
  const appendMessage = (message, path) => {
    const label = measured.labels[index++],
      from =
        centers[input.participants.findIndex((p) => p.id === message.from)],
      to = centers[input.participants.findIndex((p) => p.id === message.to)];
    y += label.height + 14 + (message.change ? 8 : 0) + (message.undecided ? 6 : 0);
    const self = from === to,
      lineY = y;
    routes.push({ message, path, label, from, to, y: lineY, self, ...itemBounds(message, centers) });
    y += self ? 56 : 30;
  };
  const involved = (items, pad) => items.flatMap((m) => kinds.includes(m.kind)
    ? m.branches.flatMap((b) => involved(b.messages, pad))
    : (() => {
      const bounds = itemBounds(m, centers);
      if (m.from !== undefined && m.from === m.to) return [bounds.left, bounds.lineRight, bounds.right - pad + 30];
      return [bounds.left, bounds.right];
    })());
  const layout = (items, path, depth = 0) => items.forEach((m, i) => {
    const at = `${path}[${i}]`;
    if (['note', 'ref'].includes(m.kind)) {
      const label = measured.labels[index++], bounds = itemBounds(m, centers);
      const height = m.kind === 'note' ? label.height + 30 : Math.max(56, label.height + 48);
      extras.push({ message: m, path: at, label, ...bounds, y: y + 12, height });
      y += height + 24;
      return;
    }
    if (!kinds.includes(m.kind)) { appendMessage(m, at); return; }
    const pad = 30 + (2 - depth) * 30;
    const xs = involved([m], pad);
    const x = (xs.length ? Math.min(...xs) : centers[0]) - pad;
    const conditionWidths = m.branches.map((b, j) => measured.conditions.find((c) => c.path === `${at}.branches[${j}]`)?.width || 0);
    const right = Math.max((xs.length ? Math.max(...xs) : centers[0]) + pad, x + Math.max(120, ...conditionWidths.map((v) => v + 100)));
    const frame = { path: at, kind: m.kind, x, width: right - x, y: y + 4, branches: [] };
    frames.push(frame);
    y += 34;
    m.branches.forEach((b, j) => {
      const bp = `${at}.branches[${j}]`;
      const condition = measured.conditions.find((c) => c.path === bp);
      frame.branches.push({ path: bp, condition: b.condition, lines: condition?.lines, y: j === 0 ? frame.y : y, separator: j > 0 ? y - 8 : null });
      y += j === 0 ? Math.max(0, (condition?.height || 22) - 22) : condition ? condition.height + 8 : 8;
      layout(b.messages, `${bp}.messages`, depth + 1);
      y += 12;
    });
    frame.height = y - frame.y;
    y += 20;
  });
  layout(input.messages, 'messages');
  // A parent also contains the full extent of its nested frames, including long conditions.
  for (const frame of [...frames].reverse()) {
    for (const child of frames.filter((f) => f.path.startsWith(frame.path + '.branches'))) {
      const right = Math.max(frame.x + frame.width, child.x + child.width + 30);
      frame.x = Math.min(frame.x, child.x - 30);
      frame.width = right - frame.x;
    }
  }
  const dx = 30 - Math.min(...centers.map((c, i) => c - extent(i)), ...routes.map((r) => r.left), ...extras.map((e) => e.left), ...frames.map((f) => f.x));
  const xKeys = ['from', 'to', 'left', 'right', 'x', 'labelX', 'badgeX', 'pillX', 'whyX', 'lineRight', 'connector'];
  for (const item of [...routes, ...extras, ...frames]) for (const k of xKeys) if (typeof item[k] === 'number') item[k] += dx;
  centers.forEach((c, i) => { centers[i] = c + dx; });
  width = Math.ceil(Math.max(width, ...messages.map(({ message }) => itemBounds(message, centers).right + 30), ...frames.map((f) => f.x + f.width + 30), ...input.participants.map((p, i) => centers[i] + extent(i) + 30)));
  const legendKinds = [
    ...['call', 'return', 'async'].filter((kind) => routes.some((r) => (r.message.kind || 'call') === kind)),
    ...(input.participants.some((p) => p.role === 'store') ? ['store'] : []),
    ...kinds.filter((kind) => frames.some((f) => f.kind === kind)),
    ...['new', 'changed', 'removed'].filter((kind) => input.participants.some((p) => p.change === kind) || routes.some((r) => r.message.change === kind)),
    ...(input.participants.some((p) => p.undecided) || routes.some((r) => r.message.undecided) ? ['undecided'] : []),
    ...['note', 'ref'].filter((kind) => extras.some((e) => e.message.kind === kind)),
  ];
  const diagramBottom = y;
  const legend = legendKinds.map(kind => ({kind, width: Math.ceil((changeWords[kind] ? measured.badges[kind] + 8 : kind === 'undecided' ? measured.pill + 8 : kinds.includes(kind) ? 60 : 36) + (measured.legendNames[kind] ? measured.legendNames[kind] + 8 : 0) + measured.legend[kind] + 4)}));
  const height = Math.ceil(diagramBottom + 50);
  if (width > 100000 || height > 100000)
    throw Object.assign(
      new Error('문구와 메시지가 너무 커서 그림을 배치할 수 없습니다.'),
      {
        code: 'LIMIT_EXCEEDED',
        stage: 'layout',
        target: 'messages',
        unchecked: ['최종 SVG', '저장'],
      },
    );
  const svg = await page.evaluate(
    ({
      input,
      font,
      measured,
      centers,
      headerY,
      headerHeight,
      headTop,
      headBottom,
      routes,
      frames,
      extras,
      width,
      height, diagramBottom, legend, meanings, names, changeWords, badgeSource, boxWidths, personTops, colors,
    }) => {
      const C = colors.C;
      const ns = 'http://www.w3.org/2000/svg';
      const el = (tag, attrs, parent) => {
        const e = document.createElementNS(ns, tag);
        for (const [k, v] of Object.entries(attrs))
          e.setAttribute(k, String(v));
        parent?.append(e);
        return e;
      };
      const svg = el('svg', {
        xmlns: ns,
        class: colors.root,
        width,
        height,
        viewBox: `0 0 ${width} ${height}`,
        'data-head-top': headTop,
        'data-head-bottom': headBottom,
      });
      document.body.append(svg);
      el('title', {}, svg).textContent = input.title;
      el('rect', { x: 0, y: 0, width, height, fill: C.paper }, svg);
      const defs = el('defs', {}, svg);
      el('style', {}, defs).textContent = colors.style;
      const marker = el(
          'marker',
          {
            id: 'arrow',
            viewBox: '0 0 10 10',
            refX: 9,
            refY: 5,
            markerWidth: 7,
            markerHeight: 7,
            orient: 'auto',
          },
          defs,
        );
      el('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: C.line }, marker);
      const returnMarker = el('marker', { id: 'return-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto' }, defs);
      el('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: C.result }, returnMarker);
      const asyncMarker = el('marker', { id: 'async-arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, orient: 'auto' }, defs);
      el('path', { d: 'M 1 1 L 9 5 L 1 9', fill: 'none', stroke: C.line, 'stroke-width': 1.6 }, asyncMarker);
      if (routes.some((r) => r.message.change === 'new')) {
        const greenMarker = el('marker', { id: 'arrow-new', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto' }, defs);
        el('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: C.new }, greenMarker);
        const greenAsync = el('marker', { id: 'async-arrow-new', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, orient: 'auto' }, defs);
        el('path', { d: 'M 1 1 L 9 5 L 1 9', fill: 'none', stroke: C.new, 'stroke-width': 1.6 }, greenAsync);
      }
      // A wrapped 14px description or reason is one <text>; with `joined` each line but the last keeps its space, so the text reads
      // as written, and a centred line moves half a space right to stay centred.
      const space = (() => { const c = document.createElement('canvas').getContext('2d'); c.font = `500 14px ${JSON.stringify(font)}`; return c.measureText(' ').width; })();
      const text = (parent, lines, x, y, attrs = {}, lineHeight = 22, joined = false) => {
        const t = el(
          'text',
          {
            'font-family': font,
            'font-size': 16,
            'font-weight': 550,
            fill: C.ink,
            ...attrs,
          },
          parent,
        );
        lines.forEach((line, i) => {
          const keep = joined && i < lines.length - 1;
          el('tspan', { x: keep && attrs['text-anchor'] === 'middle' ? x + space / 2 : x, y: y + i * lineHeight }, t).textContent = keep ? `${line} ` : line;
        });
        return t;
      };
      const drawBadge = (0, eval)(`(${badgeSource})`)().badgeDrawer({
        el,
        text: (parent, content, x, y, size, weight, fill, attrs) => text(parent, [content], x, y, { 'font-size': size, 'font-weight': weight, fill, ...attrs }),
        C,
      });
      const badge = (parent, change, x, y, target) => drawBadge(parent, change, x, y, measured.badges[change], { target });
      const pill = (parent, x, y, target) => {
        const w = measured.pill, g = el('g', target ? { 'data-undecided-badge': target } : {}, parent);
        el('rect', { x, y, width: w, height: 24, rx: 12, fill: C.note, stroke: C.noteEdge, 'stroke-width': 1.5 }, g);
        text(g, ['미정'], x + w / 2, y + 16.48, { 'font-size': 14, 'font-weight': 650, fill: C.noteInk, 'text-anchor': 'middle' });
      };
      input.participants.forEach((p, i) => {
        const x = centers[i],
          m = measured.participants[i],
          w = boxWidths[i],
          g = el('g', { 'data-participant-id': p.id }, svg);
        const role = p.role || 'app';
        const shape = { fill: role === 'external' ? C.alt : C.paper, stroke: p.change === 'new' ? C.new : C.edge, 'stroke-width': 1.5, ...(p.change === 'removed' ? { 'stroke-dasharray': '3 4' } : {}) };
        const removedName = p.change === 'removed' ? { fill: C.muted, 'text-decoration': 'line-through' } : {};
        if (role === 'person') {
          const top = headerY + headerHeight - m.height - 70;
          el('circle', { cx: x, cy: top + 9, r: 9, ...shape, fill: 'none', 'stroke-width': 1.8 }, g);
          el('path', { d: `M ${x} ${top + 18} V ${top + 39} M ${x - 14} ${top + 26} H ${x + 14} M ${x} ${top + 39} L ${x - 11} ${top + 53} M ${x} ${top + 39} L ${x + 11} ${top + 53}`, ...shape, fill: 'none', 'stroke-width': 1.8 }, g);
          text(g, m.lines, x, top + 69, { 'text-anchor': 'middle', 'data-participant-name': '', ...removedName });
          let at = top + 69 + m.lines.length * 22;
          for (const item of m.items) { text(g, item, x, at, { 'font-size': 14, 'font-weight': 500, 'text-anchor': 'middle', 'data-participant-desc': '' }, 22, true); at += item.length * 22; }
          if (m.why.length) text(g, m.why, x, at, { 'font-size': 14, 'font-weight': 500, fill: C.noteInk, 'text-anchor': 'middle', 'data-participant-why': '' }, 22, true);
        } else {
          if (role === 'store') {
            const ry = 8, rx = w / 2;
            el('path', { d: `M ${x - rx} ${headerY + ry} V ${headerY + headerHeight - ry} A ${rx} ${ry} 0 0 0 ${x + rx} ${headerY + headerHeight - ry} V ${headerY + ry}`, ...shape }, g);
            el('ellipse', { cx: x, cy: headerY + ry, rx, ry, ...shape }, g);
          } else el('rect', { x: x - w / 2, y: headerY, width: w, height: headerHeight, rx: 7, ...shape }, g);
          const textY = headerY + (headerHeight - m.height) / 2 + 7 + (role === 'store' ? 4 : 0);
          text(g, [{ app: '앱', external: '외부 시스템', store: '저장소' }[role]], x, textY, { 'font-size': 14, 'font-weight': 500, fill: C.muted, 'text-anchor': 'middle' });
          text(g, m.lines, x, textY + 22, { 'text-anchor': 'middle', 'data-participant-name': '', ...removedName });
          let at = textY + 22 + m.lines.length * 22;
          for (const item of m.items) { text(g, item, x, at, { 'font-size': 14, 'font-weight': 500, 'text-anchor': 'middle', 'data-participant-desc': '' }, 22, true); at += item.length * 22; }
          if (m.why.length) text(g, m.why, x, at, { 'font-size': 14, 'font-weight': 500, fill: C.noteInk, 'text-anchor': 'middle', 'data-participant-why': '' }, 22, true);
        }
        el(
          'path',
          {
            'data-lifeline': p.id,
            d: `M ${x} ${headerY + headerHeight} V ${diagramBottom + 20}`,
            fill: 'none',
            stroke: C.line,
            'stroke-width': 2,
            'stroke-dasharray': '6 5',
            ...(p.change === 'removed' ? { opacity: 0.45 } : {}),
          },
          svg,
        );
        // marks on the top edge (a person's head): 미정 left, change right, 14px in
        const markY = (role === 'person' ? personTops[i] : headerY) - 12;
        if (p.undecided) pill(svg, role === 'person' ? x - 14 - measured.pill : x - w / 2 + 14, markY, `participants[${i}]`);
        if (p.change) badge(svg, p.change, role === 'person' ? x + 14 : x + w / 2 - 14 - measured.badges[p.change], markY, `participants[${i}]`);
      });
      frames.forEach((f) => {
        el('rect', { 'data-fragment-path': f.path, 'data-fragment-kind': f.kind,
          x: f.x, y: f.y, width: f.width, height: f.height, fill: 'none', stroke: C.edge, 'stroke-width': 1.4 }, svg);
        const tagWidth = Math.max(50, f.kind.length * 9 + 20);
        el('path', { d: `M ${f.x} ${f.y} h ${tagWidth} v 14 l -8 8 h -${tagWidth - 8} Z`, fill: C.alt, stroke: C.edge, 'stroke-width': 1.4 }, svg);
        text(svg, [f.kind], f.x + 8, f.y + 16, { 'data-fragment-tag': f.path, 'font-size': 14, 'font-weight': 650 });
        f.branches.forEach((b, i) => {
          if (b.separator !== null) el('path', { d: `M ${f.x} ${b.separator} H ${f.x + f.width}`, fill: 'none', stroke: C.edge, 'stroke-width': 1.4, 'stroke-dasharray': '7 5' }, svg);
          if (b.condition !== undefined) {
            const t = text(svg, b.lines, f.x + (i === 0 ? tagWidth + 8 : 8), b.y + 16, { 'data-branch-condition': b.condition, 'data-branch-path': b.path, 'font-size': 14, fill: C.muted });
            const box = t.getBBox();
            const background = el('rect', { x: box.x - 2, y: box.y - 2, width: box.width + 4, height: box.height + 4, fill: C.paper });
            svg.insertBefore(background, t);
          }
        });
      });
      if (legend.length) {
        const legendGroup = el('g', { 'data-legend': '' }, defs);
        legend.forEach(({ kind, width }) => {
          const group = el('symbol', { 'data-legend-item': kind, viewBox: `0 0 ${width} 34` }, legendGroup), x = 2, yy = 17;
          if (kind === 'undecided') {
            pill(group, x, yy - 14);
            text(group, [meanings[kind]], x + measured.pill + 8, yy + 1, { 'font-size': 15, 'font-weight': 500, fill: C.muted });
          } else if (changeWords[kind]) {
            badge(group, kind, x, yy - 14);
            text(group, [meanings[kind]], x + measured.badges[kind] + 8, yy + 1, { 'font-size': 15, 'font-weight': 500, fill: C.muted });
          } else if (['call', 'return', 'async'].includes(kind)) {
            el('path', { d: `M ${x} ${yy} H ${x + 26}`, fill: 'none', stroke: kind === 'return' ? C.result : C.line, 'stroke-width': 1.8, ...(kind === 'return' ? { 'stroke-dasharray': '8 5' } : {}), 'marker-end': kind === 'async' ? 'url(#async-arrow)' : kind === 'return' ? 'url(#return-arrow)' : 'url(#arrow)' }, group);
            text(group, [names[kind]], x + 36, yy + 1, { 'font-size': 15, 'font-weight': 600, fill: C.ink });
            text(group, [meanings[kind]], x + 36 + measured.legendNames[kind] + 8, yy + 1, { 'font-size': 15, 'font-weight': 500, fill: C.muted });
          } else if (kind === 'note' || kind === 'ref') {
            if (kind === 'note') {
              el('path', { d: `M ${x} ${yy - 14} h 18 l 6 6 v 16 h -24 Z M ${x + 18} ${yy - 14} v 6 h 6`, fill: C.paper, stroke: C.edge, 'stroke-width': 1.3 }, group);
            } else {
              el('rect', { x, y: yy - 14, width: 26, height: 22, fill: C.paper, stroke: C.edge, 'stroke-width': 1.5 }, group);
              el('path', { d: `M ${x} ${yy - 14} h 18 v 7 l -4 4 h -14 Z`, fill: C.alt, stroke: C.edge, 'stroke-width': 1.2 }, group);
            }
            text(group, [names[kind]], x + 36, yy + 1, { 'font-size': 15, 'font-weight': 600, fill: C.ink });
            text(group, [meanings[kind]], x + 36 + measured.legendNames[kind] + 8, yy + 1, { 'font-size': 15, 'font-weight': 500, fill: C.muted });
          } else if (kind === 'store') {
            const shape = { fill: C.paper, stroke: C.edge, 'stroke-width': 1.5 };
            el('path', { d: `M ${x + 2} ${yy - 5} V ${yy + 5} A 11 4 0 0 0 ${x + 24} ${yy + 5} V ${yy - 5}`, ...shape }, group);
            el('ellipse', { cx: x + 13, cy: yy - 5, rx: 11, ry: 4, ...shape }, group);
            text(group, [meanings[kind]], x + 36, yy + 1, { 'font-size': 15, 'font-weight': 500, fill: C.muted });
          } else {
            el('path', { d: `M ${x} ${yy - 15} h 50 v 14 l -8 8 h -42 Z`, fill: C.alt, stroke: C.edge, 'stroke-width': 1.4 }, group);
            text(group, [kind], x + 8, yy + 1, { 'font-size': 14, 'font-weight': 650 });
            text(group, [meanings[kind]], x + 60, yy + 1, { 'font-size': 15, 'font-weight': 500, fill: C.muted });
          }
        });
      }
      extras.forEach((e) => {
        const { x, y, width: w, height: h, message: m } = e;
        const g = el('g', { [m.kind === 'note' ? 'data-note-path' : 'data-ref-path']: e.path }, svg);
        if (m.kind === 'note') {
          if (e.connector !== undefined) el('path', { d: `M ${e.connector} ${y + h / 2} H ${x}`, stroke: C.line, 'stroke-width': 1.2, 'stroke-dasharray': '4 4', fill: 'none' }, g);
          el('path', { d: `M ${x} ${y} H ${x + w - 14} L ${x + w} ${y + 14} V ${y + h} H ${x} Z M ${x + w - 14} ${y} V ${y + 14} H ${x + w}`, fill: C.paper, stroke: C.edge, 'stroke-width': 1.3 }, g);
          const t = text(g, e.label.lines, x + 14, y + 22, { 'font-size': 14, 'font-weight': 500 }, 20);
          const box = t.getBBox();
          const offset = y + h / 2 - (box.y + box.height / 2);
          t.querySelectorAll('tspan').forEach((span) => span.setAttribute('y', Number(span.getAttribute('y')) + offset));
        } else {
          el('rect', { x, y, width: w, height: h, fill: C.paper, stroke: C.edge, 'stroke-width': 1.5 }, g);
          el('path', { d: `M ${x} ${y} h 50 v 14 l -8 8 h -42 Z`, fill: C.alt, stroke: C.edge, 'stroke-width': 1.4 }, g);
          text(g, ['ref'], x + 8, y + 16, { 'font-size': 14, 'font-weight': 650 });
          text(g, e.label.lines, x + w / 2, y + 48, { 'font-size': 16, 'font-weight': 600, 'text-anchor': 'middle' });
        }
      });
      routes.forEach((r) => {
        const d = r.self
          ? `M ${r.from} ${r.y} H ${r.from + 65} V ${r.y + 30} H ${r.from}`
          : `M ${r.from} ${r.y} H ${r.to}`;
        const attrs = {
          'data-message-path': r.path,
          'data-from': r.message.from,
          'data-to': r.message.to,
          d,
          fill: 'none',
          stroke: r.message.change === 'new' ? C.new : r.message.kind === 'return' ? C.result : C.line,
          'stroke-width': 1.8,
          'marker-end': `url(#${r.message.kind === 'async' ? 'async-arrow' : r.message.kind === 'return' && r.message.change !== 'new' ? 'return-arrow' : 'arrow'}${r.message.change === 'new' ? '-new' : ''})`,
        };
        if (r.message.kind === 'return') attrs['stroke-dasharray'] = '8 5';
        if (r.message.change === 'removed') attrs.opacity = 0.45;
        el('path', attrs, svg);
        const x = r.labelX, whyLines = r.label.whyLines || [], lastBase = r.y - 8 - whyLines.length * 22, firstBase = lastBase - (r.label.lines.length - 1) * 22;
        text(svg, r.label.lines, x, firstBase, {
          'data-message-label': r.path,
          'text-anchor': r.self ? 'start' : 'middle',
          'paint-order': 'stroke',
          stroke: C.paper,
          'stroke-width': 5,
          'stroke-linejoin': 'round',
          ...(r.message.change === 'removed' ? { fill: C.muted, 'text-decoration': 'line-through' } : {}),
        });
        if (whyLines.length) text(svg, whyLines, r.whyX, r.y - 8 - (whyLines.length - 1) * 22, {
          'data-message-why': r.path, 'font-size': 14, 'font-weight': 500, fill: C.noteInk, 'text-anchor': r.self ? 'start' : 'middle',
          'paint-order': 'stroke', stroke: C.paper, 'stroke-width': 5, 'stroke-linejoin': 'round' }, 22, true);
        if (r.message.undecided) pill(svg, r.pillX, firstBase - 17.5, r.path);
        if (r.message.change) badge(svg, r.message.change, r.badgeX, lastBase - 18.5, r.path);
      });
      return new XMLSerializer().serializeToString(svg);
    },
    {
      input,
      font,
      measured,
      centers,
      headerY,
      headerHeight,
      headTop,
      headBottom,
      routes,
      frames,
      extras,
      width,
      height, diagramBottom, legend, meanings, names, changeWords, badgeSource: String(badgeTools),
      boxWidths: input.participants.map((_, i) => boxWidth(i)),
      personTops: input.participants.map((_, i) => headerY + headerHeight - measured.participants[i].height - 70),
      colors,
    },
  );
  await page.goto(
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
  );
  await page.evaluate(() => document.fonts.ready);
  const finalSession = await page.createCDPSession();
  try {
    await finalSession.send('DOM.enable');
    await finalSession.send('CSS.enable');
    const { root } = await finalSession.send('DOM.getDocument', { depth: -1 });
    const { nodeIds } = await finalSession.send('DOM.querySelectorAll', {
      nodeId: root.nodeId,
      selector: 'text:not(defs text)',
    });
    for (const nodeId of nodeIds) {
      const { fonts } = await finalSession.send('CSS.getPlatformFontsForNode', {
        nodeId,
      });
      if (
        !fonts.length ||
        fonts.some((f) => f.familyName.toLowerCase() !== font.toLowerCase())
      )
        throw Object.assign(
          new Error(`최종 SVG에 요청한 글꼴을 사용할 수 없습니다: ${font}`),
          {
            code: 'FONT_UNAVAILABLE',
            stage: 'font',
            target: '최종 SVG 글자',
            unchecked: ['최종 SVG', '저장'],
          },
        );
    }
  } finally {
    await finalSession.detach();
  }
  const issues = await page.evaluate(
    ({ input, routes, frames, extras }) => {
      const svg = document.documentElement,
        errors = [],
        participants = [...svg.querySelectorAll('[data-participant-id]')],
        paths = [...svg.querySelectorAll('path[data-message-path]')],
        labels = [...svg.querySelectorAll('[data-message-label]')],
        rects = [...svg.querySelectorAll('rect[data-fragment-path]')];
      const fail = (s) => errors.push(s),
        box = (e) => e.getBBox(),
        view = svg.viewBox.baseVal;
      if (
        participants.length !== input.participants.length ||
        paths.length !== routes.length ||
        labels.length !== routes.length ||
        rects.length !== frames.length
      )
        fail('그림의 요소 수가 원본과 다릅니다.');
      participants.forEach((p, i) => {
        if (
          p.dataset.participantId !== input.participants[i].id ||
          p.querySelector('[data-participant-name]')?.textContent.replace(/\s/g, '') !==
            input.participants[i].name.replace(/\s/g, '')
        )
          fail('참가자가 원본과 다릅니다.');
      });
      if (!svg.querySelector('marker#arrow path')) fail('화살촉이 없습니다.');
      const lifelines = [...svg.querySelectorAll('path[data-lifeline]')];
      if (lifelines.length !== participants.length || lifelines.some((line, i) => line.dataset.lifeline !== input.participants[i].id || Math.abs(line.getPointAtLength(0).y - lifelines[0].getPointAtLength(0).y) > 0.1)) fail('참가자 세로선 시작이 다릅니다.');
      if (routes.some((r) => r.message.kind === 'async')) {
        const head = svg.querySelector('marker#async-arrow path');
        if (!head || head.getAttribute('fill') !== 'none' || getComputedStyle(head).stroke !== 'rgb(113, 128, 149)') fail('비동기 화살촉이 올바르지 않습니다.');
      }
      routes.forEach((r, i) => {
        const p = paths[i],
          l = labels[i];
        if (!p || !l) {
          fail('메시지가 없습니다.');
          return;
        }
        const start = p.getPointAtLength(0),
          end = p.getPointAtLength(p.getTotalLength());
        if (
          p.dataset.messagePath !== r.path ||
          p.dataset.from !== r.message.from ||
          p.dataset.to !== r.message.to ||
          l.dataset.messageLabel !== r.path ||
          l.textContent.replace(/\s/g, '') !==
            r.message.label.replace(/\s/g, '') ||
          p.getAttribute('marker-end') !== `url(#${r.message.kind === 'async' ? 'async-arrow' : r.message.kind === 'return' && r.message.change !== 'new' ? 'return-arrow' : 'arrow'}${r.message.change === 'new' ? '-new' : ''})` ||
          Math.abs(start.x - r.from) > 0.1 ||
          Math.abs(end.x - r.to) > 0.1 ||
          Boolean(p.getAttribute('stroke-dasharray')) !==
            (r.message.kind === 'return')
        )
          fail(`${r.path} 메시지가 원본과 다릅니다.`);
        if (i && box(p).y <= box(paths[i - 1]).y)
          fail('메시지 순서가 올바르지 않습니다.');
        for (const frame of frames.filter((f) => r.path.startsWith(f.path + '.branches'))) {
          const fb = box(rects[frames.indexOf(frame)]), pb = box(p);
          if (pb.x < fb.x || pb.x + pb.width > fb.x + fb.width || pb.y <= fb.y || pb.y + pb.height >= fb.y + fb.height)
            fail(`${r.path} 메시지가 조각 밖에 있습니다.`);
        }
      });
      frames.forEach((f, i) => {
        const rect = rects[i], tag = [...svg.querySelectorAll('[data-fragment-tag]')].find((e) => e.dataset.fragmentTag === f.path);
        if (!rect || rect.dataset.fragmentPath !== f.path || rect.dataset.fragmentKind !== f.kind || !tag || tag.textContent !== f.kind) fail(`${f.path} 조각이 원본과 다릅니다.`);
        for (const b of f.branches) if (b.condition !== undefined) {
          const matches = [...svg.querySelectorAll('[data-branch-condition]')].filter((e) => e.dataset.branchPath === b.path && e.dataset.branchCondition === b.condition && e.textContent.replace(/\s/g, '') === `[${b.condition}]`.replace(/\s/g, ''));
          if (matches.length !== 1) fail(`${f.path} 조건이 원본과 다릅니다.`);
        }
      });
      if (svg.querySelectorAll('[data-branch-condition]').length !== frames.flatMap((f) => f.branches).filter((b) => b.condition !== undefined).length) fail('조각 조건 수가 원본과 다릅니다.');
      const badges = [...svg.querySelectorAll('[data-change-badge]')];
      const expectedBadges = input.participants.filter((p) => p.change).length + routes.filter((r) => r.message.change).length;
      if (badges.length !== expectedBadges) fail('변경 배지 수가 원본과 다릅니다.');
      const pills = [...svg.querySelectorAll('[data-undecided-badge]')], undecidedRoutes = routes.filter((r) => r.message.undecided);
      if (pills.length !== input.participants.filter((p) => p.undecided).length + undecidedRoutes.length) fail('미정 표시 수가 원본과 다릅니다.');
      const whys = [...svg.querySelectorAll('[data-message-why]')];
      if (whys.length !== undecidedRoutes.length || whys.some((w, i) => w.textContent.replace(/\s/g, '') !== undecidedRoutes[i].message.undecided.replace(/\s/g, ''))) fail('미정 이유가 원본과 다릅니다.');
      const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
      const extraElements = [...svg.querySelectorAll('[data-note-path], [data-ref-path]')];
      if (extraElements.length !== extras.length) fail('메모 또는 ref 수가 원본과 다릅니다.');
      extras.forEach((e, i) => {
        const element = extraElements[i];
        if (!element || element.getAttribute(e.message.kind === 'note' ? 'data-note-path' : 'data-ref-path') !== e.path || !element.textContent.replace(/\s/g, '').includes((e.message.text ?? e.message.label).replace(/\s/g, ''))) { fail(`${e.path} 항목이 원본과 다릅니다.`); return; }
        for (const label of labels) if (overlaps(box(element), box(label))) fail(`${e.path} 항목이 메시지 문구와 겹칩니다.`);
        for (const frame of frames.filter((f) => e.path.startsWith(f.path + '.branches'))) {
          const fb = box(rects[frames.indexOf(frame)]), eb = box(element);
          if (eb.x < fb.x || eb.x + eb.width > fb.x + fb.width || eb.y <= fb.y || eb.y + eb.height >= fb.y + fb.height) fail(`${e.path} 항목이 조각 밖에 있습니다.`);
        }
      });
      for (const badge of [...badges, ...pills]) {
        for (const other of [...badges, ...pills, ...labels, ...whys, ...svg.querySelectorAll('[data-participant-id] text'), ...svg.querySelectorAll('[data-branch-condition], [data-fragment-tag]')]) {
          if (other !== badge && overlaps(box(badge), box(other))) fail(`${badge.dataset.changeBadge ?? badge.dataset.undecidedBadge} 배지가 다른 글자나 배지와 겹칩니다.`);
        }
      }
      // the 미정 pill of a message stands at least 4px above its line
      for (const pill of pills) {
        const line = paths.find((path) => path.dataset.messagePath === pill.dataset.undecidedBadge);
        if (line && box(pill).y + box(pill).height > box(line).y - 4) fail(`${pill.dataset.undecidedBadge} 미정 표시가 선과 4px 안에 있습니다.`);
      }
      for (const e of [
        ...participants,
        ...paths,
        ...labels,
        ...rects,
        ...badges,
        ...pills,
        ...whys,
        ...extraElements,
        ...[...svg.querySelectorAll('text')].filter(t => !t.closest('defs')),
      ]) {
        const b = box(e);
        if (
          b.x < 0 ||
          b.y < 0 ||
          b.x + b.width > view.width ||
          b.y + b.height > view.height
        )
          fail('그림 내용이 잘립니다.');
      }
      return errors;
    },
    { input, routes, frames, extras },
  );
  if (issues.length)
    throw Object.assign(new Error(issues[0]), {
      code: 'LAYOUT_FAILED',
      stage: 'verification',
      target: '최종 SVG',
      unchecked: ['저장'],
    });
  return {
    svg,
    checks: {
      fontVerified: true,
      relationsVerified: true,
      labelsVerified: true,
    },
  };
}
