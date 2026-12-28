import type { KernelClient } from '@rezics/client';
import { requestLocale } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { isPlatformClosedError } from '../../session/reading-policy';
import { readRelease } from '../../subject/definitions';
import { collectionTypeLabel } from '../collections/collection-presentation';
import { readLibraryResult } from '../read-result';
import { readSubjectSlotSession, type SubjectLibraryReadIdentity } from '../subject-slot';
import { collectionCursor } from './cursor';
import {
  collectionReadFailure,
  projectChooserPage,
  subjectCollectionListQuery,
  type ChooserCollectionRow,
} from './model';

export type SubjectSlotCollectionsResult = {
  provenance?: SubjectLibraryReadIdentity;
  state: 'loaded' | 'closed' | 'unavailable' | 'expired';
  collections: ChooserCollectionRow[] | null;
  next?: string | null;
};

type SubjectCollectionSearch = { subjectId?: string; subjectType?: string; title?: string };

export async function readCollections(
  client: KernelClient,
  accountId: string,
  authorization: string,
  cursor?: string,
  search?: SubjectCollectionSearch,
  locale = 'en',
): Promise<{ collections: ChooserCollectionRow[]; next: string | null }> {
  const result = await client.collections.get({
    query: {
      ...subjectCollectionListQuery(cursor),
      curatorAccountId: accountId,
      ...(search ? { ownerManagement: true } : {}),
      ...(search?.subjectId ? { preview: 3 as const } : {}),
      ...(search?.subjectType ? { destinationType: search.subjectType } : {}),
      ...(search?.title ? { title: search.title } : {}),
    },
    headers: { authorization },
    fetch: { cache: 'no-store', redirect: 'manual' },
  });
  const page = projectChooserPage(readLibraryResult<unknown>(result as never), search?.subjectId);
  if (search && page.collections.some((row) => row.presentationKind)) {
    const release = await readRelease().catch(() => null);
    for (const row of page.collections) {
      const name = collectionTypeLabel(release, row.presentationKind, locale);
      if (name) row.presentationLabel = name;
    }
  }
  return page;
}

function collectionsFailure(error: unknown, provenance?: SubjectLibraryReadIdentity): SubjectSlotCollectionsResult {
  const state =
    collectionReadFailure(error) === 'expired' ? 'expired' : isPlatformClosedError(error) ? 'closed' : 'unavailable';
  return { state, collections: null, next: null, ...(provenance ? { provenance } : {}) };
}

/** Reads one owner collections page for the add chooser, including later cursors. */
export async function loadSubjectLibraryCollections(
  client: KernelClient,
  request: Request,
  sessionEnv: Partial<SessionEnv>,
  cursor?: string,
  search?: SubjectCollectionSearch,
): Promise<SubjectSlotCollectionsResult> {
  const identity = await readSubjectSlotSession(request, sessionEnv);
  if (identity.state !== 'signed-in') return { state: 'unavailable', collections: null, next: null };
  const provenance = { viewer: identity.subject, csrfToken: identity.csrfToken };
  try {
    collectionCursor(cursor);
    const page = await readCollections(
      client,
      identity.subject,
      identity.authorization,
      cursor,
      search,
      requestLocale(request),
    );
    return { state: 'loaded', collections: page.collections, next: page.next, provenance };
  } catch (error) {
    return collectionsFailure(error, provenance);
  }
}
