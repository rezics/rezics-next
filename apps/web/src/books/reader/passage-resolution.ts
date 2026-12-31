import { kernelClient } from '../../kernel/client';
import type { Locale } from '../../paraglide/runtime.js';
import { createHostedCatalogueApi } from './native-api';
import { checkPassageChapter } from './passage-admission';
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
  return checkPassageChapter(chapter, api);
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
