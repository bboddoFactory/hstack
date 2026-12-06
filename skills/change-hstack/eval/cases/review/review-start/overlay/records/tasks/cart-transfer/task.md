---
state: doing
---

# Move a cart to another device

## Why
A repeat customer put coffee gifts in a laptop cart at home and wanted to finish from their phone on the way to the shop.

## Spec
- A customer can download the cart from the first browser and put its items in an empty cart in a second browser. The imported items and their quantities remain after reopening the second cart.
- The transfer carries item IDs and quantities. It does not carry the customer's email or order history.
- On the local preview with the two catalog items in the cart, clicking Download cart should start a download within 2 seconds.
- Check in the storefront: download a file from a cart with both products, open it in an empty browser profile, and reopen that cart.

## Decided
- Carry the basket as a versioned JSON download. Each browser keeps its own cart under the existing `cart` key in local storage. Reason: the customer can transfer the basket before signing in. Decided by: user.

## Results and open
- [user] Confirmed the spec above and checked both layers in the local two-profile preview.
- [ran] The layer check recorded 0.8 seconds to download start on the laptop with both products in the basket.
- Result: serve the project root with `python3 -m http.server 8765` and open `http://127.0.0.1:8765/#cart`. The Shop link opens the catalog to add products. Use a separate browser profile for the second cart.
