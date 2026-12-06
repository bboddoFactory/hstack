import React from 'react';
import { useSessionStore } from '../state/sessionStore';
import { Session } from '../types';
export default function SessionItem({ session, selected, onSelect }: { session: Session; selected: boolean; onSelect(id: string): void }) {
  const running = useSessionStore(state => Boolean(state.liveSubscriptions[session.id]));
  return <div><button disabled={selected} onClick={() => onSelect(session.id)}>{session.title}</button>{running && <small>running</small>}</div>;
}
