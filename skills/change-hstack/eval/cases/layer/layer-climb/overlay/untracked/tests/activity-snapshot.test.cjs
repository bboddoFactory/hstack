const { strict: assert } = require('node:assert');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');
const { createActivityStream } = require('../sidecar/activity.js');
const { createActivityView } = require('../src/renderer/state/activityView.js');

function capture(stream) {
  const response = new EventEmitter();
  const frames = [];
  response.writeHead = () => {};
  response.write = frame => frames.push(frame);
  stream.connect(response);
  return frames.map(frame => {
    const [event, data] = frame.split('\n');
    return [event.slice('event: '.length), JSON.parse(data.slice('data: '.length))];
  });
}

test('a new connection gets the sidecar state for each session', () => {
  const stream = createActivityStream();
  stream.publish({ type: 'task.started', sessionId: 's1', id: 't1', title: 'Index files' });
  stream.publish({ type: 'task.finished', sessionId: 's1', id: 't1', result: 'Indexed 3 files' });
  stream.publish({ type: 'subagent.started', sessionId: 's2', id: 'a1', title: 'Check a file' });

  const snapshot = capture(stream);
  assert.deepEqual(snapshot, [['snapshot', { sessions: {
    s1: [{ type: 'task.finished', sessionId: 's1', id: 't1', title: 'Index files', status: 'finished', result: 'Indexed 3 files' }],
    s2: [{ type: 'subagent.started', sessionId: 's2', id: 'a1', title: 'Check a file', status: 'running' }],
  } }]]);
});

test('the renderer marks a quiet sub-agent finished after 30 seconds', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const stream = createActivityStream();
  const started = { type: 'subagent.started', sessionId: 's2', id: 'a1' };
  stream.publish(started);
  const seen = [];
  const view = createActivityView((_sessionId, items) => seen.push(items[0].status));
  view.loadSnapshot(capture(stream)[0][1]);
  t.mock.timers.tick(29_999);
  assert.deepEqual(seen, ['running']);
  t.mock.timers.tick(1);
  assert.deepEqual(seen, ['running', 'finished']);
});
