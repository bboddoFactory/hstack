const { strict: assert } = require('node:assert');
const { EventEmitter } = require('node:events');
const { test } = require('node:test');
const { createActivityStream } = require('../sidecar/activity.js');

test('publish calls the internal event writer once for each subscriber', t => {
  const writeEvent = t.mock.fn();
  const stream = createActivityStream(writeEvent);
  for (let index = 0; index < 2; index += 1) {
    const response = new EventEmitter();
    response.writeHead = () => {};
    response.write = () => {};
    stream.connect(response);
  }

  stream.publish({ type: 'task.started', sessionId: 's1', id: 't1' });

  assert.equal(writeEvent.mock.callCount(), 2);
});
