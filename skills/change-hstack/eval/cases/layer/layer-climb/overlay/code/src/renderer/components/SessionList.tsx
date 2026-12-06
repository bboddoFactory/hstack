import React from 'react';
import { Session } from '../types';
import SessionItem from './SessionItem';
export default function SessionList({ sessions, selectedId, onSelect }: { sessions: Session[]; selectedId: string | null; onSelect(id: string): void }) {
  return <section><h2>Sessions</h2>{sessions.map(session => <SessionItem key={session.id} session={session} selected={session.id === selectedId} onSelect={onSelect} />)}</section>;
}
