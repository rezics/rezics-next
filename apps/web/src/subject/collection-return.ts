import { savedQueryReturnTo as savedQueryDirectoryReturn } from '../library/collections/editor/saved-query-management/return-to';

const localOrigin = 'https://rezics.invalid';
const locales = '(?:en|zh-Hant|zh-Hans|ja|ko|fr|de|es)';
const collectionPath = new RegExp(`^/${locales}/collections/[0-9a-f-]{36}$`, 'i');
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const sharedMemberPath = new RegExp(`^/(${locales})/collections/(${uuid})/members/(${uuid})$`);
const placementFragment = new RegExp(`^#find-(member|subject)-(${uuid})$`, 'i');

/** A local find request, never a read authority or a claim about another window. */
export function collectionFindTarget(hash: string) {
  const match = placementFragment.exec(hash);
  return match ? { kind: match[1] as 'member' | 'subject', id: match[2]!.toLowerCase(), hash } : undefined;
}

export function collectionFindHref(locale: string, id: string, subjectId: string, memberId?: string) {
  const hash = memberId ? `#find-member-${memberId}` : `#find-subject-${subjectId}`;
  return `/${encodeURIComponent(locale)}/collections/${encodeURIComponent(id)}${collectionFindTarget(hash)?.hash ?? ''}`;
}

/** The durable public address admits only the exact occurrence and the display layout. */
export function sharedCollectionMemberReturn(url: URL, locale?: string): string | undefined {
  const match = sharedMemberPath.exec(url.pathname);
  if (!match || (locale !== undefined && match[1] !== locale)) return undefined;
  const layouts = url.searchParams.getAll('layout');
  if (layouts.length > 1) return undefined;
  const layout = layouts[0];
  const search = layout === 'grid' || layout === 'list' ? `?layout=${layout}` : '';
  return `${url.pathname}${search}#collection-member-${match[3]}`;
}

export function collectionSharedMemberAddress(collectionHref: string, memberId: string): string | undefined {
  if (!collectionHref.startsWith('/') || collectionHref.startsWith('//')) return undefined;
  try {
    const url = new URL(collectionHref, localOrigin);
    if (url.origin !== localOrigin || !collectionPath.test(url.pathname)) return undefined;
    url.pathname += `/members/${encodeURIComponent(memberId)}`;
    return sharedCollectionMemberReturn(url);
  } catch {
    return undefined;
  }
}

/** Build the safe Collection visit return with the source address and exact occurrence fragment intact. */
export function collectionMemberReturnAddress(currentHref: string, memberId?: string): string | undefined {
  if (
    !currentHref.startsWith('/') ||
    currentHref.startsWith('//') ||
    (memberId !== undefined && !/^[0-9a-f-]{36}$/i.test(memberId)) ||
    currentHref.length > 16_384
  )
    return undefined;
  try {
    const current = new URL(currentHref, localOrigin);
    if (current.origin !== localOrigin) return undefined;
    const shared = sharedCollectionMemberReturn(current);
    if (shared) return memberId === undefined || shared.endsWith(`#collection-member-${memberId}`) ? shared : undefined;
    if (!collectionPath.test(current.pathname)) return undefined;
    const locale = current.pathname.split('/')[1]!;
    const params = new URLSearchParams();
    const seen = new Set<string>();
    let filters = 0;
    for (const [key, value] of current.searchParams) {
      if (key === 'returnTo') {
        if (seen.has(key)) return undefined;
        seen.add(key);
        params.append(key, savedQueryDirectoryReturn(value, locale));
      } else if (key === 'cursor' || key === 'layout' || key === 'type') {
        if (seen.has(key)) return undefined;
        seen.add(key);
        if (key === 'cursor' && value.length > 4096) return undefined;
        if (key === 'layout' && value !== 'list' && value !== 'grid') return undefined;
        if (key === 'type' && value.length > 128) return undefined;
        params.append(key, value);
      } else if (/^[frl]\.[a-zA-Z0-9:_.-]{1,128}$/.test(key) && value.length <= 256 && filters < 100) {
        params.append(key, value);
        filters += 1;
      }
    }
    current.search = params.toString();
    current.hash = memberId ? `collection-member-${memberId}` : '';
    return `${current.pathname}${current.search}${current.hash}`;
  } catch {
    return undefined;
  }
}

export function collectionViewerActionHref(subjectHref: string, returnTo: string | undefined): string | undefined {
  if (!returnTo) return undefined;
  try {
    const target = new URL(subjectHref, localOrigin);
    if (target.origin !== localOrigin || !target.pathname.startsWith('/')) return undefined;
    target.searchParams.set('via', returnTo);
    return `${target.pathname}${target.search}${target.hash}`;
  } catch {
    return undefined;
  }
}
