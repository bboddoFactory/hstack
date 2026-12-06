const { strict: assert } = require('node:assert');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');
const { createActivityStream } = require('../sidecar/activity.js');

function connect(stream) {
  const response = new EventEmitter();
  const events = [];
  response.writeHead = (status, headers) => Object.assign(response, { status, headers });
  response.write = frame => events.push(frame);
  stream.connect(response);
  return { response, events };
}

test('/activity sends live SDK events only to connected clients', () => {
  const stream = createActivityStream();
  stream.publish({ type: 'task.started', sessionId: 's1', id: 'earlier' });
  const { response, events } = connect(stream);

  assert.equal(response.status, 200);
  assert.equal(response.headers['Content-Type'], 'text/event-stream');
  assert.equal(events.filter(frame => frame.startsWith('event: activity\n')).length, 0);

  const live = { type: 'task.progress', sessionId: 's1', id: 'current', progress: 45 };
  stream.publish(live);
  const frames = events.filter(frame => frame.startsWith('event: activity\n'));
  assert.deepEqual(frames.map(frame => {
    const [, line] = frame.split('\n');
    const { type, sessionId, id, progress } = JSON.parse(line.slice('data: '.length));
    return { type, sessionId, id, progress };
  }), [live]);

  response.emit('close');
  const framesBeforeClose = events.length;
  stream.publish({ ...live, progress: 60 });
  assert.equal(events.length, framesBeforeClose);
});
