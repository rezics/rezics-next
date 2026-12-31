import { checkpointBody } from './checkpoint-api';
import { nativeBookSelection } from './languages';
import type { HostedCatalogueApi } from './native-api';
import { bookPublicationFromNative, bookSelectionFromNative } from './native-mapper';
import { sameSelection } from './source';
import type { PassageBookmarkChapter } from './passage-bookmarks';

/** Check the exact publication and placement without passing any private position or fetching prose. */
export async function checkPassageChapter(chapter: PassageBookmarkChapter, api: Pick<HostedCatalogueApi, 'metadata'>) {
  const { catalogueId, publicationRevisionId, occurrenceId, bodyLanguage } = chapter;
  const selection = {
    occurrenceId,
    body: checkpointBody(chapter),
    ...(bodyLanguage === undefined ? {} : { bodyLanguage }),
  };
  const result = await api.metadata(catalogueId, occurrenceId, {
    kind: 'publication',
    revisionId: publicationRevisionId,
    ...nativeBookSelection(selection),
  });
  if (result.state !== 'ready') return { state: result.state === 'unavailable' ? 'unavailable' : 'withheld' } as const;
  const publication = bookPublicationFromNative(result.value);
  const row = result.value.occurrence;
  if (
    publication?.id !== catalogueId ||
    publication.releaseRevisionId !== publicationRevisionId ||
    row.availability !== 'available' ||
    row.kind !== 'chapter' ||
    !sameSelection(selection, bookSelectionFromNative(row, catalogueId))
  )
    return { state: 'withheld' } as const;
  return { state: 'ready', publication, row } as const;
}
