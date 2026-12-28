import type { KernelClient } from '@rezics/client';
import { isPlatformClosedError } from '../../session/reading-policy';
import { readLibraryResult, StaleCursorError } from '../read-result';
import { collectionCursor } from './cursor';
import {
  collectionReadFailure,
  projectPublicPage,
  publicCountOf,
  subjectCollectionListQuery,
  type ExactPublicCount,
  type PublicCollectionRow,
} from './model';

export type SubjectPublicCollectionsResult = {
  state: 'loaded' | 'closed' | 'unavailable' | 'expired';
  collections: PublicCollectionRow[] | null;
  next: string | null;
  count: ExactPublicCount;
};

export async function readPublicCollections(
  client: KernelClient,
  subjectId: string,
  cursor?: string,
): Promise<{ collections: PublicCollectionRow[]; next: string | null; count: ExactPublicCount }> {
  const result = await client.subjects({ id: subjectId }).collections.get({
    query: subjectCollectionListQuery(cursor),
  });
  return projectPublicPage(readLibraryResult<unknown>(result as never));
}

/** Reads one public Collections page for this Subject, including later cursors. */
export async function loadSubjectPublicCollections(
  client: KernelClient,
  subjectId: string,
  cursor?: string,
): Promise<SubjectPublicCollectionsResult> {
  try {
    collectionCursor(cursor);
    const page = await readPublicCollections(client, subjectId, cursor);
    return { state: 'loaded', collections: page.collections, next: page.next, count: page.count };
  } catch (error) {
    const state =
      error instanceof StaleCursorError || collectionReadFailure(error) === 'expired'
        ? 'expired'
        : isPlatformClosedError(error)
          ? 'closed'
          : 'unavailable';
    return { state, collections: null, next: null, count: publicCountOf(undefined) };
  }
}
