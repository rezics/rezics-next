export const importLibraryAnchor = 'vndb-current-library';

/** Public navigation contains only a return landmark; the private native cursor never crosses this boundary. */
export function importLibraryReturnHref(locale: string): string {
  return `/${encodeURIComponent(locale)}/library/import-vndb#${importLibraryAnchor}`;
}
