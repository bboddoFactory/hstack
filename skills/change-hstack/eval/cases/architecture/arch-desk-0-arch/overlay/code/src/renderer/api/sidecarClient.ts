import { Project, Session } from '../types';
async function request<T>(port: number, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, init);
  if (!response.ok) throw new Error(`Request failed: ${response.status}`);
  return response.json() as Promise<T>;
}
export const listProjects = (port: number) => request<Project[]>(port, '/projects');
export const listSessions = (port: number, projectId: string) => request<Session[]>(port, `/projects/${encodeURIComponent(projectId)}/sessions`);
export const createSession = (port: number, projectId: string) => request<Session>(port, `/projects/${encodeURIComponent(projectId)}/sessions`, { method: 'POST' });
