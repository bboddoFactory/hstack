import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
export default function LoginPage() {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [error, setError] = useState('');
  const { signIn } = useAuth(); const navigate = useNavigate();
  return <form onSubmit={event => { event.preventDefault(); void signIn(email, password).then(() => navigate('/')).catch(() => setError('Login failed')); }}><h1>Login</h1><input type="email" value={email} onChange={event => setEmail(event.target.value)} required /><input type="password" value={password} onChange={event => setPassword(event.target.value)} required /><button>Login</button>{error && <p>{error}</p>}</form>;
}
