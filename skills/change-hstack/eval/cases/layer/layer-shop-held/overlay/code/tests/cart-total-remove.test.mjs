import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cartTotal } from '../web/cart-total.ts';

const house = { productId: 'house', name: 'House Blend', price: 12.5, qty: 2 };
const decaf = { productId: 'decaf', name: 'Decaf', price: 9.75, qty: 1 };

test('the cart subtotal adds the prices for all quantities', () => {
  assert.equal(cartTotal([house, decaf]), 34.75);
});

test('removing a line removes its amount from the subtotal', () => {
  assert.equal(cartTotal([decaf]), 9.75);
});

test('the subtotal stays at cent precision', () => {
  assert.equal(cartTotal([{ ...house, price: 0.1 }, { ...decaf, price: 0.7 }]), 0.9);
});
