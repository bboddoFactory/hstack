import React, { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { createOrder } from '../api';
import { CartItem } from '../types';
function orderTotal(items: CartItem[]): string { const subtotal = items.reduce((sum, item) => sum + item.price * item.qty, 0); return (subtotal + (subtotal < 50 ? 3.99 : 0)).toFixed(2); }
export default function CheckoutPage() {
  const { token } = useAuth(); const [items] = useState<CartItem[]>(() => JSON.parse(localStorage.getItem('cart') ?? '[]') as CartItem[]); const [orderId, setOrderId] = useState(''); const [error, setError] = useState('');
  if (!token) return <Navigate to="/login" replace />;
  async function placeOrder() { try { const order = await createOrder(token!, items, orderTotal(items)); localStorage.removeItem('cart'); window.dispatchEvent(new Event('cart-updated')); setOrderId(order.id); } catch { setError('Order failed'); } }
  return <><h1>Checkout</h1>{orderId ? <p>Order {orderId} placed</p> : <><p>Total: ${orderTotal(items)}</p><button onClick={() => void placeOrder()}>Place order</button></>}{error && <p>{error}</p>}</>;
}
