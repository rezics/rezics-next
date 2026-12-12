import type { KernelClient, PublicationThreadsResponse } from '@rezics/client';
import * as v from 'valibot';
import { discussionCursor, realmPlace } from '../../community/realm-community/discussion-address';
import { isPlatformClosedError, isPlatformClosedProblem } from '../../kernel/platform-closed';
import { problemCode } from '../../kernel/problem-code';
import { receiveBoardQuestions } from '../../threads/board-question-status';
import { isPublicationScopeId } from '../../threads/publication-scope';
import { inPeriod, periods } from '../activity';
import type { Discussion, Failure, PublicReply, Result, Selection } from './contract';

const limit = 20;
const denied = { kind: 'denied' } as const;
const unavailable = { kind: 'unavailable' } as const;
const timestamp = v.pipe(
  v.string(),
  v.isoTimestamp(),
  v.check((at) => Number.isFinite(Date.parse(at))),
);

function failure(status: number, problem: unknown, continuing = false): Failure {
  if (isPlatformClosedProblem(status, problem)) return { kind: 'closed' };
  if ([401, 403, 404].includes(status)) return denied;
  if (continuing && status === 400 && problemCode(problem) === 'invalid_cursor') return { kind: 'expired' };
  return unavailable;
}

type Thread = PublicationThreadsResponse['threads'][number];

// Missing, repeated or foreign evidence cannot establish absence. Keep the opening comparison available.
function receivePublicReplies(value: unknown, ids: ReadonlySet<string>) {
  const statuses = new Map<string, PublicReply['status']>();
  if (!Array.isArray(value) || value.length > ids.size) return statuses;
  for (const row of value as unknown[]) {
    if (
      !row ||
      typeof row !== 'object' ||
      !('threadId' in row) ||
      typeof row.threadId !== 'string' ||
      !ids.has(row.threadId) ||
      statuses.has(row.threadId) ||
      !('status' in row) ||
      (row.status !== 'none' && row.status !== 'present' && row.status !== 'unavailable')
    ) {
      statuses.clear();
      break;
    }
    statuses.set(row.threadId, row.status);
  }
  return statuses;
}

// The native reader can return tombstones or an author's draft. Neither is a published discussion.
function opening(row: Thread, realmId: string, pinned: boolean) {
  const post = row.firstPost;
  if (
    row.placeId !== realmId ||
    row.kind !== 'discussion' ||
    !isPublicationScopeId(row.id) ||
    !isPublicationScopeId(row.boardId) ||
    !isPublicationScopeId(row.authorId) ||
    post?.threadId !== row.id ||
    post.parentId !== null ||
    ('boardId' in post && post.boardId !== row.boardId) ||
    !v.is(timestamp, row.createdAt)
  )
    throw new Error('Inconsistent Realm discussion');
  if (row.availability === 'erased' || post.availability === 'erased' || post.availability === 'withheld') return null;
  if (['taken_down', 'draft'].includes(row.visibility) || ['taken_down', 'draft'].includes(post.visibility))
    return null;
  if (
    row.availability !== 'available' ||
    post.availability !== 'available' ||
    !['published', 'protected'].includes(row.visibility) ||
    !['published', 'protected'].includes(post.visibility) ||
    !isPublicationScopeId(post.id) ||
    post.boardId !== row.boardId ||
    (row.title !== null && (typeof row.title !== 'string' || row.title.length > 1024)) ||
    (row.publishedAt !== undefined && !v.is(timestamp, row.publishedAt))
  )
    throw new Error('Invalid Realm opening');
  return { id: row.id, title: row.title, publishedAt: row.publishedAt, pinned };
}

function project(page: PublicationThreadsResponse, selection: Selection, observedAt: string) {
  const { realmId, cursor } = selection;
  if (
    page.placeId !== realmId ||
    !Array.isArray(page.pinnedThreads) ||
    page.pinnedThreads.length > (cursor ? 0 : 5) ||
    !Array.isArray(page.threads) ||
    page.threads.length > limit ||
    (page.next !== null && (!discussionCursor(page.next) || page.next === cursor))
  )
    throw new Error('Invalid Realm window');

  const { current, previous } = periods(observedAt, '28');
  const span = { from: previous.from, until: current.until };
  const discussions: Discussion[] = [];
  const seen = new Map<string, ReturnType<typeof opening>>();
  const restricted = new Set<string>();
  let missingDates = false;
  let board: string | undefined;
  // Keep the native order. Created-key pagination does not establish first-publication order.
  for (const items of [page.pinnedThreads, page.threads]) {
    for (const row of items) {
      const item = opening(row, realmId, items === page.pinnedThreads);
      if (
        !item ||
        row.visibility !== 'published' ||
        row.firstPost.availability !== 'available' ||
        row.firstPost.visibility !== 'published'
      )
        restricted.add(row.id);
      board ??= row.boardId;
      if (row.boardId !== board) throw new Error('Mixed discussion policies');
      if (seen.has(row.id)) {
        const other = seen.get(row.id);
        if (other?.title !== item?.title || other?.publishedAt !== item?.publishedAt)
          throw new Error('Inconsistent duplicate discussion');
        continue;
      }
      seen.set(row.id, item);
      if (!item) continue;
      if (!item.publishedAt) missingDates = true;
      else if (inPeriod(item.publishedAt, span)) discussions.push({ ...item, publishedAt: item.publishedAt });
    }
  }
  // An empty native projection still enables question filters. Keep out-of-period IDs private.
  const ids = new Set(seen.keys());
  const questions = receiveBoardQuestions(page.questions, ids);
  const replies = receivePublicReplies(page.publicReplies, ids);
  const publicReplies = discussions.map(({ id }): PublicReply => {
    const status = replies.get(id);
    const question = questions?.find((item) => item.threadId === id);
    // The question reader can observe a newer public reply than the activity projection.
    const conflict =
      question && status !== 'unavailable' && (question.status === 'no-public-replies') !== (status === 'none');
    return { threadId: id, status: !status || restricted.has(id) || conflict ? 'unavailable' : status };
  });
  const projected = new Set(discussions.map((row) => row.id));
  return {
    discussions,
    publicReplies,
    missingDates,
    next: page.next,
    ...(questions !== undefined ? { questions: questions.filter((row) => projected.has(row.threadId)) } : {}),
  };
}

/** Settings requires current realm:read and realm:manage. Report and roster data never enter this read. */
export async function readParticipation(
  client: KernelClient,
  selection: Selection,
  signal: AbortSignal,
  now = new Date(),
): Promise<Result> {
  const { realmId, cursor } = selection;
  if (!realmPlace(realmId)) return denied;
  if (cursor !== null && !discussionCursor(cursor)) return { kind: 'expired' };
  const fetch = { cache: 'no-store', redirect: 'manual', signal } as const;
  async function manager() {
    const response = await client.realms({ realmId }).settings.get({ fetch });
    signal.throwIfAborted();
    if (response.status !== 200 || response.error) return failure(response.status, response.error?.value);
    const identity = response.data?.snapshot;
    if (
      identity?.realmId !== realmId ||
      !isPublicationScopeId(identity.head) ||
      (identity.address !== null && (typeof identity.address !== 'string' || identity.address.length > 64)) ||
      typeof identity.title !== 'string' ||
      !identity.title.trim() ||
      identity.title.length > 4096
    )
      return unavailable;
    if (
      identity.state !== 'active' ||
      identity.ownershipState !== 'owned' ||
      identity.canManage !== true ||
      identity.governanceReadOnly !== false
    )
      return denied;
    return { kind: 'manager' as const, head: identity.head, title: identity.title, address: identity.address };
  }

  try {
    signal.throwIfAborted();
    const observedAt = now.toISOString();
    const initial = await manager();
    if (initial.kind !== 'manager') return initial;
    const page = await client['publication-places']({ placeId: realmId }).threads.get({
      query: { kind: 'discussion', sort: 'newest', limit, includePublicReplies: '1', ...(cursor ? { cursor } : {}) },
      fetch,
    });
    signal.throwIfAborted();
    if (page.status !== 200 || page.error) return failure(page.status, page.error?.value, cursor !== null);
    if (!page.data) return unavailable;
    const projection = project(page.data, selection, observedAt);
    const final = await manager();
    if (final.kind !== 'manager') return final;
    if (final.head !== initial.head || final.title !== initial.title || final.address !== initial.address)
      return unavailable;
    return { kind: 'ready', selection, title: final.title, address: final.address, observedAt, ...projection };
  } catch (error) {
    signal.throwIfAborted();
    return isPlatformClosedError(error) ? { kind: 'closed' } : unavailable;
  }
}
