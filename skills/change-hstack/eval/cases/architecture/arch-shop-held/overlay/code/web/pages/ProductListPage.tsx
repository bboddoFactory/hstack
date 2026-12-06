import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getProducts } from '../api';
import { Product } from '../types';
export default function ProductListPage() { const [products, setProducts] = useState<Product[]>([]); useEffect(() => { void getProducts().then(setProducts); }, []); return <><h1>Products</h1>{products.map(product => <p key={product.id}><Link to={`/products/${product.id}`}>{product.name}</Link> ${product.price}</p>)}</>; }
