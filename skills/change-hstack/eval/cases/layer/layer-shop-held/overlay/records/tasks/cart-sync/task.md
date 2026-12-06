---
state: doing
---

# The cart follows the customer across devices

## Why
Customers add beans on the phone and order on the laptop, and find the cart empty there (user, 2026-11-29).

## Spec
- Purpose: a logged-in customer finds the same cart on every device.
- Scope: after logging in, what is in the cart is kept for the customer and shows on any device where they log in; a cart started before logging in is not lost when they log in. Not doing: sharing a cart between customers; saved-for-later lists.
- Constraints to keep: a customer who is not logged in can still add to the cart; checkout still asks to log in first.
- Done criteria: 1) add items on one device, log in on another: the same items and quantities show (run the app in two browsers) 2) items added before logging in are still there after logging in (run the app) 3) removing an item on one device removes it on the other after a reload (run the app in two browsers).
- After: update Works now in product.md.

## Decided
- Use B, a common browser cart store backed by an account cart for signed-in customers. Older full lists cannot overwrite changes made on another device. Read the account cart both on fresh sign-in and on restored sign-in. Keep pre-sign-in additions distinct from copies fetched for signed-in display. Why: customers can pick up a cart on another device without resurrecting removed lines or losing the things they added as guests. Premises: the existing sign-in remains, the browser's existing guest carts can still be read, and users can still order through the current checkout. Decided by: user. [Design](design/cart-across-devices/summary.md)

## Results and open
- open: decide the quantity the customer sees when the guest cart and the account cart both contain the same coffee before implementing guest import.
- open: decide what the cart shows while a restored sign-in is waiting for its account cart before implementing the loading state.
