---
state: doing
---

# 장바구니의 Checkout 표기 수정

## Why
사용자가 장바구니에 담은 뒤 `Chekout`이라고 잘못 쓰인 버튼을 봤다.

## Spec
- 사용자가 버튼에서 `Checkout`이라고 읽을 수 있게 오타 한 곳을 바로잡는다.
- 로컬 미리보기에서 상품을 하나 담고 Cart를 열어 버튼 글자를 확인한다.

## Decided
- Cart 페이지의 버튼 글자만 고친다. Reason: 사용자가 기존 위치에서 버튼을 찾는 데 문제가 없었다. Decided by: user.

## Results and open
- [user] 로컬 미리보기의 Cart에서 `Checkout`으로 표시되는 것을 확인했다.
- Result: `index.html`의 Cart에 있는 버튼. `python3 -m http.server 8765`로 미리보기를 열 수 있다.
