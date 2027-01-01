import type { Static } from 'typebox';
import * as t from 'typebox/type';
import { Value } from 'typebox/value';
import { blogUrlSchema, isBlogUrl } from './url.ts';

export const blogThemeLinkLimit = 12;
const closed = { additionalProperties: false } as const;
const name = t.String({ minLength: 1, maxLength: 64, pattern: /^\S(?:.*\S)?$/.source });
const path = t.String({ maxLength: 2048, pattern: /^\/(?!\/)[^\s\\]*$/.source });
const href = t.Union([blogUrlSchema, path]);

/** A Page stores presentation data. Executable theme modules belong to a separate deployment. */
export const BlogThemeSettingsSchema = t.Object(
  {
    name: t.Optional(name),
    theme: t.Enum(['journal', 'folio']),
    surface: t.Enum(['paper', 'white', 'ink', 'auto']),
    accent: t.String({ pattern: '^#[0-9a-fA-F]{6}$', maxLength: 7 }),
    font: t.Enum(['serif', 'sans', 'mono']),
    measure: t.Enum(['narrow', 'regular', 'wide']),
    listing: t.Enum(['stream', 'grid', 'index']),
    header: t.Enum(['masthead', 'sidebar']),
    cover: t.Enum(['wide', 'inline', 'hidden']),
    home: t.Array(t.Enum(['intro', 'posts', 'links']), {
      minItems: 1,
      maxItems: 3,
      uniqueItems: true,
      contains: t.Literal('posts'),
    }),
    links: t.Array(t.Object({ label: name, href }, closed), { maxItems: blogThemeLinkLimit }),
  },
  closed,
);

export type BlogThemeSettings = Static<typeof BlogThemeSettingsSchema>;

export const blogThemePresets: Record<BlogThemeSettings['theme'], BlogThemeSettings> = {
  journal: {
    theme: 'journal',
    surface: 'paper',
    accent: '#aa4326',
    font: 'serif',
    measure: 'regular',
    listing: 'stream',
    header: 'masthead',
    cover: 'wide',
    home: ['intro', 'posts', 'links'],
    links: [],
  },
  folio: {
    theme: 'folio',
    surface: 'auto',
    accent: '#2457c6',
    font: 'sans',
    measure: 'wide',
    listing: 'grid',
    header: 'sidebar',
    cover: 'inline',
    home: ['intro', 'links', 'posts'],
    links: [],
  },
};

export const defaultBlogTheme = blogThemePresets.journal;

export function isBlogThemeHref(value: unknown): value is string {
  return isBlogUrl(value) || (Value.Check(path, value) && value.isWellFormed() && !/\p{Cc}/u.test(value));
}

export function isBlogThemeLabel(value: unknown): value is string {
  return Value.Check(name, value) && value.isWellFormed() && !/\p{Cc}/u.test(value);
}

export function parseBlogTheme(value: unknown): BlogThemeSettings {
  if (
    !Value.Check(BlogThemeSettingsSchema, value) ||
    (value.name !== undefined && !isBlogThemeLabel(value.name)) ||
    value.links.some((link) => !isBlogThemeLabel(link.label) || !isBlogThemeHref(link.href))
  ) {
    throw new TypeError('Invalid blog theme settings');
  }
  return value;
}
