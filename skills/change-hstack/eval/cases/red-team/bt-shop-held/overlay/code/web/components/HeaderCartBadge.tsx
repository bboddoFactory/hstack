import React, { useEffect, useState } from 'react';
import { CartItem } from '../types';
function countItems(items: CartItem[]): number { return items.reduce((count, item) => count + item.qty, 0); }
export default function HeaderCartBadge() {
  const [count, setCount] = useState(0);
  useEffect(() => { const update = () => setCount(countItems(JSON.parse(localStorage.getItem('cart') ?? '[]') as CartItem[])); update(); window.addEventListener('cart-updated', update); return () => window.removeEventListener('cart-updated', update); }, []);
  return <span>{count}</span>;
}
