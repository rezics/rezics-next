import { canReadInteractivePilot } from './interactive-audience.ts';
import { createHash } from 'node:crypto';
import { limit as pageLimit, orderBy, sql, where } from 'reylo';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { BOARD_RECENT_THREAD_LIMIT } from './contract/index.ts';
import { discussionCursorReader } from './discussion-cursor.ts';
import { discussionActivity, visibleReplies, type ReplyEvidence, type ReplyResume } from './discussion-activity.ts';
import type { DiscussionActivity, ReplyStatus } from './discussion-activity-schema.ts';
import { orderedDiscussions } from './discussion-order.ts';
import { accessCheck } from './access-port.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessCheck, Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { allowRealmRead, realmReadEligibility } from '../community/realm-read.ts';
import { readBoardPins, readBoardPinRevision } from './board-projection.ts';
import {
  decodeBoardCursor,
  decodeBoardRankCursor,
  encodeBoardCursor,
  encodeBoardRankCursor,
  normalizeBoardQuery,
  type BoardCursorBinding,
  type BoardCursorSort,
  type BoardCursorKey,
  type BoardRankCursorKey,
} from './board-cursor.ts';
import boardRankPage from './board-rank-page.sql';
import pageBoardThreadKeys from './page-board-thread-keys.sql';
import type { Anchored, AnchoredPosition, BoardView, Page, ReadContext } from './model.ts';
import {
  ContentNotFoundError,
  prepareBoardPageDecisions,
  readBoardPageCandidateSnapshot,
  selectBoardThreadCandidates,
  discloseBoardPageThreads,
  contentSourceWitness,
  discloseThreads,
  withBoardDisclosure,
  readBoard,
  type ContentReadDependencies,
  type ThreadView,
} from './reads.ts';
import { withBoardReadSnapshot } from './board-read-connection.ts';
import { readBoardAnswer, type BoardAnswer } from './board-question-status.ts';
import { selectBoardPublicReplies, type PublicReplyObservation } from './board-public-replies.ts';
import { searchSourceInput, type SearchSourceInput } from './selection-search-start.ts';

// Keep an invalid position distinct from other content input errors at the HTTP boundary.
export class InvalidPublicationCursorError extends TypeError {
  constructor() {
    super('Invalid content cursor');
  }
}

export type ContentBoardDependencies = ContentReadDependencies & {
  /** Trusted service configuration, independent of authentication's wall clock. */
  cursorNow: () => number;
};
export type BoardPageInput = {
  cursor?: string;
  limit?: number;
  sort?: BoardCursorSort;
  query?: string;
  questionsOnly?: 'yes';
  replyStatus?: ReplyStatus;
};
export type BoardOpeningPageInput = Omit<BoardPageInput, 'limit'>;
type PublicationPageInput = BoardPageInput & { includePublicReplies?: '1' };
export type BoardQuestion = Readonly<{
  threadId: string;
  status: DiscussionActivity['replyStatus'];
  answer?: BoardAnswer;
}>;
export type BoardThreadPage = Page<ThreadView> & {
  pinnedThreads: readonly ThreadView[];
  questions?: readonly BoardQuestion[];
  publicReplies?: readonly PublicReplyObservation[];
  /** The native generation observed with this page's candidates and confirmed after disclosure. */
  pinRevision: string;
  anchors: readonly AnchoredPosition[];
  /** The oldest returned active-rank row's materialization time, or null when no active row was returned. */
  rankRefreshedAt: string | null;
};
type BoardPageAfter = ({ kind: 'published' } & BoardCursorKey) | ({ kind: 'rank' } & BoardRankCursorKey);
type ListedBoardCandidate = {
  id: string;
  publishedAt?: string;
  rank?: number;
  rankRefreshedAt?: string;
};

function boardCandidateRound(limit: number): number {
  return Math.min(2 * (limit + 1) + 1, 200);
}

export async function prepareRealmRead(
  dependencies: ContentBoardDependencies,
  actor: Actor,
  realmId: string,
  deadline: number,
): Promise<AccessCheck | null> {
  const route = routeOf(realmId);
  if (route === null) return null;
  const identity = { route, id: realmId };
  return accessCheck(
    dependencies.access,
    actor,
    'realm:read',
    { ...identity, eligibility: realmReadEligibility(identity) },
    { pool: dependencies.pool, deadline },
  );
}

/** A Realm is the read container for every Realm-owned board. Legacy boards
 * have no Realm and retain their existing board-only disclosure behavior. */
export async function readRealmBoard(
  dependencies: ContentBoardDependencies,
  boardId: string,
  context: ReadContext,
): Promise<Anchored<BoardView | null>> {
  const board = await readBoard(dependencies, boardId, context);
  if (!board.value) return board;
  const realmId = board.value.realmId;
  if (realmId === null) return board;

  const check = await prepareRealmRead(dependencies, context.actor, realmId, context.deadline);
  if (!check) return { ...board, value: null };
  const visible = await withBoardReadSnapshot(dependencies.pool, context.deadline, (client) =>
    allowRealmRead(check, client),
  );
  return visible ? board : { ...board, value: null };
}

/** Keyset page of one Realm's boards. Candidate ids carry no authority; each
 * returned item goes through the current board and Realm disclosure checks. */
export async function listBoardThreads(
  dependencies: ContentBoardDependencies,
  boardId: string,
  context: ReadContext,
  input: PublicationPageInput = {},
): Promise<BoardThreadPage> {
  return listBoardThreadsFromSource(dependencies, boardId, context, input, 'list');
}

/** One native opening cohort: at most twenty ordinary candidates are disclosed,
 * while one raw lookahead only determines whether the same source can continue. */
export async function listBoardOpeningThreads(
  dependencies: ContentBoardDependencies,
  boardId: string,
  context: ReadContext,
  input: SearchSourceInput<BoardOpeningPageInput> = {},
  purpose: 'openings' | 'search' = 'openings',
): Promise<BoardThreadPage> {
  return listBoardThreadsFromSource(dependencies, boardId, context, { ...input, limit: 20 }, purpose);
}

// Keep the native timestamp in the seek and preserve microseconds in the sealed cursor.
function publicationKeys(oldest: boolean, limit: number, after: BoardCursorKey | null) {
  const keys = pageBoardThreadKeys;
  const direction = oldest ? sql`ASC` : sql`DESC`;
  const order = orderBy`${keys.$publishedAt} ${direction}, ${keys.$threadId} ${direction}`;
  const take = pageLimit(limit);
  if (!after) return keys.extend(order, take);
  // Resume an unfinished proof on its own Thread. Completed candidates advance strictly.
  const operator = oldest ? (after.replyAfter ? sql`>=` : sql`>`) : after.replyAfter ? sql`<=` : sql`<`;
  return keys.extend(
    where`(${keys.$publishedAt}, ${keys.$threadId}) ${operator} (${after.publishedAt}::timestamptz, ${after.threadId}::uuid)`,
    order,
    take,
  );
}

/** A bounded Home preview takes ordered pins first, then distinct newest candidates. */
export async function observeBoardRecentThreads(
  dependencies: ContentBoardDependencies,
  boardId: string,
  context: ReadContext,
) {
  const decisions = await prepareBoardPageDecisions(dependencies, context);
  const selected = await readBoardPageCandidateSnapshot(dependencies, boardId, context, decisions, async (client) => {
    const pinRevision = await readBoardPinRevision(client, boardId);
    const pinned = await readBoardPins(client, boardId);
    const newest = await nativeSourceQuery(client, publicationKeys(false, BOARD_RECENT_THREAD_LIMIT + 1, null), {
      route: routeOf(boardId)!,
      board_id: boardId,
    });
    const ordered = [...new Set([...pinned, ...newest.map((row) => row.threadId)])];
    return { pinRevision, pinned, ordered };
  });
  if (!selected || selected.candidate.pinRevision === null) throw new ContentNotFoundError();
  const ids = selected.candidate.ordered.slice(0, BOARD_RECENT_THREAD_LIMIT);
  const initial = await discloseBoardPageThreads(
    dependencies,
    boardId,
    selected.board,
    ids,
    new Map(),
    context,
    decisions,
  );
  if (!initial.parentAllowed || initial.boardAnchor.epoch !== selected.anchor.anchor.epoch)
    throw new ContentNotFoundError();
  const threads = initial.items.flatMap(({ value }) =>
    value?.availability === 'available' && value.firstPost.availability === 'available' ? [value] : [],
  );
  return {
    threads,
    complete: selected.candidate.ordered.length <= BOARD_RECENT_THREAD_LIMIT,
    pinRevision: selected.candidate.pinRevision,
    pinned: new Set(threads.filter(({ id }) => selected.candidate.pinned.includes(id)).map(({ id }) => id)),
    async current() {
      const finalDecisions = await prepareBoardPageDecisions(dependencies, context);
      const final = await discloseBoardPageThreads(
        dependencies,
        boardId,
        selected.board,
        ids,
        new Map(),
        context,
        finalDecisions,
      );
      if (!final.parentAllowed || final.boardAnchor.epoch !== initial.boardAnchor.epoch) return false;
      const pin = await readBoardPageCandidateSnapshot(dependencies, boardId, context, finalDecisions, (client) =>
        readBoardPinRevision(client, boardId),
      );
      if (
        !pin ||
        pin.candidate !== selected.candidate.pinRevision ||
        pin.anchor.anchor.epoch !== final.boardAnchor.epoch
      )
        return false;
      const byId = new Map(
        final.items.flatMap(({ value, anchor }) => (value ? [[value.id, { value, anchor }] as const] : [])),
      );
      return threads.every((thread) => {
        const now = byId.get(thread.id);
        const before = initial.items.find(({ value }) => value?.id === thread.id)!;
        const witness = contentSourceWitness(thread);
        return (
          !!now &&
          !!witness &&
          witness === contentSourceWitness(now.value) &&
          before.anchor.epoch === now.anchor.epoch &&
          now.value.availability === 'available' &&
          now.value.firstPost.availability === 'available'
        );
      });
    },
  };
}

async function listBoardThreadsFromSource(
  dependencies: ContentBoardDependencies,
  boardId: string,
  context: ReadContext,
  request: SearchSourceInput<PublicationPageInput>,
  purpose: 'list' | 'openings' | 'search',
): Promise<BoardThreadPage> {
  const { input, start } = searchSourceInput(request);
  const openingPage = purpose !== 'list';
  const limit = input.limit ?? 20;
  const sort = input.sort ?? 'newest';
  const query = normalizeBoardQuery(input.query ?? '');
  const { questionsOnly, replyStatus } = input;
  if (questionsOnly !== undefined && questionsOnly !== 'yes') throw new ProblemError('invalid_request');
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError('Page limit must be 1 to 100');
  if (openingPage && limit !== 20) throw new RangeError('Board opening pages contain twenty ordinary candidates');
  if (sort !== 'newest' && sort !== 'oldest' && sort !== 'active' && sort !== 'recent' && sort !== 'hot')
    throw new TypeError('Invalid content cursor');
  const now = dependencies.cursorNow();
  const decisions = await prepareBoardPageDecisions(dependencies, context);
  const candidateSnapshot = await readBoardPageCandidateSnapshot(
    dependencies,
    boardId,
    context,
    decisions,
    async (client, partition, pinRevision, answers) => {
      // A visible status needs a native Post disclosure. Keep a filtered search to
      // its first candidate round and leave the rest of the range to its cursor.
      const candidateLimit = openingPage ? limit + 1 : replyStatus === undefined ? 200 : boardCandidateRound(limit);
      const binding: BoardCursorBinding = {
        boardId,
        query,
        sort,
        ...(questionsOnly === undefined ? {} : { questionsOnly }),
        ...(replyStatus === undefined
          ? {}
          : {
              replyStatus,
              answerRevision: answers.revision,
              reader: discussionCursorReader(context.actor),
            }),
        viewer: context.actor,
        pinRevision,
      };
      let after: BoardPageAfter | null = null;
      let invalidCursor = false;
      if (input.cursor !== undefined && sort !== 'recent') {
        if (sort === 'active' || sort === 'hot') {
          const decoded = decodeBoardRankCursor(dependencies.tokens, binding, input.cursor, partition.epoch, now);
          if (!decoded.ok || routeOf(decoded.after.threadId) === null) invalidCursor = true;
          else after = { kind: 'rank', ...decoded.after };
        } else {
          const decoded = decodeBoardCursor(dependencies.tokens, binding, input.cursor, partition.epoch, now);
          if (!decoded.ok) invalidCursor = true;
          else {
            after = { kind: 'published', ...decoded.after };
            if (start)
              start.renew = () => encodeBoardCursor(dependencies.tokens, binding, decoded.epoch, decoded.after, now);
          }
        }
      }
      const candidates: ListedBoardCandidate[] = [];
      if (sort === 'active' || sort === 'hot') {
        const parameters = {
          route: routeOf(boardId)!,
          board_id: boardId,
          active_rank: after?.kind === 'rank' ? after.rank : 0,
          thread_id: after?.kind === 'rank' ? after.threadId : '00000000-0000-0000-0000-000000000000',
          has_after: after !== null && after.kind === 'rank',
          limit: candidateLimit,
        };
        const order =
          sort === 'hot'
            ? boardRankPage.sql.replaceAll('candidate.active_rank', 'candidate.hot_rank')
            : boardRankPage.sql;
        const sql = after?.replyAfter
          ? order.replace('thread_id > input.thread_id', 'thread_id >= input.thread_id')
          : order;
        const result = await client.query<{
          thread_id: string;
          active_rank?: number;
          hot_rank?: number;
          rank_refreshed_at: string | null;
        }>(sql, nativeQueryValues(boardRankPage, parameters));
        for (const row of result.rows) {
          if (row.rank_refreshed_at === null) throw new Error('Board rank freshness is missing');
          candidates.push({
            id: row.thread_id,
            rank: sort === 'hot' ? row.hot_rank! : row.active_rank!,
            rankRefreshedAt: row.rank_refreshed_at,
          });
        }
      } else if (sort !== 'recent') {
        const seek = publicationKeys(sort === 'oldest', candidateLimit, after?.kind === 'published' ? after : null);
        const rows = await nativeSourceQuery(client, seek, { route: routeOf(boardId)!, board_id: boardId });
        for (const row of rows) candidates.push({ id: row.threadId, publishedAt: row.cursorTime! });
      }
      // Presence/absence queues can pause within a discussion. Keep every candidate,
      // including pins, in one seek order so a continuation can resume the exact row.
      const pinnedIds =
        replyStatus === 'unaccepted' || replyStatus === 'no-replies' ? [] : await readBoardPins(client, boardId);
      if (after?.replyAfter && candidates[0]?.id !== after.threadId) invalidCursor = true;
      return {
        candidates,
        answers,
        after,
        pinnedIds,
        pinRevision,
        binding,
        hasMore: candidates.length === candidateLimit,
        invalidCursor,
        epoch: partition.epoch,
        position: partition.position,
      };
    },
  );
  if (!candidateSnapshot) throw new ContentNotFoundError();
  const board = candidateSnapshot.board;
  if (input.includePublicReplies && (board.purpose !== 'discussion' || limit > 20 || openingPage))
    throw new ProblemError('invalid_request');
  if ((questionsOnly || replyStatus || sort === 'recent') && board.purpose !== 'discussion')
    throw new ProblemError('invalid_request');
  const answersEnabled = board.purpose === 'discussion' && candidateSnapshot.candidate.answers.mode !== 'off';
  if (replyStatus === 'answered' && !answersEnabled) throw new ProblemError('invalid_request');
  const boardAnchor = candidateSnapshot.anchor.anchor;
  const selected = candidateSnapshot.candidate;
  const binding = selected.binding;
  if (selected.invalidCursor) throw new InvalidPublicationCursorError();
  if (selected.epoch !== boardAnchor.epoch) throw new InvalidPublicationCursorError();
  const ordered =
    sort === 'recent'
      ? await orderedDiscussions(
          dependencies,
          context,
          { boardId },
          {
            route: 'board.discussions.recent',
            viewer: context.actor.kind === 'account' ? context.actor.accountId : null,
            query: {
              boardId,
              limit,
              openingPage,
              pinRevision: selected.pinRevision,
              answerRevision: selected.answers.revision,
              query: createHash('sha256').update(query).digest('hex'),
              questionsOnly: questionsOnly ?? null,
              replyStatus: replyStatus ?? null,
              reader: binding.reader ?? discussionCursorReader(context.actor),
            },
          },
          selected.epoch,
          new Date(now),
          limit,
          input.cursor,
        )
      : null;
  const candidates: readonly ListedBoardCandidate[] = ordered ? ordered.candidates : selected.candidates;
  const pinnedIds = ordered && replyStatus ? [] : selected.pinnedIds;
  const pinnedIdSet = new Set(pinnedIds);
  const rankFreshness = new Map<string, string>();
  for (const candidate of candidates) {
    if ('rankRefreshedAt' in candidate) rankFreshness.set(candidate.id, candidate.rankRefreshedAt);
  }
  const anchors: AnchoredPosition[] = [
    boardAnchor,
    { partition: boardAnchor.partition, epoch: selected.epoch, position: selected.position },
  ];
  const observeAnswer = async (threadId: string) => {
    if (!answersEnabled) return { status: 'no-accepted-answer' as const, answer: undefined };
    const result = await readBoardAnswer(dependencies, boardId, threadId, context, selected.answers.mode);
    if (result.anchor) anchors.push(result.anchor);
    return result;
  };
  const needsReplyProof = replyStatus === 'no-replies' || replyStatus === 'unaccepted';
  // Recent order already proved its winners. Other reply queues use the same visible activity
  // window for admission and final disclosure, resuming the first unfinished Thread in place.
  const readActivity = async (ids: readonly string[]) => {
    const result = new Map<string, ReplyEvidence>(ordered?.evidence);
    const pending = ids.filter((id) => !result.has(id));
    const after = selected.after?.replyAfter;
    if (!needsReplyProof) {
      const rows = await visibleReplies(dependencies, context, pending);
      for (const [id, evidence] of rows) result.set(id, evidence);
    } else {
      // Four windows of 24 fit the position reader's budget even when the batch size changes.
      for (let offset = 0; offset < pending.length; offset += 4) {
        const batch = pending.slice(offset, offset + 4);
        const frontier = after && batch.includes(after.threadId) ? after : undefined;
        const rows = await visibleReplies(dependencies, context, batch, frontier, undefined, 24);
        for (const [id, evidence] of rows) result.set(id, evidence);
      }
    }
    // Only a completed, empty window proves absence.
    if (ids.some((id) => !result.has(id))) throw new ProblemError('dependency_unavailable');
    return result;
  };
  let resume: ReplyResume | undefined;
  const entries: string[] = [];
  const entryPositions: BoardPageAfter[] = [];
  const expectedRevisions = new Map<string, string>();
  let lastScanned: BoardPageAfter | null = null;
  let scanned = 0;
  const readRound = async (batch: readonly ListedBoardCandidate[]) => {
    if (batch.length === 0) return;
    const selectedBatch = openingPage ? batch.filter((candidate) => !pinnedIdSet.has(candidate.id)) : batch;
    const round = await selectBoardThreadCandidates(
      dependencies,
      boardId,
      selectedBatch.map((candidate) => candidate.id),
      context,
      decisions,
      query,
      questionsOnly,
    );
    anchors.push(...round.anchors);
    const survivors = new Set(round.survivors);
    const evidence = needsReplyProof ? await readActivity(round.survivors) : undefined;
    for (const candidate of batch) {
      lastScanned =
        sort === 'active' || sort === 'hot'
          ? { kind: 'rank', rank: candidate.rank!, threadId: candidate.id }
          : { kind: 'published', publishedAt: candidate.publishedAt!, threadId: candidate.id };
      scanned++;
      if (!survivors.has(candidate.id) || pinnedIdSet.has(candidate.id)) continue;
      const revision = round.revisions.get(candidate.id);
      if (!revision) continue;
      if (replyStatus !== undefined) {
        const selectedAnswer = await observeAnswer(candidate.id);
        if (!selectedAnswer.status) continue;
        const proof = evidence?.get(candidate.id);
        if (!selectedAnswer.answer && proof?.resume) {
          resume = proof.resume;
          break;
        }
        if (discussionActivity(proof ?? {}, !!selectedAnswer.answer).replyStatus !== replyStatus) continue;
      }
      entries.push(candidate.id);
      expectedRevisions.set(candidate.id, revision);
      entryPositions.push(lastScanned);
      if ((questionsOnly === 'yes' || replyStatus !== undefined) && entries.length > limit) break;
    }
  };
  const firstRoundSize = Math.min(candidates.length, openingPage ? limit : boardCandidateRound(limit));
  await readRound(candidates.slice(0, firstRoundSize));
  if (!resume && !openingPage && entries.length <= limit && scanned < candidates.length)
    await readRound(candidates.slice(scanned));

  let finalState: { boardAnchor: AnchoredPosition; parentAllowed: boolean } | undefined;
  const finalItems = await withBoardDisclosure(
    boardId,
    board,
    () => discloseThreads(dependencies, entries.slice(0, limit + 1), context),
    decisions,
    { query, expectedRevisions, onFinal: (value) => (finalState = value) },
  );
  if (!finalState) throw new Error('Board page disclosure did not complete');
  anchors.push(...finalItems.map((result) => result.anchor), finalState.boardAnchor);
  if (!finalState.parentAllowed) throw new ContentNotFoundError();
  const matchesQuestionFilter = (thread: ThreadView) =>
    questionsOnly === undefined ||
    (thread.question === true && thread.availability === 'available' && thread.firstPost.availability === 'available');
  const current: ThreadView[] = [];
  const currentPositions: BoardPageAfter[] = [];
  for (const [index, result] of finalItems.entries()) {
    if (!result.value || result.value.boardId !== boardId) continue;
    if (pinnedIdSet.has(result.value.id) || !matchesQuestionFilter(result.value)) continue;
    if ((query || replyStatus) && result.value.firstPost.availability !== 'available') continue;
    if (replyStatus && result.value.availability !== 'available') continue;
    current.push(result.value);
    currentPositions.push(entryPositions[index]!);
  }
  const pageEntries = current.slice(0, limit);
  if (finalState.boardAnchor.epoch !== boardAnchor.epoch) throw new InvalidPublicationCursorError();

  const pinnedSelection = await selectBoardThreadCandidates(
    dependencies,
    boardId,
    input.cursor === undefined ? pinnedIds : [],
    context,
    decisions,
    query,
    questionsOnly,
  );
  anchors.push(...pinnedSelection.anchors);
  const pinnedCandidates: string[] = [];
  for (const id of pinnedSelection.survivors) {
    if (replyStatus === undefined || (replyStatus === 'answered' && (await observeAnswer(id)).answer))
      pinnedCandidates.push(id);
  }
  let pinnedThreads: ThreadView[] = [];
  if (pinnedCandidates.length) {
    let pinnedFinalState: { boardAnchor: AnchoredPosition; parentAllowed: boolean } | undefined;
    const pinnedItems = await withBoardDisclosure(
      boardId,
      board,
      () => discloseThreads(dependencies, pinnedCandidates, context),
      decisions,
      {
        query,
        expectedRevisions: pinnedSelection.revisions,
        onFinal: (value) => (pinnedFinalState = value),
      },
    );
    if (!pinnedFinalState) throw new Error('Board pin disclosure did not complete');
    anchors.push(...pinnedItems.map((result) => result.anchor), pinnedFinalState.boardAnchor);
    if (!pinnedFinalState.parentAllowed) throw new ContentNotFoundError();
    pinnedThreads = pinnedItems.flatMap(({ value }) =>
      value?.boardId === boardId && value.firstPost.availability === 'available' && matchesQuestionFilter(value)
        ? [value]
        : [],
    );
  }
  const replySelection = input.includePublicReplies
    ? await selectBoardPublicReplies(dependencies, board, [...pinnedThreads, ...pageEntries], context, anchors)
    : undefined;
  // Close both disclosure witnesses after the same independent-work boundary.
  await dependencies.pageDisclosureBarrier?.({ boardId });
  const questions: BoardQuestion[] = [];
  // Search closes only the requested predicate. An ordinary list derives its status and
  // latest reply together, without any separate existence scan or public-count shortcut.
  const surfaced = [...pinnedThreads, ...pageEntries].filter(
    (thread) =>
      (purpose !== 'search' || replyStatus !== undefined) &&
      thread.kind === 'discussion' &&
      thread.availability === 'available' &&
      thread.firstPost.availability === 'available',
  );
  const evidence = await readActivity(
    purpose === 'search' && !needsReplyProof ? [] : surfaced.map((thread) => thread.id),
  );
  const activities = new Map<string, DiscussionActivity>();
  for (const thread of surfaced) {
    const { status, answer } = await observeAnswer(thread.id);
    const activity = discussionActivity(evidence.get(thread.id) ?? {}, !!answer);
    if (replyStatus && (!status || activity.replyStatus !== replyStatus))
      throw new ProblemError('dependency_unavailable', { effectStatus: 'not_applicable' });
    activities.set(thread.id, activity);
    if (answersEnabled && status)
      questions.push({ threadId: thread.id, status: activity.replyStatus, ...(answer ? { answer } : {}) });
  }
  await ordered?.confirm();
  const withActivity = (thread: ThreadView): ThreadView => {
    const activity = activities.get(thread.id);
    return activity ? { ...thread, activity } : thread;
  };
  const replies = replySelection ? await replySelection.confirm() : undefined;
  // Release every thread/parent disclosure snapshot before taking the final
  // board-home observation. A changed cohort (including pin/unpin ABA) cannot
  // issue a token under an old exclusion set. Parent access is current here too.
  const finalObservation = await readBoardPageCandidateSnapshot(
    dependencies,
    boardId,
    context,
    replies?.decisions ?? decisions,
    async (_client, _partition, pinRevision, answers) => ({ pinRevision, answers }),
  );
  if (!finalObservation) throw new ContentNotFoundError();
  if (surfaced.some((thread) => thread.interactivePilot) && !(await canReadInteractivePilot(dependencies, context)))
    throw new ContentNotFoundError();
  if (
    replies &&
    (finalObservation.board.securityRevision !== board.securityRevision ||
      finalObservation.board.realmId !== board.realmId ||
      finalObservation.board.purpose !== board.purpose)
  )
    throw new ContentNotFoundError();
  if (
    finalObservation.candidate.answers.revision !== selected.answers.revision ||
    finalObservation.candidate.pinRevision !== selected.pinRevision ||
    finalObservation.anchor.anchor.epoch !== selected.epoch
  )
    throw new InvalidPublicationCursorError();
  anchors.push(finalObservation.anchor.anchor);

  const hasVisibleMore = current.length > limit;
  const more = !!resume || hasVisibleMore || scanned < candidates.length || selected.hasMore;
  const cursorAfter =
    hasVisibleMore || (entries.length > limit && pageEntries.length > 0)
      ? currentPositions[Math.min(limit, current.length) - 1]!
      : lastScanned;
  const oldest = pageEntries.at(-1);
  const rankRefreshedAt =
    (sort === 'active' || sort === 'hot') && oldest ? (rankFreshness.get(oldest.id) ?? null) : null;
  let nextCursor: string | null = ordered?.next ?? null;
  if (!ordered && more && cursorAfter) {
    if (resume) cursorAfter.replyAfter = resume;
    if (cursorAfter.kind === 'rank') {
      nextCursor = encodeBoardRankCursor(dependencies.tokens, binding, finalState.boardAnchor.epoch, cursorAfter, now);
    } else {
      nextCursor = encodeBoardCursor(dependencies.tokens, binding, finalState.boardAnchor.epoch, cursorAfter, now);
    }
  }
  return {
    entries: pageEntries.map(withActivity),
    pinnedThreads: pinnedThreads.map(withActivity),
    ...(answersEnabled ? { questions } : {}),
    ...(replies ? { publicReplies: replies.observations } : {}),
    pinRevision: selected.pinRevision,
    anchor: finalState.boardAnchor,
    anchors,
    nextCursor,
    rankRefreshedAt,
  };
}
