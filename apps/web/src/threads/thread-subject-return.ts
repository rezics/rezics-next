import type { KernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { mixedFeedSubjectId, subjectPublicationReturn } from '../features/pages/subject-community-navigation';
import { readWithin } from '../kernel/read-deadline';
import { isPublicationScopeId } from './publication-scope';
import { subjectDiscussionSelectionFromParams } from './subject-discussion-selection';
import type { LoadedThreadPage } from './thread-page';

function eligibleRealmOpening(thread: LoadedThreadPage['thread']) {
  const opening = thread.firstPost;
  return (
    isPublicationScopeId(thread.placeId) &&
    thread.placeId !== PAGE_GLOBAL_CONTEXT &&
    !thread.question &&
    (thread.kind === 'discussion' || thread.kind === 'review') &&
    thread.availability === 'available' &&
    (thread.visibility === 'published' || thread.visibility === 'protected') &&
    opening.availability === 'available' &&
    (opening.visibility === 'published' || opening.visibility === 'protected') &&
    opening.threadId === thread.id &&
    opening.boardId === thread.boardId
  );
}

/** A source Realm can occur beyond any directory window. Resolve just this opening's publication place. */
export async function readDedicatedFeed(
  client: KernelClient,
  thread: LoadedThreadPage['thread'],
  subjectId: string | undefined,
  authorization: string | null,
  signal: AbortSignal,
) {
  if (!subjectId || thread.subjectIds.includes(subjectId) || !eligibleRealmOpening(thread)) return;
  if (!authorization && (thread.visibility === 'protected' || thread.firstPost.visibility === 'protected')) return;
  const realmId = thread.placeId;
  try {
    const result = await readWithin(
      (readSignal) =>
        client.subjects({ id: subjectId })['community-realms'].get({
          query: { realmId, limit: 1 },
          ...(authorization ? { headers: { authorization } } : {}),
          fetch: { cache: 'no-store', signal: readSignal },
        }),
      signal,
      2_000,
    );
    if (result.status !== 200 || result.error || !result.data || result.data.next !== null) return;
    const { realms } = result.data;
    if (realms.length === 1 && realms[0]?.id === realmId && realms[0].includeInFeed === true)
      return { subjectId, realmId };
  } catch {
    signal.throwIfAborted();
  }
}

/** Keep a Realm-based return separate from the author's current opening references. */
export function threadSubjectReturn(
  { thread, publicationPlace, dedicatedFeed }: Pick<LoadedThreadPage, 'thread' | 'publicationPlace' | 'dedicatedFeed'>,
  value: string | undefined,
  locale: string,
) {
  if (!value || thread.availability !== 'available' || thread.firstPost.availability !== 'available') return;
  let origin = subjectPublicationReturn(value, thread.subjectIds, locale, thread.id);
  if (
    !origin &&
    dedicatedFeed &&
    publicationPlace?.kind === 'realm' &&
    publicationPlace.id === thread.placeId &&
    dedicatedFeed.realmId === thread.placeId &&
    eligibleRealmOpening(thread) &&
    dedicatedFeed.subjectId === mixedFeedSubjectId(value, locale, thread.id)
  )
    origin = value;
  if (!origin) return;
  const { pathname, hash, searchParams } = new URL(origin, 'https://rezics.invalid');
  if (!thread.question && (pathname.endsWith('/questions') || hash.startsWith('#subject-question-'))) return;
  if (thread.question && hash.startsWith('#subject-opening-')) return;
  // A reply can change status while the reader is away. The list rechecks status on return.
  if (
    pathname.endsWith('/discussion') &&
    (thread.question || thread.kind !== 'discussion') &&
    subjectDiscussionSelectionFromParams('discussion', searchParams).kind === 'discussion'
  )
    return;
  return origin;
}
