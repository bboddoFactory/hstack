import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cartTotal } from '../web/cart-total.ts';

const house = { productId: 'house', name: 'House Blend', price: 12.5, qty: 2 };
const decaf = { productId: 'decaf', name: 'Decaf', price: 9.75, qty: 1 };

test('the cart subtotal adds the prices for all quantities', () => {
  assert.equal(cartTotal([house, decaf]), 34.75);
});

test('changing a quantity replaces the old line amount', () => {
  assert.equal(cartTotal([{ ...house, qty: 3 }, decaf]), 47.25);
});
