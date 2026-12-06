import { catalog, restoreCart, serializeCart } from './cart.mjs';

const cartKey = 'cart';
const cartLink = document.querySelector('#cart-link');
const items = document.querySelector('#cart-items');
const total = document.querySelector('#total');
const status = document.querySelector('#status');

function readCart() {
  return JSON.parse(localStorage.getItem(cartKey) ?? '[]');
}

function saveCart(lines) {
  localStorage.setItem(cartKey, JSON.stringify(lines));
  render();
}

function render() {
  const lines = readCart();
  const inCart = location.hash === '#cart';
  document.querySelector('#catalog').hidden = inCart;
  document.querySelector('#cart').hidden = !inCart;
  cartLink.textContent = `Cart (${lines.reduce((sum, item) => sum + item.qty, 0)})`;
  items.replaceChildren();
  for (const line of lines) {
    const row = document.createElement('li');
    const quantity = document.createElement('input');
    quantity.type = 'number';
    quantity.min = 1;
    quantity.value = line.qty;
    quantity.setAttribute('aria-label', `${line.name} quantity`);
    quantity.addEventListener('change', () => {
      const qty = Number(quantity.value);
      if (Number.isSafeInteger(qty) && qty > 0) {
        saveCart(lines.map(item => item.productId === line.productId ? { ...item, qty } : item));
      } else {
        quantity.value = line.qty;
      }
    });
    const remove = document.createElement('button');
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', `Remove ${line.name}`);
    remove.addEventListener('click', () => saveCart(lines.filter(item => item !== line)));
    row.append(`${line.name} $${line.price.toFixed(2)} × `, quantity, ' ', remove);
    items.append(row);
  }
  total.textContent = `Total: $${lines.reduce((sum, line) => sum + line.price * line.qty, 0).toFixed(2)}`;
  document.querySelector('#checkout-button').disabled = lines.length === 0;
}

for (const button of document.querySelectorAll('[data-add]')) {
  button.addEventListener('click', () => {
    const productId = button.dataset.add;
    const lines = readCart();
    const existing = lines.find(item => item.productId === productId);
    if (existing) existing.qty += 1;
    else lines.push({ productId, ...catalog[productId], qty: 1 });
    saveCart(lines);
    status.textContent = `Added ${catalog[productId].name}.`;
  });
}

const checkout = document.querySelector('#checkout');
const email = document.querySelector('#email');
document.querySelector('#checkout-button').addEventListener('click', () => {
  const signedIn = localStorage.getItem('shop-email');
  email.value = signedIn ?? '';
  document.querySelector('#email-label').hidden = Boolean(signedIn);
  checkout.hidden = false;
  if (!signedIn) email.focus();
});
checkout.addEventListener('submit', event => {
  event.preventDefault();
  const lines = readCart();
  if (lines.length === 0) return;
  localStorage.setItem('shop-email', email.value);
  const orders = JSON.parse(localStorage.getItem('shop-orders') ?? '[]');
  const id = orders.length + 1;
  orders.push({ id, email: email.value, items: lines });
  localStorage.setItem('shop-orders', JSON.stringify(orders));
  saveCart([]);
  checkout.hidden = true;
  status.textContent = `Pickup order #${id} placed in this demo.`;
});

const exportButton = document.querySelector('#export-cart');
exportButton?.addEventListener('click', () => {
  const blob = new Blob([serializeCart(readCart())], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'shop-cart.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

const importInput = document.querySelector('#import-cart');
importInput?.addEventListener('change', async () => {
  const [file] = importInput.files;
  if (!file) return;
  try {
    const contents = await file.text();
    saveCart(restoreCart(readCart(), contents));
    status.textContent = 'Cart imported.';
  } catch {
    status.textContent = 'This cart file could not be read.';
  } finally {
    importInput.value = '';
  }
});

window.addEventListener('hashchange', () => {
  status.textContent = '';
  render();
});
render();
