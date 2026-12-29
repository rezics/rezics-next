import type { VideoPostOccurrence } from '@rezics/definitions/video';
import { blockToken, blockFromToken, isDocumentBlockId, maxFragmentBlock } from './block-address';
import { isPublicationScopeId } from './publication-scope';
import { slug } from '@rezics/definitions/slug';
import { admittedPollDirectoryReturn, pollDirectoryAnchor } from '../community/realm-community/polls-address';
import { subjectCommunityVisitReturn } from '../features/pages/subject-visit-navigation';
import { admittedPublicationReturn } from './publication-return';
import { parseHistoryReturnToken } from './revision-return/history-return';
import { parseBoardIntent } from './subject-boards/board-source';

const memoryKey = '__rezicsThreadSlugs';

export const threadPostsHeadingId = 'thread-posts-heading';

/** Link to the readable conversation without requesting the reply composer. */
export function threadCommentsHref(href: string): string {
  return `${href.split('#', 1)[0]}#${threadPostsHeadingId}`;
}

/** The slug of a thread title. A thread whose title is null is `thread`. */
export function threadSlug(title: string | null | undefined): string {
  return title ? slug(title) : 'thread';
}

/** A title carried on a thread read, or null when the opening post was erased. */
export function threadTitle(thread: { title?: string | null }): string | null {
  return typeof thread.title === 'string' && thread.title ? thread.title : null;
}

/** The canonical path of a thread, without a locale prefix. The id alone decides the page. */
export function threadHref(thread: { id: string; title: string | null }): string {
  return `/threads/${encodeURIComponent(thread.id)}/${encodeURIComponent(threadSlug(thread.title))}`;
}

/** A block ID can contain punctuation or arbitrary Unicode. Keep this local selection bounded through redirects. */
export function videoPostIntent(post: unknown, value: unknown) {
  if (
    !isPublicationScopeId(post) ||
    typeof value !== 'string' ||
    value.length > 37 + maxFragmentBlock ||
    value[36] !== '.'
  )
    return;
  const revisionId = value.slice(0, 36);
  if (!isPublicationScopeId(revisionId)) return;
  const nodeId = blockFromToken(value.slice(37));
  if (nodeId) return { revisionId, nodeId };
}

export function videoPostHref(locale: string, post: VideoPostOccurrence) {
  const { threadId, postId, revisionId, nodeId } = post;
  if (
    !isPublicationScopeId(threadId) ||
    !isPublicationScopeId(postId) ||
    !isPublicationScopeId(revisionId) ||
    !isDocumentBlockId(nodeId)
  )
    return;
  const href = threadLocation(locale, { id: threadId }, undefined, postId);
  return href.replace('#', '&video=' + revisionId + '.' + blockToken(nodeId) + '#');
}

/** The locale path of a thread, keeping an opaque cursor when the reader is past the first page. */
export function threadLocation(
  locale: string,
  thread: { id: string; title?: string | null },
  cursor?: string,
  post?: string,
  historyReturn?: { token?: string; revisionId?: string },
  placeReturn?: string,
  pollReturn?: string,
  subjectReturn?: string,
  sort?: 'new',
  board?: string,
  video?: string,
): string {
  // With no title projection, use the ID route so its normal reader can canonicalize after reading.
  const route =
    thread.title === undefined
      ? `/threads/${encodeURIComponent(thread.id)}`
      : threadHref({ id: thread.id, title: thread.title });
  const path = `/${locale}${route}`;
  const search: string[] = [];
  if (sort) search.push('sort=new');
  if (cursor !== undefined) search.push(`cursor=${encodeURIComponent(cursor)}`);
  if (post !== undefined) search.push(`post=${encodeURIComponent(post)}`);
  if (board && parseBoardIntent(post, board)) search.push(`board=${encodeURIComponent(board)}`);
  else if (video && videoPostIntent(post, video)) search.push(`video=${encodeURIComponent(video)}`);
  const origin = admittedPublicationReturn(placeReturn);
  if (origin) search.push(`placeReturn=${encodeURIComponent(origin)}`);
  const pollOrigin = admittedPollDirectoryReturn(pollReturn);
  if (pollOrigin) search.push(`pollReturn=${encodeURIComponent(pollOrigin)}`);
  const subjectOrigin = subjectCommunityVisitReturn(subjectReturn, locale);
  if (subjectOrigin) search.push(`subjectReturn=${encodeURIComponent(subjectOrigin)}`);
  const token = parseHistoryReturnToken(historyReturn?.token);
  const revisionId = historyReturn?.revisionId;
  if (token && revisionId && revisionId.length <= 128) {
    search.push(`historyReturn=${encodeURIComponent(token)}`);
    search.push(`historyRevision=${encodeURIComponent(revisionId)}`);
  }
  const hash = post !== undefined ? `#post-${encodeURIComponent(post)}` : pollOrigin ? `#${pollDirectoryAnchor}` : '';
  return `${path}${search.length ? `?${search.join('&')}` : ''}${hash}`;
}

export function threadSearch(search: Record<string, unknown>): {
  sort?: 'new';
  cursor?: string;
  post?: string;
  board?: string;
  video?: string;
  historyReturn?: string;
  historyRevision?: string;
  placeReturn?: string;
  pollReturn?: string;
  subjectReturn?: string;
} {
  const placeReturn = admittedPublicationReturn(search.placeReturn);
  const pollReturn = admittedPollDirectoryReturn(search.pollReturn);
  const subjectReturn = subjectCommunityVisitReturn(search.subjectReturn);
  return {
    ...(search.sort === 'new' ? { sort: 'new' } : {}),
    ...(placeReturn ? { placeReturn } : {}),
    ...(pollReturn ? { pollReturn } : {}),
    ...(subjectReturn ? { subjectReturn } : {}),
    ...(typeof search.cursor === 'string' && search.cursor.length <= 4096 ? { cursor: search.cursor } : {}),
    ...(typeof search.post === 'string' && search.post.length <= 128 ? { post: search.post } : {}),
    ...(typeof search.board === 'string' && parseBoardIntent(search.post, search.board)
      ? { board: search.board }
      : typeof search.video === 'string' && videoPostIntent(search.post, search.video)
        ? { video: search.video }
        : {}),
    ...(parseHistoryReturnToken(search.historyReturn)
      ? { historyReturn: parseHistoryReturnToken(search.historyReturn)! }
      : {}),
    ...(typeof search.historyRevision === 'string' && search.historyRevision.length <= 128
      ? { historyRevision: search.historyRevision }
      : {}),
  };
}

/**
 * The latest slug seen in thread or board data. This lets a canonical page start its established
 * thread and post reads together while URLs known to be outdated can redirect after the thread read.
 */
function slugs(): Map<string, string> {
  const host = globalThis as typeof globalThis & { [memoryKey]?: Map<string, string> };
  return (host[memoryKey] ??= new Map());
}

export function rememberedThreadSlug(id: string): string | undefined {
  return slugs().get(id);
}

export function rememberThreadSlug(id: string, title: string | null): void {
  slugs().set(id, threadSlug(title));
}

export function forgetThreadSlug(id: string): void {
  slugs().delete(id);
}

export function slugMatches(requested: string, canonical: string): boolean {
  if (requested === canonical) return true;
  try {
    return decodeURIComponent(requested) === canonical;
  } catch {
    return false;
  }
}

export function sameThreadSlug(requested: string, title: string | null): boolean {
  return slugMatches(requested, threadSlug(title));
}
