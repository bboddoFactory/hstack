export interface Project { id: string; name: string }
export interface Session { id: string; projectId: string; title: string }
declare global { interface Window { api: { startSidecar(): Promise<number>; onSidecarExit(cb: () => void): () => void } } }

export interface Message { role: 'user' | 'assistant'; text: string }
