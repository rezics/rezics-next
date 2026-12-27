import { siteLink } from '../../paths/site-link';
import { collectionSharedMemberAddress } from '../../subject/collection-return';

const uuid = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;

function listLink(input: string, origin: string) {
  const link = siteLink(input, origin);
  if (link && link.parts[0] !== 'collections') return;
  const id = link ? link.parts[1] : input.trim();
  if (id && uuid.test(id)) return { id: id.toLowerCase(), link };
}

export function collectionFromLink(input: string, origin: string) {
  const parsed = listLink(input, origin);
  return parsed && (!parsed.link || parsed.link.parts.length === 2) ? parsed.id : null;
}

/** Resolve locally. Never submit pasted text or carry a private directory, cursor or filter into a new visit. */
export function listReadingDestination(input: string, origin: string, locale: string) {
  const parsed = listLink(input, origin);
  if (!parsed) return;
  const path = '/' + locale + '/collections/' + parsed.id;
  if (!parsed.link) return path;
  const { parts, search, hash } = parsed.link;
  if (search.getAll('layout').length > 1) return;
  const layout = search.get('layout');
  const address = path + (layout === 'grid' || layout === 'list' ? '?layout=' + layout : '');
  if (parts.length === 2 && !hash) return address;
  const anchor = hash.startsWith('#collection-member-') ? hash.slice('#collection-member-'.length) : undefined;
  const entry = parts.length === 2 ? anchor : parts.length === 4 && parts[2] === 'members' ? parts[3] : undefined;
  if (!entry || !uuid.test(entry) || (hash && anchor?.toLowerCase() !== entry.toLowerCase())) return;
  return collectionSharedMemberAddress(address, entry.toLowerCase());
}
