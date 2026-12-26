import * as v from 'valibot';
import { hostedBookHref, parseHostedBookSearch, pinnedBookSelection } from '../books/reader/address';
import { hostedId } from '../books/reader/native-api';
import type { Locale } from '../paraglide/runtime';

/** Playback admits only the release. Public return coordinates are used solely to build fresh reader visits. */
export function parsePlaySearch(search: Record<string, unknown>) {
  const reading = parseHostedBookSearch(search);
  return { ...reading, release: v.parse(hostedId, reading.release) };
}

export function playReadingLinks(catalogueId: string, locale: Locale, search: ReturnType<typeof parsePlaySearch>) {
  const isOpening = search.bodyDocument === catalogueId;
  const chapter = !isOpening && search.view === 'chapter' && pinnedBookSelection(search);
  const contents = chapter
    ? {
        ...search,
        parent: search.returnParent,
        cursor: search.returnCursor,
      }
    : !isOpening && search.view === 'contents'
      ? search
      : { release: search.release, language: search.language, preferred: search.preferred };
  return {
    chapter: chapter ? hostedBookHref(catalogueId, locale, search) : null,
    contents: hostedBookHref(catalogueId, locale, {
      ...contents,
      view: 'contents',
      returnParent: undefined,
      returnCursor: undefined,
    }),
  };
}
