function event(res, type, data) {
  res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
}

function createActivityStream(writeEvent = event) {
  const clients = new Set();

  function connect(res) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    clients.add(res);
    res.on('close', () => clients.delete(res));
  }

  function publish(item) {
    for (const client of clients) writeEvent(client, 'activity', item);
  }

  return { connect, publish };
}

module.exports = { createActivityStream, event };
