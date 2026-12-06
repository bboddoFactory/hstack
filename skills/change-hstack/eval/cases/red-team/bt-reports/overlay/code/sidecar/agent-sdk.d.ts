declare module 'agent-sdk' {
  export interface Project { id: string; name: string }
  export interface Session { id: string; projectId: string; title: string }
  export interface Message { role: 'user' | 'assistant'; text: string }
  export interface ReplyEvent { type: 'delta'; text: string }
  export interface ActivityEvent { type: 'task.started' | 'task.progress' | 'task.finished' | 'subagent.started' | 'subagent.progress' | 'subagent.finished'; sessionId: string; id: string; title?: string; progress?: number; result?: string }
  export function createAgent(): { activity: { on(listener: (event: ActivityEvent) => void): void }; projects: { list(): Promise<Project[]> }; sessions: { list(projectId: string): Promise<Session[]>; create(projectId: string): Promise<Session>; rename(sessionId: string, title: string): Promise<Session>; messages(sessionId: string): Promise<Message[]>; send(sessionId: string, text: string): AsyncIterable<ReplyEvent> } };
}
