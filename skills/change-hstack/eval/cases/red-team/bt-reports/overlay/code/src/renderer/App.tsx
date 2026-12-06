import React, { useState } from 'react';
import Sidebar from './components/Sidebar';
import ConversationScreen from './components/ConversationScreen';
import { Session } from './types';
import { SidecarStatus, SidecarStatusContext } from './SidecarStatusContext';
export default function App() {
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [status, setStatus] = useState<SidecarStatus>({ port: null, isSidecarReady: false, isStarting: false, hasError: false });
  const selected = sessions.find(session => session.id === selectedSessionId);
  return <SidecarStatusContext.Provider value={{ status, setStatus }}><div className="app"><Sidebar selectedSessionId={selectedSessionId} onSelectSession={setSelectedSessionId} onSessions={setSessions} /><main>{selected ? <ConversationScreen key={selected.id} session={selected} /> : 'Select a session'}</main></div></SidecarStatusContext.Provider>;
}
