import { CartItem, Product, User } from './types';
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`Request failed: ${response.status}`);
  return response.json() as Promise<T>;
}
export const getProducts = () => request<Product[]>('/api/products');
export const getProduct = (id: string) => request<Product>(`/api/products/${encodeURIComponent(id)}`);
export const login = (email: string, password: string) => request<{ token: string; user: User }>('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
export const getMe = (token: string) => request<User>('/api/me', { headers: { Authorization: `Bearer ${token}` } });
export const createOrder = (token: string, items: CartItem[], total: string) => request<{ id: string }>('/api/orders', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ items, total }) });
