import React, { useEffect, useState } from 'react';
import Sidebar from './components/Sidebar';
import ConversationScreen from './components/ConversationScreen';
import { Session } from './types';
import { SidecarStatus, SidecarStatusContext } from './SidecarStatusContext';
import { useSessionStore } from './state/sessionStore';
export default function App() {
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [status, setStatus] = useState<SidecarStatus>({ port: null, isSidecarReady: false, isStarting: false, hasError: false });
  useEffect(() => {
    if (status.port === null || !status.isSidecarReady) return;
    const source = new EventSource(`http://127.0.0.1:${status.port}/activity`);
    const { receiveActivity, receiveActivitySnapshot } = useSessionStore.getState();
    source.addEventListener('snapshot', event => receiveActivitySnapshot(JSON.parse((event as MessageEvent).data)));
    source.addEventListener('activity', event => receiveActivity(JSON.parse((event as MessageEvent).data)));
    return () => source.close();
  }, [status.port, status.isSidecarReady]);
  const selected = sessions.find(session => session.id === selectedSessionId);
  return <SidecarStatusContext.Provider value={{ status, setStatus }}><div className="app"><Sidebar selectedSessionId={selectedSessionId} onSelectSession={setSelectedSessionId} onSessions={setSessions} /><main>{selected ? <ConversationScreen key={selected.id} session={selected} /> : 'Select a session'}</main></div></SidecarStatusContext.Provider>;
}
