import { readFileSync } from 'node:fs';
import { parse } from 'postcss';

const ui = (name) => readFileSync(new URL('../ui/src/' + name, import.meta.url), 'utf8');

export function readPageFont() {
  return readFileSync(
    new URL(import.meta.resolve('@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2')),
  );
}

export function readPageFontLicense() {
  return readFileSync(new URL(import.meta.resolve('@fontsource-variable/manrope/LICENSE')), 'utf8');
}

// Keep pages without the application bundle on the same declarations as Web.
export function pageTheme(mode) {
  const names = new Set([
    '--font-interface',
    '--font-code',
    '--background',
    '--foreground',
    '--primary',
    '--primary-foreground',
    '--accent',
    '--destination',
    '--muted',
    '--muted-foreground',
    '--border',
    '--input',
    '--destructive',
  ]);
  const light = new Map();
  const dark = new Map();
  const localized = [];
  for (const rule of parse(ui('styles.css')).nodes) {
    if (rule.type !== 'rule') continue;
    if (rule.selector.startsWith(':root:lang(')) {
      const face = rule.nodes.find((decl) => decl.prop === '--font-interface');
      if (face) localized.push(rule.selector + '{' + face.toString() + '}');
    }
    if (!rule.selectors.includes(':root')) continue;
    for (const decl of rule.nodes) {
      if (decl.type === 'decl' && names.has(decl.prop)) light.set(decl.prop, decl.toString());
      if (decl.type === 'atrule' && decl.name === 'variant' && decl.params === 'dark') {
        for (const color of decl.nodes) {
          if (names.has(color.prop)) dark.set(color.prop, color.toString());
        }
      }
    }
  }
  for (const name of names) {
    if (!light.has(name) || (!name.startsWith('--font-') && !dark.has(name)))
      throw new Error('Missing standalone page theme value ' + name);
  }
  const darkRule = '{color-scheme:dark;' + [...dark.values()].join(';') + '}';
  return [
    ':root{color-scheme:light;' + [...light.values()].join(';') + '}',
    mode === 'attribute'
      ? ':root[data-theme="dark"]' + darkRule
      : '@media(prefers-color-scheme:dark){:root' + darkRule + '}',
    ...localized,
  ].join('\n');
}

// Keep the Android fallback self-contained. Desktop serves just the packaged face.
export function nativePageStyles(font) {
  const source = font === 'inline' ? 'data:font/woff2;base64,' + readPageFont().toString('base64') : 'manrope.woff2';
  const license = readPageFontLicense();
  return [
    '/* ' + license + ' */',
    '@font-face{font-family:"Manrope Variable";font-weight:200 800;font-display:swap;src:url("' +
      source +
      '") format("woff2")}',
    pageTheme('system'),
    ui('native-page.css'),
  ].join('\n');
}
