// Pictures paint with colour roles (`fill="var(--paper)"`, defined once in the picture's own <style>). Tests that read what
// was painted read it as the light value of the role, so they keep asserting the same hex values as before.
const rolesOf = svg => {
  const block = [...svg.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => m[1]).find(css => css.includes('--paper:')) ?? '';
  const light = block.match(/svg\.hd\{([^}]*)\}/)?.[1] ?? '';
  return {block, values: Object.fromEntries(light.split(';').filter(Boolean).map(d => d.split(':')))};
};
// The svg text with the colour <style> taken out and every var(--role) replaced by its light value.
export const lightSvg = svg => {
  const {block, values} = rolesOf(svg);
  return svg.replace(`<style>${block}</style>`, '').replace(/var\((--[\w-]+)\)/g, (m, name) => values[name] ?? m);
};
