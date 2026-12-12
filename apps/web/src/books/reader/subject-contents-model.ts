import type { KernelClient } from '@rezics/client';
import { bodySearch, hostedBookHref } from './address';
import type { HostedDiscoveryPage } from './discovery';
import { createHostedCatalogueApi, type HostedOccurrence, type HostedPage, type HostedRead } from './native-api';
import type { Locale } from '../../paraglide/runtime.js';

export type HostedSubjectCatalogue = HostedDiscoveryPage['items'][number];

export type SubjectContentsItem = HostedSubjectCatalogue | HostedOccurrence;
export type SubjectContentsRows<T extends SubjectContentsItem> = {
  rows: { item: T; cursor: string | null }[];
  nextCursor: string | null;
  cursors: string[];
};

/** Continuations are bound to the native page size. Keep every row's own origin when revealing smaller batches. */
export function appendSubjectContents<T extends SubjectContentsItem>(
  previous: SubjectContentsRows<T> | null,
  page: { items: readonly T[]; nextCursor: string | null },
): SubjectContentsRows<T> | null {
  const cursor = previous?.nextCursor ?? null;
  const cursors = previous?.cursors ?? [];
  if (previous && !cursor) return null;
  if (page.nextCursor !== null && (!page.nextCursor || cursors.includes(page.nextCursor))) return null;

  const id = (item: T) => ('occurrenceId' in item ? item.occurrenceId : item.catalogueId);
  const rows = previous?.rows ?? [];
  const seen = new Set(rows.map(({ item }) => id(item)));
  for (const item of page.items) {
    if (seen.has(id(item))) return null;
    seen.add(id(item));
  }
  return {
    rows: [...rows, ...page.items.map((item) => ({ item, cursor }))],
    nextCursor: page.nextCursor,
    cursors: page.nextCursor ? [...cursors, page.nextCursor] : cursors,
  };
}

export type HostedSubjectContentsSource = {
  discover(subjectId: string, cursor: string | null, signal: AbortSignal): Promise<HostedRead<HostedDiscoveryPage>>;
  children(
    subjectId: string,
    catalogue: HostedSubjectCatalogue,
    parentId: string | null,
    cursor: string | null,
    signal: AbortSignal,
  ): Promise<HostedRead<HostedPage>>;
};

/** One native branch window for the exact discovered publication. No body or descendant reads. */
export async function readHostedSubjectBranch(
  client: KernelClient,
  authorization: string | null,
  catalogue: Pick<HostedSubjectCatalogue, 'catalogueId' | 'revisionId' | 'sourceRevisionId'>,
  parentId: string | null,
  cursor: string | null,
  signal: AbortSignal,
): Promise<HostedRead<HostedPage>> {
  const api = createHostedCatalogueApi(client, authorization, signal);
  const result = await api.children(catalogue.catalogueId, {
    kind: 'publication',
    revisionId: catalogue.revisionId,
    ...(parentId === null ? {} : { parentId }),
    ...(cursor === null ? {} : { cursor }),
    limit: '20',
  });
  if (result.state !== 'ready') return result;
  const { value } = result;
  if (
    value.kind !== 'publication' ||
    value.catalogueId !== catalogue.catalogueId ||
    value.revisionId !== catalogue.revisionId ||
    value.sourceRevisionId !== catalogue.sourceRevisionId
  )
    return { state: 'changed' };
  if (
    value.items.some((row) => row.parentId !== parentId || row.occurrenceId === parentId) ||
    new Set(value.items.map((row) => row.occurrenceId)).size !== value.items.length ||
    (value.nextCursor !== null && (!value.nextCursor || value.nextCursor === cursor))
  )
    return { state: 'unavailable' };
  return result;
}

/** Each link preserves its placement and its exact published source. */
export function hostedSubjectChapterHref(
  subjectId: string,
  catalogue: HostedSubjectCatalogue,
  row: Extract<HostedOccurrence, { kind: 'chapter'; availability: 'available' }>,
  cursor: string | null,
  locale: Locale,
  workReturn?: string,
): string {
  return hostedBookHref(catalogue.catalogueId, locale, {
    view: 'chapter',
    release: catalogue.revisionId,
    occurrence: row.occurrenceId,
    ...bodySearch(row.target),
    ...(row.selectedLanguage ? { bodyLanguage: row.selectedLanguage } : {}),
    ...(row.parentId ? { returnParent: row.parentId } : {}),
    ...(cursor ? { returnCursor: cursor } : {}),
    subject: subjectId,
    ...(workReturn ? { workReturn } : {}),
  });
}
