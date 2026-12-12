import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');

test('BottomSheet centralizes the handle, title row, localized Done close and safe-area scrolling body', () => {
  const source = read('src/components/bottom-sheet.tsx');
  expect(source).toContain('showSwipeHandle');
  expect(source).toContain('DrawerTitle');
  expect(source).toContain('DrawerClose');
  expect(source).toContain('size="sm"');
  expect(source).toContain('max-h-[85dvh]');
  expect(source).toContain('overflow-y-auto');
  expect(source).toContain('env(safe-area-inset-bottom)');
  expect(source).toContain('closeLabel');
  for (const locale of ['de', 'en', 'es', 'fr', 'ja', 'ko']) expect(source).toContain(`${locale}:`);
  expect(source).toContain("'zh-Hans':");
  expect(source).toContain("'zh-Hant':");
});

test('short, scrollable and Back sheets follow the preview locale and theme', () => {
  const story = read('src/components/bottom-sheet.stories.tsx');
  for (const kind of ['short', 'tall', 'back']) expect(story).toContain(`= story('${kind}')`);
  expect(story).not.toMatch(/globals:\s*\{[^}]*(?:viewport|locale|theme):/);
  expect(story).toContain("copy[locale === 'ja' ? 'ja' : 'en']");
  expect(story).toContain("globals.theme === 'dark' ? 'dark' : 'light'");
  expect(story).toContain('toHaveAccessibleName(labels.done)');
  expect(story).toContain('name: labels.back');
  expect(story).toContain('body.scrollHeight).toBeGreaterThan(body.clientHeight)');
  const preview = read('.storybook/preview.tsx');
  expect(preview).toMatch(/items: \['en',[^\n]*'ja'/);
  expect(preview).toContain("items: ['light', 'dark']");
  expect(preview).toContain('<LocaleProvider locale={locale}>');
});
