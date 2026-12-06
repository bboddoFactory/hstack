const plug = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12h1M2 6h6v12H2zM8 9.5h3M8 14.5h3M17 6h5v12h-5zM17 9.5h2M17 14.5h2M15 3L11 21"/></svg>';

export async function read(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    if (response.status === 404) return { kind: 'missing' };
    if ([502, 503, 504].includes(response.status)) return { kind: 'unreachable' };
    if (!response.ok) return { kind: 'server' };
    if (options.method?.toUpperCase() === 'HEAD') return { kind: 'ok' };

    const text = await response.text();
    try { return { kind: 'ok', data: JSON.parse(text) }; }
    catch { return { kind: 'server' }; }
  } catch {
    return { kind: 'unreachable' };
  } finally {
    clearTimeout(timer);
  }
}

export function failBlock({ what, kind, retry }) {
  const unreachable = kind === 'unreachable';
  const block = document.createElement('div');
  block.className = 'state-block';
  block.setAttribute('role', 'alert');
  if (unreachable) block.insertAdjacentHTML('beforeend', plug);

  const title = document.createElement('p');
  title.className = 'state-title';
  title.textContent = `${what} 불러오지 못했습니다`;

  const description = document.createElement('p');
  description.className = 'state-description';
  description.textContent = unreachable ? '맥에서 허브 서버가 켜져 있는지 확인해 주세요.' : '잠시 뒤 다시 시도해 주세요.';

  const button = document.createElement('button');
  button.className = 'state-action';
  button.type = 'button';
  button.textContent = '다시 시도';
  button.addEventListener('click', retry);

  block.append(title, description, button);
  return block;
}
