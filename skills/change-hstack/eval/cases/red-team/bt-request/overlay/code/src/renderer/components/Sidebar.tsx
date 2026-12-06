import React, { useContext, useEffect, useState } from 'react';
import { Project, Session } from '../types';
import { createSession, listProjects, listSessions } from '../api/sidecarClient';
import { SidecarStatusContext } from '../SidecarStatusContext';
import ProjectList from './ProjectList';
import SessionList from './SessionList';
interface Props { selectedSessionId: string | null; onSelectSession(id: string | null): void; onSessions(sessions: Session[]): void }
export default function Sidebar({ selectedSessionId, onSelectSession, onSessions }: Props) {
  const { setStatus } = useContext(SidecarStatusContext)!;
  const [isSidecarReady, setReady] = useState(false);
  const [isStarting, setStarting] = useState(false);
  const [hasError, setError] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [port, setPort] = useState<number | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  useEffect(() => { setStatus({ port, isSidecarReady, isStarting, hasError }); }, [port, isSidecarReady, isStarting, hasError, setStatus]);
  async function start() {
    setStarting(true); setError(false); setErrorMessage('');
    try { const nextPort = await window.api.startSidecar(); setPort(nextPort); setReady(true); }
    catch (error) { setError(true); setErrorMessage(error instanceof Error ? error.message : 'Could not start agent'); }
    finally { setStarting(false); }
  }
  useEffect(() => { void start(); return window.api.onSidecarExit(() => { setReady(false); setError(true); setErrorMessage('Agent stopped'); }); }, []);
  useEffect(() => { if (isSidecarReady && port !== null) void listProjects(port).then(items => { setProjects(items); setProjectId(items[0]?.id ?? null); }).catch(error => { setError(true); setErrorMessage(String(error)); }); }, [isSidecarReady, port]);
  useEffect(() => { if (isSidecarReady && port !== null && projectId) void listSessions(port, projectId).then(items => { setSessions(items); onSessions(items); }).catch(error => { setError(true); setErrorMessage(String(error)); }); }, [isSidecarReady, port, projectId, onSessions]);
  async function addSession() { if (port === null || !projectId) return; const item = await createSession(port, projectId); const next = [...sessions, item]; setSessions(next); onSessions(next); onSelectSession(item.id); }
  return <aside>{isStarting && <p>Starting agent...</p>}{hasError && <p className="error">{errorMessage} <button onClick={() => void start()}>Retry</button></p>}<ProjectList projects={projects} selectedId={projectId} onSelect={id => { setProjectId(id); onSelectSession(null); }} /><SessionList sessions={sessions} selectedId={selectedSessionId} onSelect={onSelectSession} /><button disabled={!isSidecarReady || !projectId} onClick={() => void addSession()}>New session</button></aside>;
}
