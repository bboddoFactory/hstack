# The cart follows a signed-in customer

## Chosen B with the review conditions

The common browser store accepts individual changes from the screens. The account cart stores signed-in lines and accepts item operations, so a late list cannot overwrite other changes. The store fetches the account cart on fresh sign-in and on restored sign-in. It keeps a browser's guest additions separate from any copy it fetched for display. It reads existing guest carts so customers can keep what they added.

| What | Decided by now | Decided by, per candidate | Can't change together |
|---|---|---|---|
| Cart contents and quantity after a change | Product and cart pages write browser-local `cart`. Checkout clears it on success | B: common store holds local guest lines. The server account cart decides signed-in contents from item changes. The store reads the account cart after fresh and restored sign-in | Existing browser-local `cart` entries |
| Values shown as cart count, subtotal and checkout amount | Header counts units, cart page totals lines, checkout adds shipping to the subtotal | B: common store supplies shared cart values for the views. The shipping rule remains with checkout | None |
| Current authenticated account | Server verifies tokens. AuthProvider restores or establishes the authenticated browser user | B: keep the existing verification and browser auth state. The cart uses the authenticated account it receives | Already stored browser login tokens |

Use the same cart data in the existing product, cart, header and checkout views. The order flow stays available while the new cart path is checked.
