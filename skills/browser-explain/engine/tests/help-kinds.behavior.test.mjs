// Help split by diagram kind (hstack task 설명-자료-서버, layer 2).
// What the agent sees: `--help` is short (how to call, the kinds, how to ask for one kind). `--help <kind>` gives the
// rules every kind shares plus that kind's own input and one example, and nothing about the other kinds. The example
// draws as given. An unknown kind is refused and the kinds are listed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { draw } from './helpers/state.mjs';
import { help, example } from './helpers/help.mjs';

const KINDS = ['component', 'data-flow', 'sequence', 'system-context', 'container', 'erd', 'flowchart', 'state-machine'];

test('--help is short: how to call, the kinds, and how to ask for one kind', () => {
  const r = help();
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
  assert.ok(Buffer.byteLength(r.stdout) <= 2500, `--help is ${Buffer.byteLength(r.stdout)} bytes`);
  for (const word of ['--input', '--output', '--log', '--help <', ...KINDS]) assert.ok(r.stdout.includes(word), `--help mentions ${word}`);
  assert.ok(!r.stdout.includes('"diagram"'), '--help carries no example');
});

for (const kind of KINDS) {
  test(`--help ${kind}: shared rules, its own input and an example that draws, nothing about other kinds`, async () => {
    const r = help(kind);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
    assert.ok(Buffer.byteLength(r.stdout) <= 8000, `--help ${kind} is ${Buffer.byteLength(r.stdout)} bytes`);
    for (const word of ['title', 'description', 'undecided', 'change']) assert.ok(r.stdout.includes(word), `--help ${kind} has the shared rule ${word}`);
    const sample = example(r.stdout);
    assert.equal(sample.diagram, kind);
    for (const other of KINDS.filter(k => k !== kind))
      assert.ok(!r.stdout.includes(`"diagram":"${other}"`) && !r.stdout.includes(`"diagram": "${other}"`), `--help ${kind} carries no ${other} example`);
    const { result, svg } = await draw(sample);
    assert.equal(result.code, 0, `the ${kind} example draws: ${result.stdout}${result.stderr}`);
    assert.match(svg, /^<svg/);
  });
}

test('--help with an unknown kind is refused and names the kinds', () => {
  const r = help('pie');
  assert.notEqual(r.status, 0);
  for (const kind of KINDS) assert.ok((r.stdout + r.stderr).includes(kind), `the refusal names ${kind}`);
});
