import type { KernelClient } from '@rezics/client';
import { hostedBookHref } from './address';
import type { HostedDiscoveryPage } from './discovery';
import { createHostedCatalogueApi, type HostedOccurrence, type HostedPage, type HostedRead } from './native-api';
import type { Locale } from '../../paraglide/runtime.js';

export type HostedSubjectCatalogue = HostedDiscoveryPage['items'][number];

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

/** Each link preserves its placement and the exact shared native Post opening selected there. */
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
    bodyPost: row.target.postId,
    bodyRevision: row.target.revisionId,
    bodySha256: row.target.sha256,
    ...(row.selectedLanguage ? { bodyLanguage: row.selectedLanguage } : {}),
    ...(row.parentId ? { returnParent: row.parentId } : {}),
    ...(cursor ? { returnCursor: cursor } : {}),
    subject: subjectId,
    ...(workReturn ? { workReturn } : {}),
  });
}
