// Reading the engine's --help: run it, and pull the example JSON out of a kind's help.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const cli = resolve(import.meta.dirname, '../../src/cli.mjs');

export const help = (...args) => spawnSync(process.execPath, [cli, '--help', ...args], { encoding: 'utf8', env: { ...process.env, CHROME_PATH: '/nonexistent-hstack-chrome' } });

// The example is the first JSON object after the word 예시.
export function example(text) {
  const at = text.indexOf('예시');
  assert.ok(at >= 0, 'the help has an example (the word 예시)');
  const start = text.indexOf('{', at);
  let depth = 0, end = start, inString = false;
  for (; end < text.length; end++) {
    const c = text[end];
    if (inString) { if (c === '\\') end++; else if (c === '"') inString = false; continue; }
    if (c === '"') inString = true; else if (c === '{') depth++; else if (c === '}' && --depth === 0) break;
  }
  return JSON.parse(text.slice(start, end + 1));
}
