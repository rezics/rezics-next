import type { ReadingPageResponse } from '@rezics/client';
import { checkDocument, documentTextOutsideSpoilers } from '@rezics/document';
import { isPublicationScopeId } from './publication-scope';

type ReplyMatch = { postId: string; revisionId: string; excerpt: string };
export type ReplySearchResult =
  | { state: 'ready'; matches: ReplyMatch[]; next: string | null }
  | { state: 'unavailable' | 'expired' | 'denied' };

export function validReplyCursor(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 4096 && /^[!-~]+$/u.test(value);
}

export function normalizeReplyText(text: string) {
  return text.normalize('NFKC').replace(/\s+/gu, ' ').trim();
}

function excerpt(run: string, query: string) {
  const visible = normalizeReplyText(run);
  const folded = visible.toLowerCase();
  const start = folded.indexOf(query);
  if (start < 0) return;
  // Keep the visible case unless lowercasing expanded a character and moved the match.
  const source = folded.length === visible.length ? visible : folded;
  const left = Math.max(0, start - 28);
  const right = Math.min(source.length, start + query.length + 28);
  const text = source.slice(left, right).replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/gu, '');
  return (left ? '…' : '') + text + (right < source.length ? '…' : '');
}

function readable(visibility: string) {
  return visibility === 'published' || visibility === 'protected';
}

/** Inspect only the reply interval disclosed to this reader. Keep the native order and sparse continuation. */
export function projectReplySearch(
  page: ReadingPageResponse,
  input: { threadId: string; viewerId: string | null; query: string; cursor?: string | undefined },
): ReplySearchResult {
  const { thread, target, viewer, currentness, query, replies } = page;
  if (
    (input.viewerId === null
      ? viewer?.kind !== 'anonymous'
      : viewer?.kind !== 'account' || viewer.id !== input.viewerId) ||
    thread?.id !== input.threadId ||
    target?.threadId !== input.threadId ||
    !isPublicationScopeId(thread.boardId) ||
    target.boardId !== thread.boardId ||
    currentness?.source !== 'current' ||
    currentness.place !== 'current' ||
    thread.availability !== 'available' ||
    !readable(thread.visibility) ||
    thread.firstPost?.availability !== 'available' ||
    thread.firstPost.threadId !== thread.id ||
    thread.firstPost.boardId !== thread.boardId ||
    !isPublicationScopeId(thread.firstPost.id) ||
    !readable(thread.firstPost.visibility)
  )
    return { state: 'denied' };
  if (
    query?.cursor !== (input.cursor ?? null) ||
    query.limit !== 20 ||
    !Array.isArray(replies?.items) ||
    replies.items.length > query.limit ||
    (replies.next !== null && (!validReplyCursor(replies.next) || replies.next === input.cursor))
  )
    return { state: 'unavailable' };

  const seen = new Set<string>([thread.firstPost.id]);
  const matches: ReplyMatch[] = [];
  for (const post of replies.items) {
    if (post?.threadId !== thread.id || !isPublicationScopeId(post.id) || seen.has(post.id))
      return { state: 'unavailable' };
    seen.add(post.id);
    if (post.availability !== 'available' || 'removed' in post || !readable(post.visibility)) continue;
    if (post.boardId !== thread.boardId || !isPublicationScopeId(post.revisionId) || !checkDocument(post.body))
      return { state: 'unavailable' };
    for (const run of documentTextOutsideSpoilers(post.body)) {
      const text = excerpt(run, input.query);
      if (!text) continue;
      matches.push({ postId: post.id, revisionId: post.revisionId, excerpt: text });
      break;
    }
  }
  return { state: 'ready', matches, next: replies.next };
}
