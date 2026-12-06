export interface Product { id: string; name: string; price: number; description: string }
export const products: Product[] = [
  { id: 'mug', name: 'Coffee mug', price: 14.5, description: 'A ceramic mug.' },
  { id: 'bag', name: 'Canvas bag', price: 28, description: 'A reusable bag.' }
];
