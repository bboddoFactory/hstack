import React from 'react';
import { Message } from '../types';
export default function MessageList({ messages }: { messages: Message[] }) { return <div>{messages.map((message, index) => <p key={index}><b>{message.role}:</b> {message.text}</p>)}</div>; }
