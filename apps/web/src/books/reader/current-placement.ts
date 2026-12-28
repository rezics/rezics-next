import { nativeBookPreference, type BookLanguagePreference } from './languages';
import type { HostedCatalogueApi, HostedFailure } from './native-api';
import { bookPublicationFromNative, bookSelectionFromNative, mapHostedBookNavigation } from './native-mapper';
import { samePublication, type BookChapterAddress } from './source';

export type CurrentPlacement = { address: BookChapterAddress; parentOccurrenceId: string | null };
export type CurrentSuccessor =
  | { state: 'end' | 'unavailable' }
  | (CurrentPlacement & { state: 'available'; title: string });
export type CurrentChapterResult =
  | HostedFailure
  | (CurrentPlacement & { state: 'ready'; title: string; next: CurrentSuccessor | null });

// The reader supplies the head it already saw. A saved chapter discovers it here, under the same disclosure rules.
export async function readCurrentPlacement(
  api: Pick<HostedCatalogueApi, 'metadata' | 'navigate' | 'catalogue'>,
  data: {
    catalogueId: string;
    occurrenceId: string;
    preference?: BookLanguagePreference;
    includeNext: boolean;
    expected?: { release: string; structure: string };
  },
): Promise<CurrentChapterResult> {
  const { catalogueId, occurrenceId, preference } = data;
  const result = await api.metadata(catalogueId, occurrenceId, {
    kind: 'publication',
    ...nativeBookPreference(preference),
  });
  if (result.state !== 'ready') return result;
  const publication = bookPublicationFromNative(result.value);
  const row = result.value.occurrence;
  if (
    publication?.id !== catalogueId ||
    (data.expected &&
      (publication.releaseRevisionId !== data.expected.release ||
        publication.structureRevisionId !== data.expected.structure)) ||
    row.occurrenceId !== occurrenceId ||
    row.parentId === occurrenceId ||
    row.kind !== 'chapter'
  )
    return { state: 'changed' };
  if (row.availability !== 'available') return { state: 'denied' };
  const selection = bookSelectionFromNative(row, catalogueId);
  if (!selection) return { state: 'changed' };

  let next: CurrentSuccessor | null = null;
  if (data.includeNext) {
    const following = await api.navigate(catalogueId, occurrenceId, {
      kind: 'publication',
      revisionId: result.value.revisionId,
      ...nativeBookPreference(preference),
      direction: 'next',
      limit: '1',
    });
    if (following.state !== 'ready') return following;
    const revision = bookPublicationFromNative(following.value);
    if (!revision || !samePublication(revision, publication)) return { state: 'changed' };
    // A concealed first slot stays unavailable. Never skip ahead or infer an end from a sparse page.
    const step = mapHostedBookNavigation(following.value, publication, occurrenceId, preference);
    if (step.state === 'available') {
      const item = following.value.items[0];
      if (
        !item ||
        item.parentId === item.occurrenceId ||
        item.parentId === occurrenceId ||
        item.occurrenceId === row.parentId
      )
        return { state: 'changed' };
      next = { ...step, parentOccurrenceId: item.parentId };
    } else next = step;
  }

  // A previous publication can remain readable after withdrawal. Check the live pointer after resolution.
  const head = await api.catalogue(catalogueId, { kind: 'publication' });
  if (head.state !== 'ready') return head;
  const current = bookPublicationFromNative(head.value);
  if (!current || !samePublication(current, publication)) return { state: 'changed' };
  return {
    state: 'ready',
    title: row.title,
    address: { kind: 'chapter', publication, selection, ...(preference ? { languagePreference: preference } : {}) },
    parentOccurrenceId: row.parentId,
    next,
  };
}
