export const catalog = {
  mug: { name: 'Coffee mug', price: 14.50 },
  bag: { name: 'Canvas bag', price: 28.00 },
};

export function serializeCart(lines) {
  return JSON.stringify({
    version: 1,
    items: lines.map(({ productId, qty }) => ({ productId, qty })),
  });
}

export function restoreCart(current, contents) {
  const file = JSON.parse(contents);
  if (file?.version !== 1 || !Array.isArray(file.items)) {
    throw new Error('Unknown cart file');
  }

  const merged = new Map(current.map(line => [line.productId, { ...line }]));
  for (const { productId, qty } of file.items) {
    if (!Object.hasOwn(catalog, productId) || !Number.isSafeInteger(qty) || qty < 1) {
      throw new Error('Unknown cart item');
    }
    const previous = merged.get(productId);
    merged.set(productId, { productId, ...catalog[productId], qty: (previous?.qty ?? 0) + qty });
  }
  return [...merged.values()];
}
