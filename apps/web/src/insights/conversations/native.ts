import type { KernelClient } from '@rezics/client';
import { isCalendarDate } from '@rezics/filter';
import * as v from 'valibot';
import { isPlatformClosedError, isPlatformClosedProblem } from '../../kernel/platform-closed';
import { problemCode } from '../../kernel/problem-code';
import { isLocale } from '../../paraglide/runtime.js';
import { isPublicationScopeId } from '../../threads/publication-scope';
import {
  conversationCursor,
  type Activity,
  type Conversation,
  type Failure,
  type Result,
  type Selection,
} from './contract';

const limit = 20;
const unavailable = { kind: 'unavailable' } as const;
const denied = { kind: 'denied' } as const;
const timestamp = v.pipe(
  v.string(),
  v.isoTimestamp(),
  v.check((at) => Number.isFinite(Date.parse(at))),
);
const publicationTime = v.optional(
  v.pipe(
    timestamp,
    // Date.parse can silently roll an impossible day into the following month.
    v.check((at) =>
      isCalendarDate({ year: Number(at.slice(0, 4)), month: Number(at.slice(5, 7)), day: Number(at.slice(8, 10)) }),
    ),
  ),
);

// Only author_threads.list's public observation can supply either field. v.object drops extra fields.
const publicActivity = v.object({
  state: v.literal('current'),
  cohort: v.literal('public'),
  count: v.object({
    kind: v.picklist(['exact', 'lower-bound']),
    value: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(10_000)),
  }),
  lastActivityAt: v.nullable(timestamp),
});

function validCursor(value: unknown): value is string {
  return v.is(conversationCursor, value);
}

function failure(status: number, problem: unknown, continuing: boolean): Failure {
  if (isPlatformClosedProblem(status, problem)) return { kind: 'closed' };
  if (status === 401 || status === 403 || status === 404) return denied;
  if (continuing && status === 400) {
    // Content maps an invalid author cursor to invalid_request.
    const code = problemCode(problem);
    if (code === 'invalid_request' || code === 'invalid_cursor') return { kind: 'expired' };
  }
  return unavailable;
}

/** The prepared reader owns both this client and authorId. Never refill a sparse native window. */
export async function readCreatorConversations(
  client: KernelClient,
  authorId: string,
  selection: Selection,
  signal: AbortSignal,
  now = new Date(),
): Promise<Result> {
  signal.throwIfAborted();
  const { locale, kind, cursor, order } = selection;
  if (!isPublicationScopeId(authorId)) return denied;
  if (!isLocale(locale) || (kind !== 'discussion' && kind !== 'review')) return unavailable;
  if (cursor !== null && !validCursor(cursor)) return { kind: 'expired' };

  try {
    const observedAt = now.toISOString();
    const response = await client.accounts({ accountId: authorId }).threads.get({
      query: { kind, order, limit: String(limit), ...(cursor !== null ? { cursor } : {}) },
      fetch: { cache: 'no-store', redirect: 'manual', signal },
    });
    signal.throwIfAborted();
    if (response.status !== 200 || response.error)
      return failure(
        response.status,
        response.error?.value,
        cursor !== null && !response.response?.headers.has('Retry-After'),
      );
    if (!response.data) return unavailable;
    const { threads, next, actionSelection } = response.data;
    // The native producer issues an action selection only for an anonymous visit.
    if (actionSelection !== undefined) return denied;
    if (!Array.isArray(threads) || threads.length > limit || (next !== null && (!validCursor(next) || next === cursor)))
      return unavailable;

    const items: Conversation[] = [];
    const seenThreads = new Set<string>();
    const seenOpenings = new Set<string>();
    for (const row of threads) {
      const post = row.firstPost;
      if (
        row.kind !== kind ||
        row.authorId !== authorId ||
        !isPublicationScopeId(row.id) ||
        !isPublicationScopeId(row.boardId) ||
        seenThreads.has(row.id) ||
        post?.threadId !== row.id ||
        post.parentId !== null ||
        !isPublicationScopeId(post.id) ||
        seenOpenings.has(post.id)
      )
        return unavailable;
      seenThreads.add(row.id);
      seenOpenings.add(post.id);

      if (row.availability === 'erased' || post.availability === 'erased' || post.availability === 'withheld') continue;
      if (
        row.visibility === 'draft' ||
        row.visibility === 'taken_down' ||
        post.visibility === 'draft' ||
        post.visibility === 'taken_down'
      )
        continue;
      if (
        row.availability !== 'available' ||
        post.availability !== 'available' ||
        (row.visibility !== 'published' && row.visibility !== 'protected') ||
        (post.visibility !== 'published' && post.visibility !== 'protected') ||
        post.authorId !== authorId ||
        post.boardId !== row.boardId ||
        !isPublicationScopeId(post.revisionId) ||
        'removed' in row ||
        'removed' in post ||
        post.body == null ||
        (row.title !== null && (typeof row.title !== 'string' || row.title.length > 1024))
      )
        return unavailable;

      const publishedAt = v.parse(publicationTime, row.publishedAt);
      const observed = row.conversationActivity;
      const activity: Activity =
        observed === undefined || observed.state === 'withheld'
          ? { state: 'withheld' }
          : v.parse(publicActivity, observed);
      items.push({ id: row.id, title: row.title, ...(publishedAt === undefined ? {} : { publishedAt }), activity });
    }
    return { kind: 'ready', selection: { locale, kind, cursor, order }, observedAt, items, next };
  } catch (error) {
    signal.throwIfAborted();
    return isPlatformClosedError(error) ? { kind: 'closed' } : unavailable;
  }
}
