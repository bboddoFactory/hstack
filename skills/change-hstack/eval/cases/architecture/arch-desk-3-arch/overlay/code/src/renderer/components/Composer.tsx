import React, { useState } from 'react';
export default function Composer({ disabled, onSend }: { disabled: boolean; onSend(text: string): void }) {
  const [text, setText] = useState('');
  return <form onSubmit={event => { event.preventDefault(); if (text.trim()) { onSend(text); setText(''); } }}><input value={text} disabled={disabled} onChange={event => setText(event.target.value)} /><button disabled={disabled}>Send</button></form>;
}
