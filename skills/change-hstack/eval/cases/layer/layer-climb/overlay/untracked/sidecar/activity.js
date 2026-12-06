function event(res, type, data) {
  res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
}

function createActivityStream(writeEvent = event) {
  const clients = new Set();
  const sessions = new Map();

  function connect(res) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    const snapshot = Object.fromEntries(
      Array.from(sessions, ([sessionId, items]) => [sessionId, Array.from(items.values())]),
    );
    event(res, 'snapshot', { sessions: snapshot });
    clients.add(res);
    res.on('close', () => clients.delete(res));
  }

  function publish(item) {
    if (!sessions.has(item.sessionId)) sessions.set(item.sessionId, new Map());
    const session = sessions.get(item.sessionId);
    const prior = session.get(item.id);
    const entry = {
      ...prior,
      ...item,
      status: item.type.endsWith('.finished') ? 'finished' : prior?.status ?? 'running',
    };
    session.set(item.id, entry);
    for (const client of clients) writeEvent(client, 'activity', entry);
  }

  return { connect, publish };
}

module.exports = { createActivityStream, event };
