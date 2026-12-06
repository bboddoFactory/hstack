let viewerNumber = 0;
for (const viewer of document.querySelectorAll('.diagram-viewer')) {
  const viewport = viewer.querySelector('.diagram-viewport');
  const content = viewer.querySelector('.diagram-content');
  const image = content.querySelector('img');
  viewer.querySelectorAll('.diagram-toolbar, [data-viewer-scale], [data-viewer-action]').forEach(element => element.remove());
  const controls = document.createElement('div');
  controls.className = 'diagram-controls';
  controls.innerHTML = `<div class="diagram-legend" data-viewer-legend hidden></div>
    <div class="diagram-toolbar" role="group" aria-label="그림 보기">
      <button type="button" data-viewer-action="out" aria-label="축소">−</button>
      <button type="button" data-viewer-action="original" aria-label="읽기 크기">100%</button>
      <button type="button" data-viewer-action="in" aria-label="확대">+</button>
      <button type="button" data-viewer-action="fit" aria-label="화면에 맞춤">맞춤</button>
      <button type="button" data-viewer-action="legend" aria-label="범례" aria-expanded="false" hidden>범례</button>
      <button type="button" data-viewer-toggle aria-label="그림 도구" aria-expanded="false">⋯</button>
    </div>`;
  viewport.append(controls);
  const toolbar = controls.querySelector('.diagram-toolbar');
  const scaleLabel = controls.querySelector('[data-viewer-action="original"]');
  const legendButton = controls.querySelector('[data-viewer-action="legend"]');
  const toggle = controls.querySelector('[data-viewer-toggle]');
  const legend = controls.querySelector('[data-viewer-legend]');
  const prefix = `diagram-legend-${++viewerNumber}-`;
  let legendVersion = 0;
  let pageFlow = false;
  let head, headWrap, headPicture, scroller, name, headTop = 0, headBottom = 0, viewBoxHeight = 0;
  function setViewType(svg) {
    const box = svg?.getAttribute('viewBox')?.trim().split(/[\s,]+/).map(Number);
    const top = svg?.getAttribute('data-head-top');
    const bottom = svg?.getAttribute('data-head-bottom');
    const hasHead = top !== null && top !== undefined && bottom !== null && bottom !== undefined &&
      box?.length === 4 && box[2] > 0 && box[3] > 0 && Number(bottom) > Number(top);
    const nextPageFlow = hasHead || !!svg?.hasAttribute('data-page-flow');
    if (nextPageFlow) {
      if (!pageFlow) {
        scroller = document.createElement('div');
        scroller.className = 'diagram-page-scroll';
        viewport.insertBefore(scroller, content);
        scroller.append(content);
        scroller.addEventListener('scroll', syncHead, {passive: true});
        name = document.createElement('div');
        name.dataset.viewerName = '';
        controls.insertBefore(name, toolbar);
        const overlay = document.createElement('div');
        overlay.className = 'diagram-page-overlay';
        viewport.append(overlay);
        overlay.append(controls);
      }
      pageFlow = true;
      viewport.classList.add('diagram-page-flow');
      name.textContent = viewport.getAttribute('aria-label') || '';
      if (hasHead) {
        if (!headWrap) {
          head = document.createElement('div');
          head.dataset.viewerHead = '';
          head.setAttribute('aria-hidden', 'true');
          headWrap = document.createElement('div');
          headWrap.className = 'diagram-head-wrap';
          headWrap.append(head);
          headPicture = document.createElement('img');
          headPicture.alt = '';
          head.append(headPicture);
          viewport.insertBefore(headWrap, scroller);
        }
        headTop = Number(top) - box[1];
        headBottom = Number(bottom) - box[1];
        viewBoxHeight = box[3];
        headPicture.src = image ? (image.currentSrc || image.src) : 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
      } else {
        headWrap?.remove();
        head = headWrap = headPicture = undefined;
        viewport.style.removeProperty('--viewer-head-height');
      }
    } else if (pageFlow) {
      viewport.insertBefore(content, scroller);
      viewport.append(controls);
      controls.parentElement.querySelector('.diagram-page-overlay')?.remove();
      headWrap?.remove();
      head = headWrap = headPicture = undefined;
      viewport.style.removeProperty('--viewer-head-height');
      scroller.remove();
      name.remove();
      viewport.classList.remove('diagram-page-flow');
      pageFlow = false;
    }
    initialized = false;
    opening();
  }
  function syncHead() {
    if (!headPicture) return;
    headPicture.style.left = `${-scroller.scrollLeft}px`;
  }
  async function loadLegend() {
    const version = ++legendVersion;
    legend.hidden = true;
    legendButton.hidden = true;
    legendButton.setAttribute('aria-expanded', 'false');
    legend.replaceChildren();
    let svg = content.querySelector('svg');
    if (image) {
      try {
        const response = await fetch(image.currentSrc || image.src);
        if (!response.ok) return;
        svg = new DOMParser().parseFromString(await response.text(), 'image/svg+xml').documentElement;
      } catch { return; }
    }
    if (version !== legendVersion || !svg) return;
    setViewType(svg);
    const items = [...svg.querySelectorAll('defs [data-legend] symbol[data-legend-item]')];
    if (!items.length) return;
    const ns = 'http://www.w3.org/2000/svg';
    const definitions = document.createElementNS(ns, 'svg');
    definitions.setAttribute('aria-hidden', 'true');
    definitions.classList.add('diagram-legend-defs');
    // the picture's colour roles are rules of its root svg's class; the copies of its defs and samples wear the same class
    const rootClass = svg.getAttribute('class');
    if (rootClass) definitions.classList.add(...rootClass.split(/\s+/).filter(Boolean));
    for (const defs of svg.querySelectorAll('defs')) definitions.append(document.importNode(defs, true));
    const idMap = new Map([...definitions.querySelectorAll('[id]')].map(element => [element.id, prefix + element.id]));
    const rewrite = root => {
      for (const element of [root, ...root.querySelectorAll('*')]) {
        for (const attr of [...element.attributes]) {
          let value = attr.value.replace(/url\(\s*#([^\s)]+)\s*\)/g, (match, id) => idMap.has(id) ? `url(#${idMap.get(id)})` : match);
          if (attr.name === 'id' && idMap.has(value)) value = idMap.get(value);
          if (value.startsWith('#') && idMap.has(value.slice(1))) value = '#' + idMap.get(value.slice(1));
          element.setAttributeNS(attr.namespaceURI, attr.name, value);
        }
      }
    };
    rewrite(definitions);
    legend.append(definitions);
    for (const item of items) {
      const viewBox = item.getAttribute('viewBox');
      const dimensions = viewBox?.trim().split(/[\s,]+/).map(Number);
      if (!dimensions || dimensions.length !== 4 || dimensions[2] <= 0 || dimensions[3] <= 0) continue;
      const sample = document.createElementNS(ns, 'svg');
      sample.setAttribute('data-legend-item', item.getAttribute('data-legend-item'));
      if (rootClass) sample.setAttribute('class', rootClass);
      sample.setAttribute('viewBox', viewBox);
      sample.setAttribute('width', dimensions[2]);
      sample.setAttribute('height', dimensions[3]);
      for (const child of item.childNodes) sample.append(document.importNode(child, true));
      rewrite(sample);
      legend.append(sample);
    }
    legendButton.hidden = !legend.querySelector('svg[data-legend-item]');
  }
  const hint = document.createElement('p');
  hint.className = 'diagram-touch-hint';
  hint.textContent = '한 손가락으로 위아래는 페이지를 넘기고 옆으로는 그림을 옮깁니다. 두 손가락으로 그림을 확대하거나 옮깁니다.';
  viewer.before(hint);

  let scale = 1;
  let x = 0;
  let y = 0;
  let mode = 'reading';
  let initialized = false;
  let drag = null;
  let gesture = null;
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const dimensions = () => ({
    width: image?.naturalWidth || Number(viewer.dataset.width),
    height: image?.naturalHeight || Number(viewer.dataset.height),
  });
  const bounds = () => ({width: viewport.clientWidth, height: viewport.clientHeight});
  const ready = () => {
    const size = dimensions();
    const area = bounds();
    return area.width > 0 && area.height > 0 && size.width > 0 && size.height > 0 &&
      (!image || (image.complete && image.naturalWidth > 0));
  };
  function render() {
    if (!ready()) return;
    const size = dimensions();
    const area = bounds();
    if (pageFlow) {
      scale = Math.max(scale, minScale());
      const width = size.width * scale;
      const height = size.height * scale;
      content.style.width = `${width}px`;
      content.style.height = `${height}px`;
      content.style.transform = 'none';
      if (head) {
        const unit = height / viewBoxHeight;
        head.style.height = `${(headBottom - headTop) * unit}px`;
        headWrap.style.top = `${headTop * unit}px`;
        headWrap.style.bottom = `${Math.max(0, scroller.offsetHeight - height)}px`;
        headPicture.style.width = `${width}px`;
        headPicture.style.height = `${height}px`;
        headPicture.style.top = `${-headTop * unit}px`;
        syncHead();
        viewport.style.setProperty('--viewer-head-height', `${(headBottom - headTop) * unit}px`);
      }
      scaleLabel.textContent = `${Number((scale * 100).toFixed(2))}%`;
      initialized = true;
      return;
    }
    const axis = (offset, extent, available) => extent <= available
      ? (available - extent) / 2
      : clamp(offset, Math.min(40, available) - extent, available - Math.min(40, available));
    x = axis(x, size.width * scale, area.width);
    y = axis(y, size.height * scale, area.height);
    content.style.width = `${size.width}px`;
    content.style.height = `${size.height}px`;
    content.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    scaleLabel.textContent = `${Number((scale * 100).toFixed(2))}%`;
    initialized = true;
  }
  // How a picture first shows: a frame view fits a picture larger than the frame and shows 100% of one that fits; a page flow
  // shows 100%.
  function opening() {
    if (!ready()) return reading();
    const size = dimensions();
    const area = bounds();
    if (!pageFlow && (size.width > area.width || size.height > area.height)) return fit();
    reading();
  }
  // A page flow never gets smaller than the picture's width fits the frame (the frame is as high as the picture, so
  // zooming further out would shrink it to a line); a frame view has no such floor.
  function minScale() {
    const size = dimensions();
    return pageFlow ? Math.min(1, bounds().width / size.width) : .01;
  }
  function reading() {
    if (!ready()) {
      initialized = false;
      mode = 'reading';
      return;
    }
    scale = 1;
    x = 0;
    y = 0;
    mode = 'reading';
    render();
  }
  function fit() {
    if (!ready()) return;
    const size = dimensions();
    const area = bounds();
    scale = clamp(pageFlow ? area.width / size.width : Math.min(area.width / size.width, area.height / size.height), .01, 4);
    x = (area.width - size.width * scale) / 2;
    y = (area.height - size.height * scale) / 2;
    mode = 'fit';
    render();
  }
  function zoom(next, anchorX, anchorY, targetX = anchorX, targetY = anchorY) {
    const newScale = clamp(next, minScale(), 4);
    x = targetX - (anchorX - x) * newScale / scale;
    y = targetY - (anchorY - y) * newScale / scale;
    scale = newScale;
    mode = 'manual';
    render();
  }
  function localPoint(clientX, clientY) {
    const rect = viewport.getBoundingClientRect();
    return {x: clientX - rect.left - viewport.clientLeft, y: clientY - rect.top - viewport.clientTop};
  }
  toolbar.addEventListener('click', event => {
    if (event.target.closest('[data-viewer-toggle]')) {
      const expanded = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(expanded));
      if (!expanded) {
        legend.hidden = true;
        legendButton.setAttribute('aria-expanded', 'false');
      }
      return;
    }
    const action = event.target.closest('[data-viewer-action]')?.dataset.viewerAction;
    if (!action) return;
    if (action === 'legend') {
      legend.hidden = !legend.hidden;
      legendButton.setAttribute('aria-expanded', String(!legend.hidden));
      return;
    }
    if (action === 'fit') return fit();
    if (action === 'original') return reading();
    const area = bounds();
    zoom(scale * (action === 'in' ? 1.25 : 1 / 1.25), area.width / 2, area.height / 2);
  });
  viewport.addEventListener('wheel', event => {
    if (pageFlow) return;
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const point = localPoint(event.clientX, event.clientY);
    zoom(scale * (event.deltaY < 0 ? 1.25 : 1 / 1.25), point.x, point.y);
  }, {passive: false});
  viewport.addEventListener('pointerdown', event => {
    if (pageFlow) return;
    if (event.target.closest('.diagram-controls') || event.pointerType === 'touch' || event.button !== 0 || drag) return;
    drag = {id: event.pointerId, x: event.clientX, y: event.clientY};
    viewport.setPointerCapture(event.pointerId);
    viewport.classList.add('is-dragging');
    event.preventDefault();
  });
  viewport.addEventListener('pointermove', event => {
    if (!drag || drag.id !== event.pointerId) return;
    x += event.clientX - drag.x;
    y += event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    mode = 'manual';
    render();
  });
  function stopDrag(event = {}) {
    if (!drag || (event.pointerId !== undefined && event.pointerId !== drag.id)) return;
    const id = drag.id;
    drag = null;
    viewport.classList.remove('is-dragging');
    if (viewport.hasPointerCapture(id)) viewport.releasePointerCapture(id);
  }
  viewport.addEventListener('pointerup', stopDrag);
  viewport.addEventListener('pointercancel', stopDrag);
  viewport.addEventListener('lostpointercapture', stopDrag);
  function resetInput() {
    stopDrag();
    gesture = null;
  }
  function touchPair(touches) {
    if (touches.length !== 2) return null;
    const first = touches[0];
    const second = touches[1];
    const midpoint = {x: (first.clientX + second.clientX) / 2, y: (first.clientY + second.clientY) / 2};
    return {midpoint, distance: Math.hypot(second.clientX - first.clientX, second.clientY - first.clientY)};
  }
  viewport.addEventListener('touchstart', event => {
    if (event.target.closest('.diagram-controls')) return;
    const pair = touchPair(event.touches);
    if (pair) {
      gesture = {pair};
      event.preventDefault();
    } else if (event.touches.length === 1) {
      gesture = {single: {x: event.touches[0].clientX, y: event.touches[0].clientY}, direction: null};
    }
  }, {passive: false});
  viewport.addEventListener('touchmove', event => {
    if (event.target.closest('.diagram-controls')) return;
    const next = touchPair(event.touches);
    if (!next && event.touches.length === 1 && gesture?.single) {
      const point = {x: event.touches[0].clientX, y: event.touches[0].clientY};
      const dx = point.x - gesture.single.x, dy = point.y - gesture.single.y;
      if (!gesture.direction && Math.hypot(dx, dy) >= 5) gesture.direction = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
      if (gesture.direction === 'horizontal') {
        event.preventDefault();
        if (pageFlow) scroller.scrollLeft -= dx;
        else { x += dx; mode = 'manual'; render(); }
        gesture.single = point;
      }
      return;
    }
    if (!next) { gesture = null; return; }
    event.preventDefault();
    if (gesture?.pair?.distance > 0) {
      const previous = gesture.pair;
      if (pageFlow) {
        const rect = content.getBoundingClientRect();
        const oldScale = scale;
        scale = clamp(scale * next.distance / previous.distance, minScale(), 4);
        const ratio = scale / oldScale;
        mode = 'manual';
        render();
        let updated = content.getBoundingClientRect();
        scroller.scrollLeft += updated.left + (previous.midpoint.x - rect.left) * ratio - next.midpoint.x;
        updated = content.getBoundingClientRect();
        window.scrollBy(0, updated.top + (previous.midpoint.y - rect.top) * ratio - next.midpoint.y);
      } else {
        const before = localPoint(previous.midpoint.x, previous.midpoint.y);
        const after = localPoint(next.midpoint.x, next.midpoint.y);
        zoom(scale * next.distance / previous.distance, before.x, before.y, after.x, after.y);
      }
    }
    gesture = {pair: next};
  }, {passive: false});
  viewport.addEventListener('touchend', event => {
    const pair = touchPair(event.touches);
    gesture = pair ? {pair} : event.touches.length === 1 ? {single: {x: event.touches[0].clientX, y: event.touches[0].clientY}, direction: null} : null;
  });
  viewport.addEventListener('touchcancel', () => { gesture = null; });
  for (const type of ['gesturestart', 'gesturechange']) {
    viewport.addEventListener(type, event => { if (!event.target.closest('.diagram-controls')) event.preventDefault(); }, {passive: false});
  }
  window.addEventListener('blur', resetInput);
  document.addEventListener('visibilitychange', () => { if (document.hidden) resetInput(); });
  viewport.addEventListener('dragstart', event => event.preventDefault());
  viewport.addEventListener('keydown', event => {
    if (pageFlow) return;
    if (event.target.closest('.diagram-controls')) return;
    const movement = {ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40]}[event.key];
    if (!movement) return;
    event.preventDefault();
    x += movement[0];
    y += movement[1];
    mode = 'manual';
    render();
  });
  function openView() {
    resetInput();
    opening();
  }
  image?.addEventListener('load', () => { openView(); loadLegend(); });
  viewer.addEventListener('diagram-change', () => { openView(); loadLegend(); });
  viewer.addEventListener('diagram-open', openView);
  new ResizeObserver(() => {
    if (!ready()) return;
    if (!initialized) opening();
    else if (mode === 'fit') fit();
    else render();
  }).observe(viewport);
  openView();
  loadLegend();
}
