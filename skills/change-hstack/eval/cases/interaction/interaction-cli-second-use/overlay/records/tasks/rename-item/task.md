---
state: doing
---

# Rename a stock code

## Why
Staff need to correct the short names they use to find shelf items.

## Spec
- A shop worker can rename one stock code without changing its quantity. A worker who gives a code that does not exist can tell which item could not be renamed.
- Check by renaming an existing code and inspecting it using its new name. Attempt to rename an unknown code and check that the stock stays as it was.
