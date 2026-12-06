import React, { useContext, useEffect } from 'react';
import { Session } from '../types';
import { SidecarStatusContext } from '../SidecarStatusContext';
import { useSessionStore } from '../state/sessionStore';
import MessageList from './MessageList';
import Composer from './Composer';
export default function ConversationScreen({ session }: { session: Session }) {
  const { status } = useContext(SidecarStatusContext)!;
  const messages = useSessionStore(state => state.messagesBySession[session.id]);
  const isStreaming = useSessionStore(state => Boolean(state.activeStream));
  const { loadMessages, sendMessage, stopStream } = useSessionStore();
  useEffect(() => { if (status.port !== null) void loadMessages(status.port, session.id); }, [status.port, session.id, loadMessages]);
  useEffect(() => () => stopStream(), [stopStream]);
  const canSend = status.isSidecarReady && !status.isStarting && !status.hasError && !isStreaming;
  return <><h1>{session.title}</h1>{status.hasError && <p>Agent stopped</p>}<MessageList messages={messages ?? []} /><Composer disabled={!canSend} onSend={text => void sendMessage(status.port, session.id, text)} /></>;
}
