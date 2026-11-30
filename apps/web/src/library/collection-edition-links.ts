import { baseLocale, locales, type Locale } from '../paraglide/runtime.js';

export const editionLinkLimit = 10;
export const editionLinkTextLimit = 8_192;
export const editionLinkOrigin = 'https://rezics.com';

export function editionLinkLines(value: string): string[] | null {
  if (value.length > editionLinkTextLimit) return null;
  const lines = value
    .split(/\r\n?|\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length > 0 && lines.length <= editionLinkLimit ? lines : null;
}

export function editionLinkAddress(value: string): { id: string; locale: Locale; path: string } | null {
  const match =
    /^https:\/\/rezics\.com\/(?:(?<locale>[\w-]+)\/)?subjects\/(?<id>[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:\/(?<slug>[^/?#\\\s]+))?$/u.exec(
      value,
    );
  if (!match?.groups?.id) return null;
  const language = match.groups.locale;
  const locale = language === undefined ? baseLocale : locales.find((candidate) => candidate === language);
  if (!locale) return null;
  try {
    // Compare decoded paths so links copied from encoded and human-readable sources review identically.
    const slug = match.groups.slug;
    if (slug !== undefined && !/^[\p{L}\p{M}\p{N}-]+$/u.test(decodeURIComponent(slug))) return null;
    return { id: match.groups.id, locale, path: decodeURIComponent(value.slice(editionLinkOrigin.length)) };
  } catch {
    return null;
  }
}

export type EditionLinkRow =
  | { input: string; status: 'invalid' | 'unavailable' }
  | { input: string; status: 'canonical' | 'redirect'; id: string; title: string; href: string };

export type EditionLinkPreview = {
  destination: { id: string; title: string; revision: number };
  rows: EditionLinkRow[];
};
