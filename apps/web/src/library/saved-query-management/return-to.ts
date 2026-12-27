import {
  admitMineCollectionsAddress,
  mineCollectionsCursorLimit,
  mineCollectionsTitleLimit,
} from '../mine-collections-address';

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
  const path = `/${encodeURIComponent(locale)}/library/collections`;
  if (!value || value.length > savedQueryReturnToLimit(locale)) return path;
  let destination: URL;
  try {
    destination = new URL(value, returnOrigin);
  } catch {
    return path;
  }
  if (
    destination.origin !== returnOrigin ||
    (destination.pathname !== path && destination.pathname !== `/${encodeURIComponent(locale)}/collections/mine`) ||
    (destination.pathname !== path && destination.searchParams.has('title')) ||
    value.includes('#') ||
    [...destination.searchParams.keys()].some((key) => key !== 'title' && key !== 'cursor' && key !== 'layout') ||
    destination.searchParams.getAll('title').length > 1 ||
    destination.searchParams.getAll('cursor').length > 1 ||
    destination.searchParams.getAll('layout').length > 1
  )
    return path;
  const address = admitMineCollectionsAddress({
    title: destination.searchParams.get('title') ?? undefined,
    cursor: destination.searchParams.get('cursor') ?? undefined,
    layout: destination.searchParams.get('layout') ?? undefined,
  });
  if (address.addressError) return path;
  return `${destination.pathname}${destination.search}`;
}
