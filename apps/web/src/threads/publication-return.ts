import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { isPublicationScopeId } from './publication-scope';

const origin = 'https://rezics.invalid';
const supportedLocale = /^[a-z]{2}(?:-[A-Za-z]{4})?$/u;

export function admittedPublicationReturn(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 8192 || !value.startsWith('/') || value.startsWith('//'))
    return undefined;
  let url: URL;
  try {
    url = new URL(value, origin);
  } catch {
    return undefined;
  }
  if (url.origin !== origin) return undefined;
  const [, locale = '', section, id, extra] = url.pathname.split('/');
  if (!supportedLocale.test(locale) || extra !== undefined) return undefined;
  if (section === 'realms' && isPublicationScopeId(id)) {
    if (url.search || url.hash) return undefined;
  } else if (section === 'discussions' && id === undefined) {
    for (const [key, value] of url.searchParams) {
      if (url.searchParams.getAll(key).length !== 1) return undefined;
      if (key === 'sort' && (value === 'new' || value === 'hot')) continue;
      if (key === 'cursor' && value.length > 0 && value.length <= 4096) continue;
      return undefined;
    }
    if (url.hash) return undefined;
  } else return undefined;
  return `${url.pathname}${url.search}`;
}

export function publicationReturnForPlace(value: unknown, placeId: string, locale: string): string | undefined {
  const href = admittedPublicationReturn(value);
  if (!href) return undefined;
  const pathname = new URL(href, origin).pathname;
  const expected = placeId === PAGE_GLOBAL_CONTEXT ? `/${locale}/discussions` : `/${locale}/realms/${placeId}`;
  return pathname === expected ? href : undefined;
}
