import { createElement } from 'react';
import { blogImageSource } from './media.tsx';
import { BlogContents, BlogFrame, BlogView } from './views.tsx';
import type { BlogTheme } from './types.ts';

export { blogImageRenderer, renderBlogImage, renderBlogMedia } from './media.tsx';
export type { BlogListing, BlogReading, BlogTheme, BlogViewProps } from './types.ts';
export { BlogContents, BlogFrame, BlogView, blogImageSource };

export function defineBlogTheme(theme: BlogTheme): BlogTheme {
  if (
    !theme ||
    typeof theme.name !== 'string' ||
    !theme.name.trim() ||
    typeof theme.View !== 'function' ||
    (theme.css !== undefined && typeof theme.css !== 'string')
  ) {
    throw new TypeError('A blog theme needs a name, a View component and optional CSS text');
  }
  return theme;
}

/** Portable themes receive the host's own React and SDK. They need no installed npm dependencies. */
const kit = { BlogView, BlogFrame, BlogContents, blogImageSource, createElement, defineBlogTheme };
export type BlogThemeFactory = (tools: typeof kit) => BlogTheme;

export function resolveBlogTheme(value: unknown): BlogTheme {
  const theme = typeof value === 'function' ? value(kit) : value;
  return defineBlogTheme(theme as BlogTheme);
}
