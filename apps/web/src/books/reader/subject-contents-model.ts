import type { KernelClient } from '@rezics/client';
import { bodySearch, hostedBookHref } from './address';
import { readHostedDiscovery, type HostedDiscoveryPage } from './discovery';
import { solePublication } from './catalogue-navigation';
import { readHostedCheckpoint } from './checkpoint-api';
import { hostedCheckpointHref } from '../../library/continue/hosted-checkpoint-source';
import {
  createHostedCatalogueApi,
  type HostedEstimates,
  type HostedOccurrence,
  type HostedPage,
  type HostedRead,
} from './native-api';
import type { Locale } from '../../paraglide/runtime.js';

export type HostedSubjectCatalogue = HostedDiscoveryPage['items'][number];

export type SubjectContentsItem = HostedSubjectCatalogue | HostedOccurrence;
type StoryRouteOffer = { hasStoryRoute?: true };
type PublicationOffer = StoryRouteOffer & { estimates?: HostedEstimates };
export type SubjectContentsRows<T extends SubjectContentsItem> = StoryRouteOffer & {
  rows: { item: T; cursor: string | null }[];
  nextCursor: string | null;
  cursors: string[];
};

/** Continuations are bound to the native page size. Keep every row's own origin when revealing smaller batches. */
export function appendSubjectContents<T extends SubjectContentsItem>(
  previous: SubjectContentsRows<T> | null,
  page: StoryRouteOffer & { items: readonly T[]; nextCursor: string | null },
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
    ...((previous ?? page).hasStoryRoute && { hasStoryRoute: true as const }),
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
  ): Promise<HostedRead<HostedPage & StoryRouteOffer>>;
};

/** One native branch window for the exact discovered publication. No body or descendant reads. */
export async function readHostedSubjectBranch(
  client: KernelClient,
  authorization: string | null,
  catalogue: Pick<HostedSubjectCatalogue, 'catalogueId' | 'revisionId' | 'sourceRevisionId'>,
  parentId: string | null,
  cursor: string | null,
  signal: AbortSignal,
  currentOriginal = false,
): Promise<HostedRead<HostedPage & PublicationOffer>> {
  const api = createHostedCatalogueApi(client, authorization, signal);
  const query = { kind: 'publication' as const, revisionId: catalogue.revisionId };
  const [result, publication] = await Promise.all([
    api.children(catalogue.catalogueId, {
      ...query,
      ...(parentId === null ? {} : { parentId }),
      ...(cursor === null ? {} : { cursor }),
      limit: '20',
    }),
    // The chooser can request estimates on the existing story lookup. Children stay pinned to discovery.
    parentId === null && cursor === null
      ? api.catalogue(catalogue.catalogueId, currentOriginal ? { kind: 'publication', includeEstimates: '1' } : query)
      : null,
  ]);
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
  if (
    publication?.state === 'ready' &&
    publication.value.kind === value.kind &&
    publication.value.catalogueId === value.catalogueId &&
    publication.value.revisionId === value.revisionId &&
    publication.value.sourceRevisionId === value.sourceRevisionId
  )
    return {
      state: 'ready',
      value: {
        ...value,
        ...(publication.value.gamebookEntryId && { hasStoryRoute: true as const }),
        ...(currentOriginal && publication.value.estimates && { estimates: publication.value.estimates }),
      },
    };
  // A new release may have changed the starting route, even if the old chapter is still readable.
  if (currentOriginal) return { state: 'changed' };
  return result;
}

export function hostedSubjectRouteHref(
  subject: string,
  catalogue: HostedSubjectCatalogue,
  locale: Locale,
  workReturn?: string,
) {
  return hostedBookHref(catalogue.catalogueId, locale, {
    view: 'contents',
    release: catalogue.revisionId,
    subject,
    ...(workReturn ? { workReturn } : {}),
  });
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

export type SavedChapterLabel = { title: string; language?: string };
export type SubjectBookAction =
  | { chapter: string; resume: true; saved: SavedChapterLabel; estimates?: never }
  | { chapter: string | null; resume: false; estimates?: HostedEstimates };

/** A readable saved release can outlive its outline or belong to a later discovery page. */
export async function resolveSubjectBookAction(
  client: KernelClient,
  authorization: string | null,
  subjectId: string,
  locale: Locale,
  signal: AbortSignal,
  includeEstimates = false,
): Promise<SubjectBookAction | null> {
  const checkpoint = authorization
    ? await readHostedCheckpoint(client, authorization, subjectId, signal).catch(() => null)
    : null;
  signal.throwIfAborted();
  const saved = checkpoint?.state === 'ready' && checkpoint.value.state === 'saved' ? checkpoint.value : null;
  if (saved?.resume.availability === 'available') {
    const language = saved.address.bodyLanguage ?? saved.resume.canonicalLanguage;
    return {
      chapter: hostedCheckpointHref({ ...saved.address, subjectId }, locale, hostedBookHref),
      resume: true,
      saved: { title: saved.resume.title, ...(language && { language }) },
    };
  }
  const found = await readHostedDiscovery(client, authorization, subjectId, undefined, signal);
  if (found.state !== 'ready') return null;
  const { items, nextCursor } = found.value;
  const choose = { chapter: null, resume: false } as const;
  if (!items.some((item) => item.sourceRevisionId)) return nextCursor ? choose : null;
  // Only a confirmed empty checkpoint permits starting a different chapter automatically.
  if (saved || (authorization && checkpoint?.state !== 'ready')) return choose;
  const catalogue = solePublication(found.value);
  if (!catalogue) return choose;
  const currentOriginal = includeEstimates && catalogue.threadId === null;
  const root = await readHostedSubjectBranch(client, authorization, catalogue, null, null, signal, currentOriginal);
  if (root.state !== 'ready') return choose;
  const offer = root.value.estimates ? { ...choose, estimates: root.value.estimates } : choose;
  if (root.value.hasStoryRoute) return { ...offer, chapter: hostedSubjectRouteHref(subjectId, catalogue, locale) };
  const first = root.value.items.find((row) => row.availability === 'available');
  if (!first) return root.value.nextCursor ? offer : null;
  if (first.kind !== 'chapter') return offer;
  return { ...offer, chapter: hostedSubjectChapterHref(subjectId, catalogue, first, null, locale) };
}
