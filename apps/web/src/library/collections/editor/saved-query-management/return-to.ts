import {
  admitMineCollectionsAddress,
  mineCollectionsCursorLimit,
  mineCollectionsTitleLimit,
} from '../../directory/mine-collections-address';

const returnOrigin = 'https://rezics.invalid';

/** Finite encoded envelope for an admitted directory cursor, including non-ASCII text. */
export function savedQueryReturnToLimit(locale: string): number {
  const path = `/${encodeURIComponent(locale)}/library/collections`;
  // Three percent-encoded UTF-8 bytes need at most nine characters per UTF-16 unit.
  return (
    returnOrigin.length +
    path.length +
    '?cursor='.length +
    mineCollectionsCursorLimit * 9 +
    '&title='.length +
    mineCollectionsTitleLimit * 9 +
    '&layout=previews'.length
  );
}

/** Only return to a bounded owner directory in this locale. Lists keeps private title searches in that directory. */
export function savedQueryReturnTo(value: string | undefined, locale: string): string {
  return admittedDirectoryReturn(value, locale) ?? `/${encodeURIComponent(locale)}/library/collections`;
}

/** Classify a same-locale directory before choosing either the Library or Lists navigation. */
export function admittedDirectoryReturn(value: string | undefined, locale: string): string | undefined {
  const path = `/${encodeURIComponent(locale)}/library/collections`;
  if (!value || value.length > savedQueryReturnToLimit(locale)) return undefined;
  const pathname = value.split('?', 1)[0];
  if (pathname !== path && pathname !== `/${encodeURIComponent(locale)}/collections/mine`) return undefined;
  let destination: URL;
  try {
    destination = new URL(value, returnOrigin);
  } catch {
    return undefined;
  }
  if (
    destination.origin !== returnOrigin ||
    destination.pathname !== pathname ||
    (destination.pathname !== path && destination.searchParams.has('title')) ||
    value.includes('#') ||
    [...destination.searchParams.keys()].some((key) => key !== 'title' && key !== 'cursor' && key !== 'layout') ||
    destination.searchParams.getAll('title').length > 1 ||
    destination.searchParams.getAll('cursor').length > 1 ||
    destination.searchParams.getAll('layout').length > 1
  )
    return undefined;
  const address = admitMineCollectionsAddress({
    title: destination.searchParams.get('title') ?? undefined,
    cursor: destination.searchParams.get('cursor') ?? undefined,
    layout: destination.searchParams.get('layout') ?? undefined,
  });
  if (address.addressError) return undefined;
  return `${destination.pathname}${destination.search}`;
}
