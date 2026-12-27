import type { KernelClient, PublicationThreadsResponse } from '@rezics/client';
import { checkDocument } from '@rezics/document';
import { documentExcerpt } from '../../features/pages/document-excerpt';
import { readPageAuthors, type PageAuthors } from '../../identity/read';
import { isPlatformClosedError, isPlatformClosedProblem } from '../../kernel/platform-closed';
import { problemCode } from '../../kernel/problem-code';
import {
  matchesBoardReplyStatus,
  receiveBoardActivity,
  receiveBoardQuestions,
  type BoardQuestion,
} from '../../threads/board-question-status';
import { boardRequestSort } from '../../threads/discussion-filter-values';
import { isPublicationScopeId } from '../../threads/publication-scope';
import { confirmedRealmAddress } from '../realm-address-read';
import { isRealmContextId } from '../realm-context';
import { discussionCursor, realmPlace, type RealmDiscussionSearch } from './discussion-address';

const limit = 20;
type NativeDiscussion = PublicationThreadsResponse['threads'][number];
export type RealmDiscussionPage =
  | {
      state: 'ready';
      realmId: string;
      realmTitle: string;
      realmAddress?: string;
      hasCatalogue: boolean;
      pinnedThreads: ReturnType<typeof project>[];
      threads: ReturnType<typeof project>[];
      questions?: BoardQuestion[];
      next: PublicationThreadsResponse['next'];
      authors: PageAuthors;
      now: string;
    }
  | { state: 'unavailable' | 'denied' | 'expired' | 'closed' };

function project(realmId: string, row: NativeDiscussion) {
  if (
    row.placeId !== realmId ||
    row.kind !== 'discussion' ||
    !isPublicationScopeId(row.id) ||
    !isPublicationScopeId(row.authorId) ||
    !isPublicationScopeId(row.boardId) ||
    typeof row.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(row.createdAt)) ||
    (row.publishedAt !== undefined &&
      (typeof row.publishedAt !== 'string' || !Number.isFinite(Date.parse(row.publishedAt)))) ||
    (row.title !== null && (typeof row.title !== 'string' || row.title.length > 1024)) ||
    row.firstPost?.threadId !== row.id ||
    ('boardId' in row.firstPost && row.firstPost.boardId !== row.boardId)
  )
    throw new TypeError('Invalid Realm discussion');
  const body = row.firstPost.availability === 'available' ? row.firstPost.body : undefined;
  return {
    id: row.id,
    title: row.title,
    ...(row.firstPost.availability === 'available' && row.question === true ? { question: true as const } : {}),
    authorId: row.authorId,
    ...(row.firstPost.availability === 'available' && row.publishedByDelegate === true
      ? { publishedByDelegate: true as const }
      : {}),
    createdAt: row.createdAt,
    ...(row.publishedAt ? { publishedAt: row.publishedAt } : {}),
    ...(row.firstPost.availability === 'available' && row.activity !== undefined
      ? { activity: receiveBoardActivity(row.activity) }
      : {}),
    excerpt: checkDocument(body) ? documentExcerpt(body, 280).text : '',
  };
}

/** Only an admitted Realm and its exact publication place can supply this page. */
export async function readRealmDiscussions(
  client: KernelClient,
  realmId: string,
  search: RealmDiscussionSearch,
  signal: AbortSignal,
): Promise<RealmDiscussionPage> {
  if (!realmPlace(realmId)) return { state: 'denied' };
  if (search.expired || (search.cursor !== undefined && !discussionCursor(search.cursor))) return { state: 'expired' };
  const fetch = { cache: 'no-store', redirect: 'manual', signal } as const;
  try {
    signal.throwIfAborted();
    const [identity, result] = await Promise.all([
      client.realms({ realmId }).get({ fetch }),
      client['publication-places']({ placeId: realmId }).threads.get({
        query: {
          kind: 'discussion',
          sort: boardRequestSort(search.sort ?? 'new'),
          ...(search.query ? { query: search.query } : {}),
          ...(search.replyStatus ? { replyStatus: search.replyStatus } : {}),
          ...(search.questionsOnly ? { questionsOnly: search.questionsOnly } : {}),
          ...(search.cursor ? { cursor: search.cursor } : {}),
          limit,
        },
        fetch,
      }),
    ]);
    signal.throwIfAborted();
    for (const response of [identity, result]) {
      if (response.error && isPlatformClosedProblem(response.status, response.error.value)) return { state: 'closed' };
      if ([401, 403, 404].includes(response.status)) return { state: 'denied' };
    }
    const realm = identity.data?.realm;
    if (
      identity.error ||
      identity.status !== 200 ||
      realm?.realmId !== realmId ||
      realm.state !== 'active' ||
      typeof realm.title !== 'string' ||
      !realm.title
    )
      return { state: 'unavailable' };
    if (search.cursor && result.status === 400 && problemCode(result.error) === 'invalid_cursor')
      return { state: 'expired' };
    const page = result.data;
    if (
      result.status !== 200 ||
      result.error ||
      page?.placeId !== realmId ||
      !Array.isArray(page.pinnedThreads) ||
      page.pinnedThreads.length > (search.cursor ? 0 : 5) ||
      !Array.isArray(page.threads) ||
      page.threads.length > limit ||
      (page.next !== null && (!discussionCursor(page.next) || page.next === search.cursor))
    )
      return { state: 'unavailable' };

    // Validate even repeated IDs before suppressing a pin also found in the ordinary window.
    const seen = new Set<string>();
    function rows(entries: readonly NativeDiscussion[]) {
      return entries.flatMap((entry) => {
        const row = project(realmId, entry);
        if (search.questionsOnly === 'yes' && row.question !== true)
          throw new TypeError('Expected a disclosed Realm question');
        if (seen.has(row.id)) return [];
        seen.add(row.id);
        return [row];
      });
    }
    const pinnedThreads = rows(page.pinnedThreads);
    const threads = rows(page.threads);
    const questions = receiveBoardQuestions(page.questions, seen);
    if (
      (page.questions !== undefined && questions === undefined) ||
      !matchesBoardReplyStatus(questions, search.replyStatus, [...pinnedThreads, ...threads])
    )
      return { state: 'unavailable' };
    const [authors, realmAddress] = await Promise.all([
      readPageAuthors(
        client,
        [...pinnedThreads, ...threads].map((row) => row.authorId),
        signal,
      ),
      confirmedRealmAddress(client, realm, signal),
    ]);
    signal.throwIfAborted();
    return {
      state: 'ready',
      realmId,
      realmTitle: realm.title,
      ...(realmAddress ? { realmAddress } : {}),
      hasCatalogue: isRealmContextId(realm.contextId),
      pinnedThreads,
      threads,
      ...(questions !== undefined ? { questions } : {}),
      next: page.next,
      authors,
      now: new Date().toISOString(),
    };
  } catch (error) {
    signal.throwIfAborted();
    return { state: isPlatformClosedError(error) ? 'closed' : 'unavailable' };
  }
}
