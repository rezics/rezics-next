import { knowledgeIdPattern } from '../knowledge/public-address';
import { sharedPublicationSources } from '../knowledge/public-reference';
import { reviewedSeries } from '../knowledge/series/address';
import { routedIdPattern } from '../paths/address';
import { siteLink } from '../paths/site-link';
import type { ProfileLink } from './profile-model';

export type ShowcaseTarget = { kind: 'collections' | 'threads' | 'series' | 'note'; id: string };
export type PublicationCheck = { state: 'public'; title: string } | { state: 'hidden' | 'failed' };
export type ShowcaseResult = PublicationCheck & { notes?: PublicationCheck[] };
export const showcaseId = new RegExp('^' + routedIdPattern + '$');

// The shared citation parser checks the original path, locale, revision, digest and publication.
export function profileNote(id: string) {
  const locale = id.split('/')[1];
  if (!locale) return;
  const request = sharedPublicationSources('1|' + id, locale)?.[0];
  if (request?.citation?.publicationId && !request.citation.blockId)
    return { request, publicationId: request.citation.publicationId };
}

export function showcaseIdentifier({ kind, id }: ShowcaseTarget) {
  return kind === 'note' ? profileNote(id)!.publicationId : id;
}

/** A reply, a selected list item or an edit address must never turn into its parent. */
export function showcaseTarget(url: string, origin: string): ShowcaseTarget | 'invalid' | undefined {
  if (url.includes('\\')) return 'invalid';
  const path = siteLink(url, origin);
  if (!path) {
    // A dedicated Notes site can also have private editor URLs. Do not publish those as external websites.
    if (!url.includes('/knowledge/')) return;
    let external: URL;
    try {
      external = new URL(url);
    } catch {
      return;
    }
    const [product, area, id] = siteLink(url, external.origin)?.parts ?? [];
    if (product === 'knowledge' && (area === 'notebooks' || area === 'documents') && id && knowledgeIdPattern.test(id))
      return 'invalid';
    return;
  }
  const [kind, raw] = path.parts;
  if (kind === 'knowledge') {
    const base = new URL(url, origin).origin;
    const id = url.slice(base.length);
    if (url.length > 2048 || !base.startsWith('https://') || !url.startsWith(base + '/')) return 'invalid';
    if (raw === 'documents' && profileNote(id)) return { kind: 'note', id };
    return reviewedSeries(id) ? { kind: 'series', id } : 'invalid';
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
  return kind === 'series' || kind === 'note' ? id : '/' + kind + '/' + id;
}

/** Only a public identifier belongs in the saved URL. Discard cosmetic slugs on paste. */
export function profileLinkInput(url: string, origin: string, locale: string) {
  const target = showcaseTarget(url, origin);
  if (
    !target ||
    target === 'invalid' ||
    target.kind === 'series' ||
    target.kind === 'note' ||
    !/^https:\/\//i.test(url)
  )
    return url;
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
