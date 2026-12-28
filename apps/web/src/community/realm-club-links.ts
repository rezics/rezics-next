import { siteLink } from '../paths/site-link';
import { isPublicationScopeId } from '../threads/publication-scope';
import type { ReadingScheduleEntry } from './reading-schedule';

type Guide = NonNullable<ReadingScheduleEntry['guide']>;

export function guideAddress({ collectionId, memberId }: Guide) {
  return `/collections/${collectionId}/members/${memberId}`;
}

/** Keep only the two native IDs. A guide's list, its context and its current page cannot replace an occurrence. */
export function guideFromLink(input: string, origin: string): Guide | undefined {
  const link = siteLink(input, origin);
  if (!link || link.parts.length !== 4) return;
  const [family, collectionId, kind, memberId] = link.parts;
  if (
    family === 'collections' &&
    kind === 'members' &&
    isPublicationScopeId(collectionId) &&
    isPublicationScopeId(memberId)
  )
    return { collectionId, memberId };
}

/** The Thread owns its discussion and poll. Never forward a cursor, private return or title slug. */
export function threadFromLink(input: string, origin: string): string | undefined {
  const link = siteLink(input, origin);
  if (!link || link.parts.length > 3 || link.search.has('post') || link.hash.startsWith('#post-')) return;
  const [family, id] = link.parts;
  if (family === 'threads' && isPublicationScopeId(id)) return id;
}
