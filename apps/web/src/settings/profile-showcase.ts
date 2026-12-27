import { routedIdPattern } from '../paths/address';
import { siteLink } from '../paths/site-link';
import type { ProfileLink } from './profile-model';

export type ShowcaseTarget = { kind: 'collections' | 'threads'; id: string };
export type ShowcaseResult = { state: 'public'; title: string } | { state: 'hidden' | 'failed' };
export const showcaseId = new RegExp('^' + routedIdPattern + '$');

/** A reply, a selected list item or an edit address must never turn into its parent. */
export function showcaseTarget(url: string, origin: string): ShowcaseTarget | 'invalid' | undefined {
  if (url.includes('\\')) return 'invalid';
  const path = siteLink(url, origin);
  if (!path) return;
  const [kind, raw] = path.parts;
  // Keep the existing plain website links. A private editor or return address is never a recommendation.
  if (
    path.search.size ||
    path.hash ||
    [
      'my',
      'inbox',
      'messages',
      'settings',
      'library',
      'knowledge',
      'drafts',
      'conversations',
      'studio',
      'accounts',
    ].includes(kind ?? '')
  )
    return 'invalid';
  if (kind !== 'collections' && kind !== 'threads') return;
  const id = raw?.toLowerCase();
  if (!id || !showcaseId.test(id) || path.parts.length > (kind === 'collections' ? 2 : 3)) return 'invalid';
  return { kind, id };
}

export function targetPath({ kind, id }: ShowcaseTarget) {
  return '/' + kind + '/' + id;
}

/** Only a public identifier belongs in the saved URL. Discard cosmetic slugs on paste. */
export function profileLinkInput(url: string, origin: string, locale: string) {
  const target = showcaseTarget(url, origin);
  if (!target || target === 'invalid' || !/^https:\/\//i.test(url)) return url;
  return new URL(url).origin + '/' + locale + targetPath(target);
}

export function newProfileLinks(links: ProfileLink[], current: ProfileLink[]) {
  return links.filter((link) => !current.some((saved) => saved.url === link.url && saved.label === link.label));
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
