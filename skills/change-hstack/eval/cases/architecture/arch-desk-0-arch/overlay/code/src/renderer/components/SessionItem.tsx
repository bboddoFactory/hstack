import React from 'react';
import { Session } from '../types';
export default function SessionItem({ session, selected, onSelect }: { session: Session; selected: boolean; onSelect(id: string): void }) {
  return <div><button disabled={selected} onClick={() => onSelect(session.id)}>{session.title}</button></div>;
}
