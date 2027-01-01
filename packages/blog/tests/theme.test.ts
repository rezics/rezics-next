import { expect, test } from 'bun:test';
import { blogThemePresets, defaultBlogTheme, parseBlogTheme } from '../src/theme.ts';

test('a homepage can move or omit optional sections, keeping exactly one post list', () => {
  const layout = (home: string[]) => parseBlogTheme({ ...blogThemePresets.folio, home }).home;
  expect(layout(['links', 'posts'])).toEqual(['links', 'posts']);
  expect(layout(['posts'])).toEqual(['posts']);
  expect(() => layout(['intro', 'links'])).toThrow(TypeError);
  expect(() => layout(['posts', 'intro', 'posts'])).toThrow(TypeError);
});

test('theme imports accept only declarative settings with root-relative or HTTPS links', () => {
  const link = (href: string) => parseBlogTheme({ ...defaultBlogTheme, links: [{ label: 'Walks', href }] });
  for (const href of ['/archive/?year=2026', 'https://maps.example.org/forest#trail']) {
    expect(link(href).links[0]?.href).toBe(href);
  }
  for (const href of ['//other.example', '/\\other.example', 'http://other.example', 'https://maps.example:bad']) {
    expect(() => link(href)).toThrow(TypeError);
  }
  expect(() => parseBlogTheme({ ...defaultBlogTheme, module: './theme.js' })).toThrow(TypeError);
  expect(() => parseBlogTheme({ ...defaultBlogTheme, accent: 'var(--primary)' })).toThrow(TypeError);
});
