import React from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import HeaderCartBadge from './components/HeaderCartBadge';
import LoginPage from './pages/LoginPage';
import ProductListPage from './pages/ProductListPage';
import ProductPage from './pages/ProductPage';
import CartPage from './pages/CartPage';
import CheckoutPage from './pages/CheckoutPage';
export default function App() { return <><header><Link to="/">Shop</Link> <Link to="/cart">Cart <HeaderCartBadge /></Link> <Link to="/login">Login</Link></header><main><Routes><Route path="/" element={<ProductListPage />} /><Route path="/products/:id" element={<ProductPage />} /><Route path="/cart" element={<CartPage />} /><Route path="/checkout" element={<CheckoutPage />} /><Route path="/login" element={<LoginPage />} /></Routes></main></>; }
