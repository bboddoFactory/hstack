import React, { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { getProduct } from '../api';
import { CartItem, Product } from '../types';
export default function ProductPage() {
  const { id } = useParams(); const [product, setProduct] = useState<Product | null>(null);
  useEffect(() => { if (id) void getProduct(id).then(setProduct); }, [id]);
  function addToCart() {
    if (!product) return;
    const cart: CartItem[] = JSON.parse(localStorage.getItem('cart') ?? '[]');
    const item = cart.find(line => line.productId === product.id);
    if (item) item.qty += 1; else cart.push({ productId: product.id, name: product.name, price: product.price, qty: 1 });
    localStorage.setItem('cart', JSON.stringify(cart)); window.dispatchEvent(new Event('cart-updated'));
  }
  return product ? <><h1>{product.name}</h1><p>{product.description}</p><p>${product.price}</p><button onClick={addToCart}>Add to cart</button></> : <p>Loading...</p>;
}
