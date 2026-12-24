import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { inspectThemeColors } from './theme-contrast.ts';

const root = join(import.meta.dir, '..');
test('text tokens meet WCAG AA in both themes and the logo red stays a visible mark', async () => {
  const text: [string, string][] = [
    ['foreground', 'background'],
    ['card-foreground', 'card'],
    ['popover-foreground', 'popover'],
    ['secondary-foreground', 'secondary'],
    ['muted-foreground', 'background'],
    ['muted-foreground', 'card'],
    ['muted-foreground', 'muted'],
    ['destination', 'background'],
    ['destination', 'muted'],
    ['primary', 'background'],
    ['primary', 'card'],
    ['primary-foreground', 'primary'],
    ['accent-foreground', 'accent'],
    ['sidebar-foreground', 'sidebar'],
    ['sidebar-primary-foreground', 'sidebar-primary'],
    ['sidebar-accent-foreground', 'sidebar-accent'],
    ['destructive', 'background'],
    ['info-foreground', 'background'],
    ['success-foreground', 'success'],
    ['warning-foreground', 'warning'],
  ];
  const samples = [...text, ['brand', 'background'] as const, ['brand', 'card'] as const].map(([ink, surface]) => ({
    label: `${ink} on ${surface}`,
    ink,
    surface,
  }));
  for (const { theme, contrast } of await inspectThemeColors(samples)) {
    for (const [index, { ratio, foreground, background }] of contrast.entries()) {
      const sample = samples[index]!;
      expect(ratio, `${theme} ${sample.label} (${foreground} on ${background})`).toBeGreaterThanOrEqual(
        sample.ink === 'brand' ? 3 : 4.5,
      );
    }
  }
}, 30_000);

test('the logo retains its identity colors and custom status aliases resolve to Neutral tokens', async () => {
  const aliases = {
    'destructive-solid': 'destructive',
    'info-foreground': 'foreground',
    success: 'foreground',
    'success-foreground': 'background',
    warning: 'foreground',
    'warning-foreground': 'background',
  };
  for (const { theme, tokens } of await inspectThemeColors(
    [],
    ['brand', ...Object.keys(aliases), ...Object.values(aliases)],
  )) {
    expect(tokens.brand, `${theme} logo red`).toBe(theme === 'light' ? '#df3d35' : '#f0524c');
    for (const [name, target] of Object.entries(aliases)) {
      expect(tokens[name], `${theme} --${name}`).toBe(tokens[target]);
    }
  }
}, 30_000);

test('the logo red never colors text', async () => {
  const offending = [
    /(?<![\w-])text-brand\b/,
    /text-\[(?:color:)?var\(--(?:color-)?brand\)\]/,
    /text-\(--(?:color-)?brand\)/,
    /(?<![\w-])color:\s*var\(--(?:color-)?brand\)/,
  ];
  const found: string[] = [];
  for (const file of new Bun.Glob('src/**/*.{ts,tsx,css}').scanSync({ cwd: root })) {
    const source = await Bun.file(join(root, file)).text();
    for (const pattern of offending) if (pattern.test(source)) found.push(`${file}: ${pattern}`);
  }
  expect(found).toEqual([]);
});
