import { reviewedSeries } from '../knowledge/series/address';
import { routedIdPattern } from '../paths/address';
import { siteLink } from '../paths/site-link';
import type { ProfileLink } from './profile-model';

export type ShowcaseTarget = { kind: 'collections' | 'threads' | 'series'; id: string };
export type PublicationCheck = { state: 'public'; title: string } | { state: 'hidden' | 'failed' };
export type ShowcaseResult = PublicationCheck & { notes?: PublicationCheck[] };
export const showcaseId = new RegExp('^' + routedIdPattern + '$');

/** A reply, a selected list item or an edit address must never turn into its parent. */
export function showcaseTarget(url: string, origin: string): ShowcaseTarget | 'invalid' | undefined {
  if (url.includes('\\')) return 'invalid';
  const path = siteLink(url, origin);
  if (!path) return;
  const [kind, raw] = path.parts;
  if (kind === 'knowledge') {
    const base = new URL(url, origin).origin;
    const id = url.slice(base.length);
    return url.length <= 2048 && base.startsWith('https://') && url.startsWith(base + '/') && reviewedSeries(id)
      ? { kind: 'series', id }
      : 'invalid';
  }
  // Keep the existing plain website links. A private editor or return address is never a recommendation.
  if (
    path.search.size ||
    path.hash ||
    ['my', 'inbox', 'messages', 'settings', 'library', 'drafts', 'conversations', 'studio', 'accounts'].includes(
      kind ?? '',
    )
  )
    return 'invalid';
  if (kind !== 'collections' && kind !== 'threads') return;
  const id = raw?.toLowerCase();
  if (!id || !showcaseId.test(id) || path.parts.length > (kind === 'collections' ? 2 : 3)) return 'invalid';
  return { kind, id };
}

export function targetPath({ kind, id }: ShowcaseTarget) {
  return kind === 'series' ? id : '/' + kind + '/' + id;
}

/** Only a public identifier belongs in the saved URL. Discard cosmetic slugs on paste. */
export function profileLinkInput(url: string, origin: string, locale: string) {
  const target = showcaseTarget(url, origin);
  if (!target || target === 'invalid' || target.kind === 'series' || !/^https:\/\//i.test(url)) return url;
  return new URL(url).origin + '/' + locale + targetPath(target);
}

export function newProfileLinks(links: ProfileLink[], current: ProfileLink[]) {
  // Consume each saved pair only once. A duplicate is a new listing, even after withdrawal.
  const remaining = [...current];
  return links.filter((link) => {
    const index = remaining.findIndex((saved) => saved.url === link.url && saved.label === link.label);
    if (index < 0) return true;
    remaining.splice(index, 1);
    return false;
  });
}

export function sameLinks(left: ProfileLink[], right: ProfileLink[]) {
  return (
    left.length === right.length &&
    left.every(({ label, url }, i) => {
      const other = right[i]!;
      return label === other.label && url === other.url;
    })
  );
}
