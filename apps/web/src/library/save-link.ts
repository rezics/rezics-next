import { m } from '../paraglide/messages.js';
import { isLocale, type Locale } from '../paraglide/runtime.js';

const subjectId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validSubjectId(id: string) {
  return subjectId.test(id);
}

export function publicSubjectId(input: string, origin: string): string | undefined {
  const value = input.trim();
  if (subjectId.test(value)) return value.toLowerCase();
  if (value.length > 2048 || /[\\\s]/u.test(value)) return;
  try {
    const url = new URL(value);
    if (url.origin !== origin || url.username || url.password || url.search || url.hash) return;
    const [, language, resource, id, slug, ...rest] = url.pathname.split('/');
    if (!language || !isLocale(language) || resource !== 'subjects' || !id || !subjectId.test(id) || rest.length)
      return;
    if (slug && /%2f|%5c/i.test(slug)) return;
    return id.toLowerCase();
  } catch {
    return;
  }
}

/** Emit only the public ID and the selected language, never a publisher URL, query, title or callback. */
export function saveLink(input: string, origin: string, locale: Locale) {
  const id = publicSubjectId(input, origin);
  if (!id) return;
  const path = `/${locale}/subjects/${id}?slot=save`;
  const href = origin + path;
  const label = m.save_to_rezics_title({}, { locale });
  const text = label.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const html = `<a href="${href}" lang="${locale}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  return { path, href, label, html };
}
