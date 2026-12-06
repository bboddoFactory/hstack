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
