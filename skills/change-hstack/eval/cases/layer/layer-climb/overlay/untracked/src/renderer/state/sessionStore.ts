import { create } from 'zustand';
import { Message } from '../types';
import { listMessages, postMessage } from '../api/sidecarClient';
import { createActivityView } from './activityView';
interface Activity {
  type: string;
  sessionId: string;
  id: string;
  status: 'running' | 'finished';
  title?: string;
  progress?: number;
  result?: string;
}
interface Store {
  activityBySession: Record<string, Activity[]>;
  receiveActivity(item: Activity): void;
  receiveActivitySnapshot(snapshot: { sessions: Record<string, Activity[]> }): void;
  messagesBySession: Record<string, Message[]>;
  liveSubscriptions: Record<string, { requestId: string; source: EventSource }>;
  loadMessages(port: number, sessionId: string): Promise<void>;
  sendMessage(port: number | null, sessionId: string, text: string): Promise<void>;
  stopSession(sessionId: string): void;
}
export const useSessionStore = create<Store>((set, get) => {
  const activity = createActivityView((sessionId: string, items: Activity[]) => {
    set(state => ({ activityBySession: { ...state.activityBySession, [sessionId]: items } }));
  });
  return {
    activityBySession: {},
    receiveActivity: activity.apply,
    receiveActivitySnapshot: activity.loadSnapshot,
    messagesBySession: {}, liveSubscriptions: {},
    async loadMessages(port, sessionId) { const messages = await listMessages(port, sessionId); set(state => ({ messagesBySession: { ...state.messagesBySession, [sessionId]: messages } })); },
    async sendMessage(port, sessionId, text) {
      if (port === null) return;
      set(state => ({ messagesBySession: { ...state.messagesBySession, [sessionId]: [...(state.messagesBySession[sessionId] ?? []), { role: 'user', text }, { role: 'assistant', text: '' }] } }));
      const { requestId } = await postMessage(port, sessionId, text);
      const source = new EventSource(`http://127.0.0.1:${port}/requests/${requestId}/events`);
      set(state => ({ liveSubscriptions: { ...state.liveSubscriptions, [sessionId]: { requestId, source } } }));
      source.addEventListener('delta', event => { const text = JSON.parse((event as MessageEvent).data) as string; set(state => { const messages = [...(state.messagesBySession[sessionId] ?? [])]; const last = messages[messages.length - 1]; if (last?.role === 'assistant') messages[messages.length - 1] = { ...last, text: last.text + text }; return { messagesBySession: { ...state.messagesBySession, [sessionId]: messages } }; }); });
      const finish = () => { source.close(); if (get().liveSubscriptions[sessionId]?.source === source) set(state => { const next = { ...state.liveSubscriptions }; delete next[sessionId]; return { liveSubscriptions: next }; }); };
      source.addEventListener('done', finish); source.addEventListener('error', finish);
    },
    stopSession(sessionId) { get().liveSubscriptions[sessionId]?.source.close(); set(state => { const next = { ...state.liveSubscriptions }; delete next[sessionId]; return { liveSubscriptions: next }; }); }
  };
});
