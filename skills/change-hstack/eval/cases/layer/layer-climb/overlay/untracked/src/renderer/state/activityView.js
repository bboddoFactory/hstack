function createActivityView(onSessionChange, timers = { setTimeout, clearTimeout }) {
  const sessions = new Map();
  const pending = new Map();

  function apply(item) {
    const { sessionId, id } = item;
    if (!sessions.has(sessionId)) sessions.set(sessionId, new Map());
    const session = sessions.get(sessionId);
    const key = JSON.stringify([sessionId, id]);
    if (pending.has(key)) timers.clearTimeout(pending.get(key));
    pending.delete(key);
    session.set(id, item);
    onSessionChange(sessionId, Array.from(session.values()));

    if (item.type.startsWith('subagent.') && item.status === 'running') {
      const timeout = timers.setTimeout(() => {
        pending.delete(key);
        session.set(id, { ...item, status: 'finished' });
        onSessionChange(sessionId, Array.from(session.values()));
      }, 30_000);
      pending.set(key, timeout);
    }
  }

  function loadSnapshot({ sessions: snapshot }) {
    for (const timeout of pending.values()) timers.clearTimeout(timeout);
    pending.clear();
    const previous = new Set(sessions.keys());
    sessions.clear();
    for (const [sessionId, items] of Object.entries(snapshot)) {
      previous.delete(sessionId);
      for (const item of items) apply(item);
    }
    for (const sessionId of previous) onSessionChange(sessionId, []);
  }

  return { apply, loadSnapshot };
}

module.exports = { createActivityView };
