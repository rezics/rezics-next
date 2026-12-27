import * as v from 'valibot';
import {
  hostedBookHref,
  parseHostedBookSearch,
  pinnedBookSelection,
  type HostedBookSearch,
} from '../books/reader/address';
import { bookCatalogueReturn } from '../books/reader/catalogue-navigation';
import { hostedId } from '../books/reader/native-api';
import type { Locale } from '../paraglide/runtime';
import { parseSearch } from '../router-search';
import { narrataPlayHref } from './book';
import type { ReaderScope } from './contract';

type Context = Pick<ReaderScope, 'catalogueId' | 'release' | 'locale' | 'readerOrigin'>;

/** A guest may have entered play from a pinned chapter on a later Contents page.
 * Only carry the native reader's public search fields through the sign-in callback. */
function originOf({ catalogueId, release, readerOrigin }: Context): HostedBookSearch {
  if (
    !readerOrigin ||
    (readerOrigin.release && readerOrigin.release !== release) ||
    readerOrigin.bodyDocument === catalogueId ||
    readerOrigin.view === 'opening' ||
    readerOrigin.view === 'catalogues'
  )
    return {};
  return parseHostedBookSearch(readerOrigin);
}

export function trialReturnHref(scope: Context, language: string | null) {
  const origin = originOf(scope);
  return narrataPlayHref(scope.catalogueId, scope.release, scope.locale, {
    ...origin,
    ...(language && !origin.language && { language }),
  });
}

/** A different edition or placement can still return to the same work or catalogue page. */
export function discoveryReturn(origin: HostedBookSearch = {}): HostedBookSearch {
  const chooser = bookCatalogueReturn(origin);
  return {
    subject: origin.subject,
    workReturn: origin.workReturn,
    ...(chooser && { catalogueReturn: '1', catalogueCursor: chooser.cursor ?? undefined }),
  };
}

/** The admitted destination supplies the exact text. Its local outline window
 * only survives if the reader is returning to the same placement. */
export function freeReadingHref(scope: Context, href: string) {
  const origin = originOf(scope);
  if (!origin.subject && !origin.workReturn && !origin.occurrence) return href;
  const target = parseHostedBookSearch(parseSearch(href.slice(href.indexOf('?'))));
  if (target.release !== scope.release || target.view !== 'chapter') return href;
  const samePlacement = origin.occurrence && origin.occurrence === target.occurrence;
  return hostedBookHref(scope.catalogueId, scope.locale, {
    ...target,
    ...discoveryReturn(origin),
    ...(samePlacement && {
      returnParent: origin.view === 'contents' ? origin.parent : origin.returnParent,
      returnCursor: origin.view === 'contents' ? origin.cursor : origin.returnCursor,
    }),
  });
}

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
      : { ...discoveryReturn(search), release: search.release, language: search.language, preferred: search.preferred };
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
