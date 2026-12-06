import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CartItem } from '../types';
function cartTotal(items: CartItem[]): number { return Math.round(items.reduce((sum, item) => sum + item.price * item.qty, 0) * 100) / 100; }
export default function CartPage() {
  const [items, setItems] = useState<CartItem[]>(() => JSON.parse(localStorage.getItem('cart') ?? '[]') as CartItem[]);
  function save(next: CartItem[]) { setItems(next); localStorage.setItem('cart', JSON.stringify(next)); window.dispatchEvent(new Event('cart-updated')); }
  return <><h1>Cart</h1>{items.map(item => <p key={item.productId}>{item.name} ${item.price} <input type="number" min="1" value={item.qty} onChange={event => save(items.map(line => line.productId === item.productId ? { ...line, qty: Math.max(1, Number(event.target.value)) } : line))} /><button onClick={() => save(items.filter(line => line.productId !== item.productId))}>Remove</button></p>)}<p>Total: ${cartTotal(items)}</p><Link to="/checkout">Checkout</Link></>;
}
