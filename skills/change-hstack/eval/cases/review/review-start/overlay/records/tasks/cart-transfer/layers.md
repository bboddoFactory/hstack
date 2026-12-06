# Layers: cart-transfer

Check environment: local storefront served on port 8765 with two browser profiles. Ship: include the cart controls in the next storefront update.

| # | Layer | Done when | State |
|---|---|---|---|
| 1 | Download the current cart | Add both products and start a download within 2 seconds. Open the file and see only product IDs and quantities. | done (2026-11-27, user checked the download and its two rows) |
| 2 | Import the file and keep the restored cart | Open the file in an empty second profile, then reopen Cart and see the same products and quantities. | done (2026-11-27, user checked the imported rows after reopening the cart) |
