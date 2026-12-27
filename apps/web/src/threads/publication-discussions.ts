import type { KernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { checkDocument } from '@rezics/document';
import {
  matchesBoardReplyStatus,
  receiveBoardActivity,
  receiveBoardQuestions,
  type BoardQuestion,
} from './board-question-status';
import {
  discussionFilters,
  discussionSort,
  boardRequestSort,
  type DiscussionFiltersValue,
} from './discussion-filter-values';
import { documentExcerpt } from '../features/pages/document-excerpt';
import { isRecord } from '../features/pages/shared';
import { readPageAuthors, type PageAuthors } from '../identity/read';
import { isPlatformClosedError, isPlatformClosedProblem } from '../kernel/platform-closed';

const limit = 20;
const id = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;

export type DiscussionSearch = DiscussionFiltersValue & {
  sort?: ReturnType<typeof discussionSort>;
  cursor?: string;
  expired?: true;
};
type DiscussionRow = {
  id: string;
  title: string | null;
  question?: true;
  authorId: string;
  publishedByDelegate?: true;
  createdAt: string;
  publishedAt?: string;
  excerpt: string;
  revisionId?: string;
  activity?: ReturnType<typeof receiveBoardActivity>;
};
export type DiscussionPage =
  | {
      state: 'ready';
      pinnedThreads: DiscussionRow[];
      threads: DiscussionRow[];
      next: string | null;
      authors: PageAuthors;
      now: string;
      questions: BoardQuestion[];
      answersEnabled: boolean;
      rankRefreshedAt: string | null;
    }
  | { state: 'closed' | 'expired' | 'unavailable' };

export function discussionWindowHref(locale: string, search: DiscussionSearch): string {
  const params = new URLSearchParams();
  if (search.sort) params.set('sort', search.sort);
  if (search.query) params.set('query', search.query);
  if (search.replyStatus) params.set('replyStatus', search.replyStatus);
  if (search.questionsOnly === 'yes') params.set('questionsOnly', 'yes');
  if (search.cursor) params.set('cursor', search.cursor);
  return `/${locale}/discussions${params.size ? `?${params}` : ''}`;
}

export function discussionSearch(search: Record<string, unknown>): DiscussionSearch {
  const sort = discussionSort(search.sort);
  const selection = {
    ...(sort !== 'new' || search.sort === 'new' ? { sort } : {}),
    ...discussionFilters(search),
  };
  if (search.expired === true) return { ...selection, expired: true };
  if (search.cursor === undefined) return selection;
  return validCursor(search.cursor) ? { ...selection, cursor: search.cursor } : { ...selection, expired: true };
}

function validCursor(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 4096 && !/[\u0000-\u001f\u007f]/u.test(value);
}

function projectDiscussion(value: unknown, questionsOnly: boolean): DiscussionRow {
  if (
    !isRecord(value) ||
    value.placeId !== PAGE_GLOBAL_CONTEXT ||
    value.kind !== 'discussion' ||
    typeof value.id !== 'string' ||
    !id.test(value.id) ||
    typeof value.authorId !== 'string' ||
    !id.test(value.authorId) ||
    typeof value.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(value.createdAt)) ||
    (value.publishedAt !== undefined &&
      (typeof value.publishedAt !== 'string' || !Number.isFinite(Date.parse(value.publishedAt)))) ||
    (value.title !== null && (typeof value.title !== 'string' || value.title.length > 1024)) ||
    !isRecord(value.firstPost) ||
    value.firstPost.threadId !== value.id ||
    ('boardId' in value.firstPost && value.firstPost.boardId !== value.boardId)
  )
    throw new TypeError('Invalid Global discussion');
  const available = value.firstPost.availability === 'available';
  if (questionsOnly && (!available || value.question !== true)) throw new TypeError('Expected a Global question');
  const body = available ? value.firstPost.body : undefined;
  const revisionId = value.firstPost.revisionId;
  return {
    id: value.id,
    title: value.title,
    ...(available && value.question === true ? { question: true as const } : {}),
    authorId: value.authorId,
    ...(available && value.publishedByDelegate === true ? { publishedByDelegate: true as const } : {}),
    createdAt: value.createdAt,
    ...(value.publishedAt ? { publishedAt: value.publishedAt } : {}),
    ...(available && value.activity !== undefined ? { activity: receiveBoardActivity(value.activity) } : {}),
    ...(available && typeof revisionId === 'string' && id.test(revisionId) ? { revisionId } : {}),
    excerpt: checkDocument(body) ? documentExcerpt(body, 280).text : '',
  };
}

export async function readGlobalDiscussions(
  client: KernelClient,
  search: DiscussionSearch,
  signal?: AbortSignal,
): Promise<DiscussionPage> {
  if (search.expired) return { state: 'expired' };
  const { sort = 'new', cursor } = search;
  const { query, replyStatus, questionsOnly } = discussionFilters(search);
  try {
    const result = await client['publication-places']({ placeId: PAGE_GLOBAL_CONTEXT }).threads.get({
      query: {
        kind: 'discussion',
        sort: boardRequestSort(sort),
        ...(cursor ? { cursor } : {}),
        ...(query ? { query } : {}),
        ...(replyStatus ? { replyStatus } : {}),
        ...(questionsOnly === 'yes' ? { questionsOnly } : {}),
        limit,
      },
      fetch: { cache: 'no-store', redirect: 'manual', ...(signal ? { signal } : {}) },
    });
    signal?.throwIfAborted();
    if (result.error) {
      if (isPlatformClosedProblem(result.status, result.error.value)) return { state: 'closed' };
      if (
        cursor &&
        result.status === 400 &&
        isRecord(result.error.value) &&
        result.error.value.code === 'invalid_cursor'
      )
        return { state: 'expired' };
      return { state: 'unavailable' };
    }
    const data = result.data;
    if (
      result.status !== 200 ||
      !isRecord(data) ||
      data.placeId !== PAGE_GLOBAL_CONTEXT ||
      !Array.isArray(data.pinnedThreads) ||
      data.pinnedThreads.length > (cursor ? 0 : 5) ||
      !Array.isArray(data.threads) ||
      data.threads.length > limit ||
      (data.next !== null && (!validCursor(data.next) || data.next === cursor))
    )
      return { state: 'unavailable' };

    const seen = new Set<string>();
    const unique = (row: DiscussionRow) => {
      if (seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    };
    // Validate each native row before deduplication, including a repeated pin.
    const project = (row: unknown) => projectDiscussion(row, questionsOnly === 'yes');
    const pinnedThreads = data.pinnedThreads.map(project).filter(unique);
    const threads = data.threads.map(project).filter(unique);
    const questions = receiveBoardQuestions(data.questions, seen);
    if (
      (data.questions !== undefined && questions === undefined) ||
      !matchesBoardReplyStatus(questions, replyStatus, [...pinnedThreads, ...threads])
    )
      return { state: 'unavailable' };
    const authors = await readPageAuthors(
      client,
      [...pinnedThreads, ...threads].map((row) => row.authorId),
      signal,
    );
    const rankRefreshedAt =
      sort === 'hot' && typeof data.rankRefreshedAt === 'string' && Number.isFinite(Date.parse(data.rankRefreshedAt))
        ? data.rankRefreshedAt
        : null;
    return {
      state: 'ready',
      pinnedThreads,
      threads,
      questions: questions ?? [],
      answersEnabled: questions !== undefined,
      rankRefreshedAt,
      next: data.next,
      authors,
      now: new Date().toISOString(),
    };
  } catch (error) {
    signal?.throwIfAborted();
    return { state: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
  }
}
