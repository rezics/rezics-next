import type { SearchScope } from './types';

export function isLocalHeaderSearchHref(href?: string): href is string {
  return Boolean(href?.startsWith('/') && !href.startsWith('//') && !/[\\\r\n\t]/.test(href));
}

/** A label is not search authority. Only a caller's existing local scoped route can submit a scoped query. */
export function headerSearchAction(locale: string, scope?: SearchScope): string | undefined {
  if (!scope) return `/${locale}/search`;
  const action = scope.searchAction;
  return isLocalHeaderSearchHref(action) ? action : undefined;
}

/** Empty-input deletion is the same explicit scope removal as the chip's remove button. */
export function removesSearchChip(key: string, query: string, hasChip: boolean): boolean {
  return (key === 'Backspace' || key === 'Delete') && query.length === 0 && hasChip;
}
