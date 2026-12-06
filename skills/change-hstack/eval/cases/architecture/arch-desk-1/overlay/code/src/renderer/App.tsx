import React, { useState } from 'react';
import Sidebar from './components/Sidebar';
import { Session } from './types';
export default function App() {
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const selected = sessions.find(session => session.id === selectedSessionId);
  return <div className="app"><Sidebar selectedSessionId={selectedSessionId} onSelectSession={setSelectedSessionId} onSessions={setSessions} /><main>{selected?.title ?? 'Select a session'}</main></div>;
}
