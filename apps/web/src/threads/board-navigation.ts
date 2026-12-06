import { subjectCommunityVisitReturn } from '../features/pages/subject-visit-navigation';
import { getLocale, locales } from '../paraglide/runtime.js';
import { returnTarget } from '../reader/lifetime/contract';
import { boardSortFromSearch, type BoardSort } from './board-sort';
import { validBoardPinId } from './board-pins/contract';
import { boardReadingHref, type BoardReadingReturn } from './board-reading';
import { boardQuestionStatus, type BoardQuestionStatus } from './board-question-status';

const navigationOrigin = 'https://rezics.invalid';
const addressLimit = 131_072;
export const BOARD_DISCUSSION_QUERY_LIMIT = 256;

export type BoardSearch = {
  cursor?: string;
  sort?: 'hot' | 'new';
  returnTo?: string;
  query?: string;
  questionStatus?: BoardQuestionStatus;
};
/** Prepared by the existing route, without a reader, credential or command capability. */
export type BoardPreparedNavigation = Readonly<{ href: string }>;
export type BoardRowOccurrence = Readonly<{ section: 'pinned' | 'ordinary'; index: number }>;

export function boardDiscussionQuery(value: unknown): string | undefined {
  const query = typeof value === 'string' ? value.trim() : '';
  return query && query.length <= BOARD_DISCUSSION_QUERY_LIMIT && !/[\u0000-\u001f\u007f]/u.test(query)
    ? query
    : undefined;
}

/** The Board route and return consumer use the same search admission. */
export function boardSearch(search: Record<string, unknown>, locale: string = getLocale()): BoardSearch {
  const cursor = typeof search.cursor === 'string' ? search.cursor : undefined;
  const query = boardDiscussionQuery(search.query);
  const sort = query ? undefined : boardSortFromSearch(search.sort);
  const questionStatus = boardQuestionStatus(search.questionStatus);
  const returnTo = subjectCommunityVisitReturn(search.returnTo, locale);
  return {
    ...(cursor === undefined ? {} : { cursor }),
    ...(query ? { query } : {}),
    ...(sort ? { sort } : {}),
    ...(questionStatus ? { questionStatus } : {}),
    ...(returnTo ? { returnTo } : {}),
  };
}

export function boardRequestHref(locale: string, boardId: string, search: BoardSearch): string {
  const query = new URLSearchParams();
  if (search.query !== undefined) query.set('query', search.query);
  if (search.cursor !== undefined) query.set('cursor', search.cursor);
  if (search.sort !== undefined) query.set('sort', search.sort);
  if (search.questionStatus !== undefined) query.set('questionStatus', search.questionStatus);
  if (search.returnTo !== undefined) query.set('returnTo', search.returnTo);
  return `/${locale}/audiences/${encodeURIComponent(boardId)}${query.size ? `?${query}` : ''}`;
}

export function boardRowAnchor(threadId: string, occurrence: BoardRowOccurrence): string {
  return `board-thread-${threadId}--${occurrence.section}-${occurrence.index}`;
}

/** A focus locator within one bounded page, including repeated identities in that page. */
export function boardReturnAnchor(hash: string): string | undefined {
  const value = hash.startsWith('#') ? hash.slice(1) : hash;
  const match = /^board-thread-([0-9a-f-]+)(?:--(pinned|ordinary)-(\d{1,3}))?$/i.exec(value);
  return match && validBoardPinId(match[1]) ? value : undefined;
}

/**
 * Local URL admission belongs to sign-in. This closed Board address schema only identifies
 * the mounted reader and its operands; it cannot vouch for cursor validity or write permission.
 */
export function admittedBoardReturn(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > addressLimit) return;
  const admitted = returnTarget(value, navigationOrigin);
  const url = new URL(admitted, navigationOrigin);
  const match = /^\/([^/]+)\/audiences\/([^/]+)$/.exec(url.pathname);
  if (!match || !locales.some((locale) => locale === match[1]) || !validBoardPinId(match[2])) return;
  const keys = [...url.searchParams.keys()];
  if (
    new Set(keys).size !== keys.length ||
    keys.some((key) => !['query', 'cursor', 'sort', 'questionStatus', 'returnTo'].includes(key)) ||
    (url.hash && !boardReturnAnchor(url.hash))
  )
    return;
  const search = boardSearch(Object.fromEntries(url.searchParams), match[1]);
  if (url.searchParams.has('query') && (!search.query || url.searchParams.has('sort'))) return;
  if (url.searchParams.has('questionStatus') && !search.questionStatus) return;
  return `${boardRequestHref(match[1]!, match[2]!, search)}${url.hash}`;
}

/** Bind a supplied route address to this exact request before preparing any row link. */
export function boardRowReturn(
  reading: BoardReadingReturn,
  threadId: string,
  occurrence: BoardRowOccurrence,
  navigation?: BoardPreparedNavigation,
): string | undefined {
  const href = admittedBoardReturn(navigation?.href ?? boardReadingHref(reading));
  if (!href || !validBoardPinId(threadId)) return;
  const url = new URL(href, navigationOrigin);
  const search = boardSearch(Object.fromEntries(url.searchParams), reading.locale);
  if (
    url.pathname !== `/${reading.locale}/audiences/${reading.boardId}` ||
    search.query !== undefined ||
    search.questionStatus !== reading.questionStatus ||
    (search.sort ?? 'active') !== reading.sort ||
    search.cursor !== reading.cursor
  )
    return;
  return `${url.pathname}${url.search}#${boardRowAnchor(threadId, occurrence)}`;
}

export function boardReturnMatches(href: string, boardId: string | undefined, locale: string): boolean {
  const admitted = admittedBoardReturn(href);
  return !!admitted && new URL(admitted, navigationOrigin).pathname === `/${locale}/audiences/${boardId}`;
}

export function boardPreparedSearch(navigation: BoardPreparedNavigation | undefined, locale: string): BoardSearch {
  const href = admittedBoardReturn(navigation?.href);
  return href ? boardSearch(Object.fromEntries(new URL(href, navigationOrigin).searchParams), locale) : {};
}

/** Restart preserves the original Subject/place return and sort, and deliberately drops the frontier. */
export function boardReturnRestart(href: string): string | undefined {
  const admitted = admittedBoardReturn(href);
  if (!admitted) return;
  const url = new URL(admitted, navigationOrigin);
  url.searchParams.delete('cursor');
  return `${url.pathname}${url.search}`;
}

/** Next moves only the native frontier. Sort changes and restart deliberately discard it. */
export function boardContinuationSearch(search: BoardSearch, cursor: string): BoardSearch {
  return { ...search, cursor };
}

export function boardOrderSearch(search: BoardSearch, sort: BoardSort): BoardSearch {
  return {
    ...(sort === 'active' ? {} : { sort }),
    ...(search.questionStatus ? { questionStatus: search.questionStatus } : {}),
    ...(search.returnTo ? { returnTo: search.returnTo } : {}),
  };
}
