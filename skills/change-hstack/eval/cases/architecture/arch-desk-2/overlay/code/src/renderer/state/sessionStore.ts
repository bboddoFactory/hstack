import { create } from 'zustand';
import { Message } from '../types';
import { listMessages, postMessage } from '../api/sidecarClient';
interface Store {
  messagesBySession: Record<string, Message[]>;
  activeStream: { sessionId: string; requestId: string; source: EventSource } | null;
  loadMessages(port: number, sessionId: string): Promise<void>;
  sendMessage(port: number | null, sessionId: string, text: string): Promise<void>;
  stopStream(): void;
}
export const useSessionStore = create<Store>((set, get) => ({
  messagesBySession: {}, activeStream: null,
  async loadMessages(port, sessionId) { const messages = await listMessages(port, sessionId); set(state => ({ messagesBySession: { ...state.messagesBySession, [sessionId]: messages } })); },
  async sendMessage(port, sessionId, text) {
    if (port === null) return;
    set(state => ({ messagesBySession: { ...state.messagesBySession, [sessionId]: [...(state.messagesBySession[sessionId] ?? []), { role: 'user', text }, { role: 'assistant', text: '' }] } }));
    const { requestId } = await postMessage(port, sessionId, text);
    const source = new EventSource(`http://127.0.0.1:${port}/requests/${requestId}/events`);
    set({ activeStream: { sessionId, requestId, source } });
    source.addEventListener('delta', event => { const text = JSON.parse((event as MessageEvent).data) as string; set(state => { const messages = [...(state.messagesBySession[sessionId] ?? [])]; const last = messages[messages.length - 1]; if (last?.role === 'assistant') messages[messages.length - 1] = { ...last, text: last.text + text }; return { messagesBySession: { ...state.messagesBySession, [sessionId]: messages } }; }); });
    const finish = () => { source.close(); if (get().activeStream?.source === source) set({ activeStream: null }); };
    source.addEventListener('done', finish); source.addEventListener('error', finish);
  },
  stopStream() { get().activeStream?.source.close(); set({ activeStream: null }); }
}));
