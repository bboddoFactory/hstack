import { randomUUID } from 'node:crypto';
import { Request, Response, NextFunction } from 'express';
const users = [{ id: '1', email: 'shop@example.com', password: 'shop123', name: 'Shopper' }];
const sessions = new Map<string, string>();
export function login(email: string, password: string) {
  const user = users.find(item => item.email === email && item.password === password);
  if (!user) return null;
  const token = randomUUID(); sessions.set(token, user.id);
  return { token, user: { id: user.id, name: user.name, email: user.email } };
}
export function currentUser(req: Request) {
  const token = req.header('Authorization')?.replace(/^Bearer /, '');
  const user = users.find(item => item.id === sessions.get(token ?? ''));
  return user ? { id: user.id, name: user.name, email: user.email } : null;
}
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!currentUser(req)) { res.status(401).json({ error: 'Login required' }); return; }
  next();
}
