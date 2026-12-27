import { kernelClient } from '../../kernel/client';
import type { Locale } from '../../paraglide/runtime.js';
import { checkpointBody } from './checkpoint-api';
import { nativeBookSelection } from './languages';
import { createHostedCatalogueApi } from './native-api';
import { bookPublicationFromNative, bookSelectionFromNative } from './native-mapper';
import { sameSelection } from './source';
import { readEditionPassageBookmarks, type PassageBookmarkChapter } from './passage-bookmarks';

type Edition = Pick<PassageBookmarkChapter, 'catalogueId' | 'publicationRevisionId'>;

// Keep the Kernel session returned by a write on the same request's readback and disclosure.
export function passageAccess(authorization: string, locale: Locale, signal: AbortSignal) {
  return {
    client: kernelClient(locale, authorization),
    authorization,
    fetch: { signal, cache: 'no-store', redirect: 'manual' } as const,
  };
}
export type PassageAccess = ReturnType<typeof passageAccess>;

export async function editionBookmarks(chapter: Edition, { client, fetch }: PassageAccess) {
  const { catalogueId, publicationRevisionId } = chapter;
  const result = await client.libraryPassageBookmarks.get({ query: { catalogueId, publicationRevisionId }, fetch });
  if (result.status === 401 || result.status === 403) return { state: 'denied' } as const;
  const rows = result.status === 200 && !result.error && readEditionPassageBookmarks(result.data, chapter);
  return rows ? ({ state: 'ready', rows } as const) : ({ state: 'unavailable' } as const);
}

/** Content receives only the frozen chapter selection. Names and block positions stay private to Library. */
export async function readableChapter(chapter: PassageBookmarkChapter, access: PassageAccess) {
  const api = createHostedCatalogueApi(access.client, access.authorization, access.fetch.signal);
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

export async function resolvePassage(edition: Edition, id: string, access: PassageAccess, current: () => boolean) {
  const bookmarks = await editionBookmarks(edition, access);
  if (!current()) return { state: 'denied' } as const;
  if (bookmarks.state !== 'ready') return bookmarks;
  const selected = bookmarks.rows.find((row) => row.id === id);
  if (!selected) return { state: 'missing' } as const;
  const admitted = await readableChapter(selected.address, access);
  if (!current()) return { state: 'denied' } as const;
  return admitted.state === 'ready' ? { ...admitted, address: selected.address } : admitted;
}
