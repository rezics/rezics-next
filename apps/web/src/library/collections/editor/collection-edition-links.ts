import { baseLocale, locales, type Locale } from '../../../paraglide/runtime.js';

export const editionLinkLimit = 10;
export const editionLinkTextLimit = 8_192;
const editionLinkOrigin = 'https://rezics.com';

type EditionLinkAddress = { id: string; locale: Locale; path: string };

export function editionLinkLines(value: string): string[] | null {
  if (value.length > editionLinkTextLimit) return null;
  const lines = value
    .split(/\r\n?|\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length > 0 && lines.length <= editionLinkLimit ? lines : null;
}

export function editionLinkAddress(value: string): EditionLinkAddress | null {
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

type EditionSubject = { id: string; title: string; href: string };

export async function previewEditionLinkRows(
  lines: readonly string[],
  readEdition: (address: EditionLinkAddress) => Promise<EditionSubject | null>,
  signal?: AbortSignal,
): Promise<EditionLinkRow[]> {
  const rows: EditionLinkRow[] = [];
  const reads = new Map<string, EditionSubject | null>();
  for (const input of lines) {
    signal?.throwIfAborted();
    const address = editionLinkAddress(input);
    if (!address) {
      rows.push({ input, status: 'invalid' });
      continue;
    }

    try {
      const key = `${address.locale}:${address.id}`;
      let edition = reads.get(key);
      if (edition === undefined) {
        edition = await readEdition(address);
        reads.set(key, edition);
      }
      signal?.throwIfAborted();
      if (!edition) {
        rows.push({ input, status: 'invalid' });
        continue;
      }
      const href = new URL(edition.href, editionLinkOrigin);
      rows.push({
        input,
        status:
          edition.id === address.id && decodeURIComponent(href.pathname) === address.path ? 'canonical' : 'redirect',
        id: edition.id,
        title: edition.title,
        href: href.href,
      });
    } catch {
      signal?.throwIfAborted();
      rows.push({ input, status: 'unavailable' });
    }
  }
  return rows;
}
