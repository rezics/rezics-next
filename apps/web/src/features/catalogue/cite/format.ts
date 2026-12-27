import { m } from '../../../paraglide/messages.js';
import { baseLocale, type Locale } from '../../../paraglide/runtime.js';

export const locationLimit = 256;
// HTML counts UTF-16 units. Leave room for one extra full code point so overflow stays visible.
export const inputLimit = 2 * (locationLimit + 1);
export const validLocation = (value: string) => value.isWellFormed() && Array.from(value).length <= locationLimit;
export const line = (text: string) => text.replace(/[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/gu, ' ').trim();
const encoder = new TextEncoder();
export const fits = (text: string, limit = 8192) => text.length <= limit && encoder.encode(text).byteLength <= limit;

/** Edition exports always use the same locale, independent of the reader's interface. */
export function citationPath(id: string, locale: string = baseLocale) {
  return `/${encodeURIComponent(locale)}/subjects/${encodeURIComponent(id)}`;
}

export type CitationIdentity = { id: string; title: string; type: string; revision: number; path: string };
export type CitationText = CitationIdentity & { details: string | null };

export function formatCitation(source: CitationText, location: string, locale: string, origin: string) {
  if (!validLocation(location)) return;
  const o = { locale: locale as Locale };
  const { title, type, revision, details } = source;
  const pinpoint = line(location);
  const url = new URL(source.path, origin).href;
  const compose = (extra: string) =>
    [
      type ? `${title} (${type})` : title,
      extra,
      pinpoint && `${m.subject_citation_reader({}, o)} · ${pinpoint}`,
      `REZICS · ${m.changes_revision({ revision: String(revision) }, o)}`,
      url,
    ]
      .filter(Boolean)
      .join('\n');
  const full = compose(details ?? '');
  if (fits(full)) return { text: full, shortened: details === null };
  const basic = compose('');
  if (details && fits(basic)) return { text: basic, shortened: true };
}
