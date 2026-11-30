import { isWithinGlobalSearchQueryLimit } from '../query-text-limit';

export const searchFiltersFragment = 'search-filters';

/** Open the canonical Search editor when the current page has no editor of its own. */
export function searchFiltersHref(
  locale: string,
  pathname: string | undefined,
  query: string,
  fields: readonly [string, string][],
): string | undefined {
  if (pathname !== `/${locale}/search` || !isWithinGlobalSearchQueryLimit(query)) return undefined;
  const search = new URLSearchParams();
  if (query.trim()) search.set('q', query);
  for (const [name, value] of fields) search.append(name, value);
  const suffix = search.size ? `?${search}` : '';
  return `${pathname}${suffix}#${searchFiltersFragment}`;
}
