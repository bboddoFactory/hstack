import React, { createContext, useContext, useEffect, useState } from 'react';
import { User } from '../types';
import * as api from '../api';
interface Auth { token: string | null; user: User | null; signIn(email: string, password: string): Promise<void>; signOut(): void }
const AuthContext = createContext<Auth | null>(null);
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('shop.token'));
  const [user, setUser] = useState<User | null>(null);
  useEffect(() => { if (token) void api.getMe(token).then(setUser).catch(() => { localStorage.removeItem('shop.token'); setToken(null); setUser(null); }); }, [token]);
  async function signIn(email: string, password: string) { const result = await api.login(email, password); localStorage.setItem('shop.token', result.token); setToken(result.token); setUser(result.user); }
  function signOut() { localStorage.removeItem('shop.token'); setToken(null); setUser(null); }
  return <AuthContext.Provider value={{ token, user, signIn, signOut }}>{children}</AuthContext.Provider>;
}
export function useAuth() { const auth = useContext(AuthContext); if (!auth) throw new Error('AuthProvider missing'); return auth; }
