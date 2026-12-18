import { locales } from '../paraglide/runtime.js';

/** A Search visit carries only its own parameters. The origin remains a separate history entry. */
export function searchPageHref(locale: string, search?: string | URLSearchParams): string {
  const query = typeof search === 'string' ? search.replace(/^\?/, '') : search?.toString();
  return `/${encodeURIComponent(locale)}/search${query ? `?${query}` : ''}`;
}

export function isGeneralSearchPath(pathname: string): boolean {
  const path = pathname.replace(/\/$/u, '');
  return path === '/search' || locales.some((locale) => path === `/${locale}/search`);
}
