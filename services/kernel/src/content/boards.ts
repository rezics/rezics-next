import { accessCheck } from './access-port.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessCheck, Actor } from '../request/access.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor, type CursorBinding } from '../tokens/cursor.ts';
import { allowRealmRead, realmReadEligibility } from '../community/realm.ts';
import { readBoardPins, readBoardPinRevision } from './board-projection.ts';
import {
  decodeBoardCursor,
  decodeBoardRankCursor,
  encodeBoardCursor,
  encodeBoardRankCursor,
  normalizeBoardQuery,
  type BoardCursorBinding,
  type BoardCursorSort,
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
  readBoards,
  type ContentReadDependencies,
  type ThreadView,
} from './reads.ts';
import pageRealmBoardIds from './board-realm-page.sql';
import readRealmDiscussion from './read-realm-discussion-destination.sql';
import { withBoardReadSnapshot } from './board-read-connection.ts';
import { readBoardQuestionStatus, type BoardQuestionStatus } from './board-question-status.ts';
import type { ContentRuntime } from './runtime.ts';

export type ContentBoardDependencies = ContentReadDependencies &
  Pick<ContentRuntime, 'acceptedAnswerBoardId'> & {
    /** Trusted service configuration, independent of authentication's wall clock. */
    cursorNow: () => number;
  };
export type BoardPageInput = {
  cursor?: string;
  limit?: number;
  sort?: BoardCursorSort;
  query?: string;
  questionStatus?: BoardQuestionStatus;
};
export type BoardOpeningPageInput = Omit<BoardPageInput, 'limit'>;
export type BoardQuestion = Readonly<{ threadId: string; status: BoardQuestionStatus }>;
export type BoardThreadPage = Page<ThreadView> & {
  pinnedThreads: readonly ThreadView[];
  questions?: readonly BoardQuestion[];
  /** The native generation observed with this page's candidates and confirmed after disclosure. */
  pinRevision: string;
  anchors: readonly AnchoredPosition[];
  /** The oldest returned active-rank row's materialization time, or null when no active row was returned. */
  rankRefreshedAt: string | null;
};
export type RealmBoardPageInput = { cursor?: string; limit?: number };
export type RealmBoardPage = { items: readonly BoardView[]; next: string | null; anchors: readonly AnchoredPosition[] };

function realmBinding(realmId: string, actor: Actor): CursorBinding {
  return {
    operation: 'realm.boards.list',
    parameters: { realmId, viewer: actor.kind === 'account' ? actor.accountId : null },
  };
}

type BoardPageAfter =
  | { kind: 'created'; createdAt: string; threadId: string }
  | { kind: 'rank'; rank: number; threadId: string };
type ListedBoardCandidate = {
  id: string;
  createdAt?: string;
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
export async function selectRealmBoardPage(
  dependencies: ContentBoardDependencies,
  realmId: string,
  context: ReadContext,
  input: RealmBoardPageInput & { includeDefaultDiscussion?: boolean } = {},
): Promise<
  Readonly<{ ids: readonly string[]; defaultDiscussionId?: string; next: string | null; anchor: AnchoredPosition }>
> {
  const realmRoute = routeOf(realmId);
  const limit = input.limit ?? 20;
  if (realmRoute === null) throw new ContentNotFoundError();
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError('Page limit must be 1 to 100');
  const check = await prepareRealmRead(dependencies, context.actor, realmId, context.deadline);
  if (!check) throw new ContentNotFoundError();

  const now = dependencies.cursorNow();
  if (!Number.isSafeInteger(now)) throw new TypeError('Invalid content cursor');
  const binding = realmBinding(realmId, context.actor);
  const result = await withBoardReadSnapshot(dependencies.pool, context.deadline, async (client) => {
    await client.query("SET LOCAL statement_timeout = '3000ms'");
    const partition = await readPartition(client, partitionOf(realmRoute));
    if (!partition || partition.writeState === 'moved') throw new Error('Content partition unavailable');
    if (!(await check(client))) throw new ContentNotFoundError();

    let after: string | null = null;
    if (input.cursor !== undefined) {
      const decoded = decodeCursor(dependencies.tokens, binding, input.cursor, now);
      if (
        !decoded.ok ||
        decoded.epoch !== partition.epoch ||
        decoded.after.length !== 1 ||
        typeof decoded.after[0] !== 'string' ||
        routeOf(decoded.after[0]) !== realmRoute
      )
        throw new TypeError('Invalid content cursor');
      after = decoded.after[0];
    }

    const defaultDiscussion =
      input.includeDefaultDiscussion && after === null
        ? await readRealmDiscussion.run(client, { route: realmRoute, realm_id: realmId })
        : null;
    const rows = await pageRealmBoardIds.run(client, {
      route: realmRoute,
      realm_id: realmId,
      after_board: after,
      limit: limit + 1,
    });
    return {
      partition,
      defaultDiscussionId: defaultDiscussion?.board_id,
      candidates: rows.map((row) => row.board_id),
    };
  });

  const selected = result.candidates.slice(0, limit);
  const after = selected.at(-1);
  return {
    ids: selected,
    ...(result.defaultDiscussionId ? { defaultDiscussionId: result.defaultDiscussionId } : {}),
    next:
      result.candidates.length > limit && after
        ? encodeCursor(dependencies.tokens, binding, { epoch: result.partition.epoch, after: [after] }, now)
        : null,
    anchor: { partition: result.partition, epoch: result.partition.epoch, position: result.partition.position },
  };
}

export async function listRealmBoards(
  dependencies: ContentBoardDependencies,
  realmId: string,
  context: ReadContext,
  input: RealmBoardPageInput = {},
): Promise<RealmBoardPage> {
  const selected = await selectRealmBoardPage(dependencies, realmId, context, input);
  const disclosed = await readBoards(dependencies, selected.ids, context);
  return {
    items: disclosed.flatMap(({ value }) => (value?.realmId === realmId ? [value] : [])),
    next: selected.next,
    anchors: [selected.anchor, ...disclosed.map(({ anchor }) => anchor)],
  };
}

/** Candidate references carry no authority. Only the shared final reader can
 * supply view fields, the public floor, or the grant/scope/denial decision. */
export async function listBoardThreads(
  dependencies: ContentBoardDependencies,
  boardId: string,
  context: ReadContext,
  input: BoardPageInput = {},
): Promise<BoardThreadPage> {
  return listBoardThreadsFromSource(dependencies, boardId, context, input, false);
}

/** One native opening cohort: at most twenty ordinary candidates are disclosed,
 * while one raw lookahead only determines whether the same source can continue. */
export async function listBoardOpeningThreads(
  dependencies: ContentBoardDependencies,
  boardId: string,
  context: ReadContext,
  input: BoardOpeningPageInput = {},
): Promise<BoardThreadPage> {
  return listBoardThreadsFromSource(dependencies, boardId, context, { ...input, limit: 20 }, true);
}

export const BOARD_RECENT_THREAD_LIMIT = 3;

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
    const newest = await pageBoardThreadKeys.run(client, {
      route: routeOf(boardId)!,
      board_id: boardId,
      created_at: 'infinity',
      thread_id: '00000000-0000-0000-0000-000000000000',
      limit: BOARD_RECENT_THREAD_LIMIT + 1,
    });
    const ordered = [...new Set([...pinned, ...newest.map((row) => row.thread_id)])];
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
  input: BoardPageInput,
  openingPage: boolean,
): Promise<BoardThreadPage> {
  const limit = input.limit ?? 20;
  const sort = input.sort ?? 'newest';
  const query = normalizeBoardQuery(input.query ?? '');
  const questionStatus = input.questionStatus;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError('Page limit must be 1 to 100');
  if (openingPage && limit !== 20) throw new RangeError('Board opening pages contain twenty ordinary candidates');
  if (sort !== 'newest' && sort !== 'oldest' && sort !== 'active' && sort !== 'hot')
    throw new TypeError('Invalid content cursor');
  const now = dependencies.cursorNow();
  const decisions = await prepareBoardPageDecisions(dependencies, context);
  const candidateSnapshot = await readBoardPageCandidateSnapshot(
    dependencies,
    boardId,
    context,
    decisions,
    async (client, partition) => {
      // Pins, revision and the ordinary range share one board-home observation.
      const pinRevision = await readBoardPinRevision(client, boardId);
      // A public status needs a native Post disclosure. Keep a filtered search to
      // its first candidate round and leave the rest of the range to its cursor.
      const candidateLimit = openingPage ? limit + 1 : questionStatus === undefined ? 200 : boardCandidateRound(limit);
      const binding: BoardCursorBinding = {
        boardId,
        query,
        sort,
        ...(questionStatus === undefined ? {} : { questionStatus }),
        viewer: context.actor,
        pinRevision: pinRevision ?? '0',
      };
      let after: BoardPageAfter | null = null;
      let invalidCursor = false;
      if (input.cursor !== undefined) {
        if (sort === 'active' || sort === 'hot') {
          const decoded = decodeBoardRankCursor(dependencies.tokens, binding, input.cursor, partition.epoch, now);
          if (!decoded.ok || routeOf(decoded.after.threadId) === null) invalidCursor = true;
          else after = { kind: 'rank', rank: decoded.after.rank, threadId: decoded.after.threadId };
        } else {
          const decoded = decodeBoardCursor(dependencies.tokens, binding, input.cursor, partition.epoch, now);
          if (!decoded.ok) invalidCursor = true;
          else after = { kind: 'created', createdAt: decoded.after.createdAt, threadId: decoded.after.threadId };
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
        const sql =
          sort === 'hot'
            ? boardRankPage.sql.replaceAll('candidate.active_rank', 'candidate.hot_rank')
            : boardRankPage.sql;
        const result = await client.query<{
          thread_id: string;
          active_rank?: number;
          hot_rank?: number;
          rank_refreshed_at: string | null;
        }>(
          sql,
          boardRankPage.params.map((name) => parameters[name as keyof typeof parameters]),
        );
        for (const row of result.rows) {
          if (row.rank_refreshed_at === null) throw new Error('Board rank freshness is missing');
          candidates.push({
            id: row.thread_id,
            rank: sort === 'hot' ? row.hot_rank! : row.active_rank!,
            rankRefreshedAt: row.rank_refreshed_at,
          });
        }
      } else {
        const parameters = {
          route: routeOf(boardId)!,
          board_id: boardId,
          created_at: after?.kind === 'created' ? after.createdAt : sort === 'oldest' ? '-infinity' : 'infinity',
          thread_id: after?.kind === 'created' ? after.threadId : '00000000-0000-0000-0000-000000000000',
          limit: candidateLimit,
        };
        const sql =
          sort === 'oldest'
            ? pageBoardThreadKeys.sql.replace(') < (', ') > (').replaceAll(' DESC', ' ASC')
            : pageBoardThreadKeys.sql;
        const result = await client.query<(typeof pageBoardThreadKeys)['~reylo']['element']>(
          sql,
          pageBoardThreadKeys.params.map((name) => parameters[name as keyof typeof parameters]),
        );
        for (const row of result.rows) candidates.push({ id: row.thread_id, createdAt: row.created_at! });
      }
      const pinnedIds = await readBoardPins(client, boardId);
      return {
        candidates,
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
  const questionsEnabled = board.id === dependencies.acceptedAnswerBoardId && board.purpose === 'discussion';
  if (questionStatus !== undefined && !questionsEnabled) throw new ProblemError('invalid_request');
  const boardAnchor = candidateSnapshot.anchor.anchor;
  const selected = candidateSnapshot.candidate;
  const binding = selected.binding;
  if (selected.pinRevision === null) throw new ContentNotFoundError();
  if (selected.invalidCursor) throw new TypeError('Invalid content cursor');
  if (selected.epoch !== boardAnchor.epoch) throw new TypeError('Invalid content cursor');
  const candidates: readonly ListedBoardCandidate[] = selected.candidates;
  const pinnedIdSet = new Set(selected.pinnedIds);
  const rankFreshness = new Map<string, string>();
  for (const candidate of candidates) {
    if ('rankRefreshedAt' in candidate) rankFreshness.set(candidate.id, candidate.rankRefreshedAt);
  }
  const anchors: AnchoredPosition[] = [
    boardAnchor,
    { partition: boardAnchor.partition, epoch: selected.epoch, position: selected.position },
  ];
  const observeQuestion = async (threadId: string) => {
    const { status, anchor } = await readBoardQuestionStatus(dependencies, boardId, threadId, context.deadline);
    if (anchor) anchors.push(anchor);
    return status;
  };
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
    );
    anchors.push(...round.anchors);
    const survivors = new Set(round.survivors);
    for (const candidate of batch) {
      lastScanned =
        sort === 'active' || sort === 'hot'
          ? { kind: 'rank', rank: candidate.rank!, threadId: candidate.id }
          : { kind: 'created', createdAt: candidate.createdAt!, threadId: candidate.id };
      scanned++;
      if (!survivors.has(candidate.id) || pinnedIdSet.has(candidate.id)) continue;
      const revision = round.revisions.get(candidate.id);
      if (!revision) continue;
      if (questionStatus !== undefined && (await observeQuestion(candidate.id)) !== questionStatus) continue;
      entries.push(candidate.id);
      expectedRevisions.set(candidate.id, revision);
      entryPositions.push(lastScanned);
      if (questionStatus !== undefined && entries.length > limit) break;
    }
  };
  const firstRoundSize = Math.min(candidates.length, openingPage ? limit : boardCandidateRound(limit));
  await readRound(candidates.slice(0, firstRoundSize));
  if (!openingPage && entries.length <= limit && scanned < candidates.length)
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
  const current: ThreadView[] = [];
  const currentPositions: BoardPageAfter[] = [];
  for (const [index, result] of finalItems.entries()) {
    if (!result.value || result.value.boardId !== boardId) continue;
    if (pinnedIdSet.has(result.value.id)) continue;
    if (query && result.value.firstPost.availability !== 'available') continue;
    current.push(result.value);
    currentPositions.push(entryPositions[index]!);
  }
  const pageEntries = current.slice(0, limit);
  if (finalState.boardAnchor.epoch !== boardAnchor.epoch) throw new TypeError('Invalid content cursor');

  const pinnedSelection = await selectBoardThreadCandidates(
    dependencies,
    boardId,
    input.cursor === undefined ? selected.pinnedIds : [],
    context,
    decisions,
    query,
  );
  anchors.push(...pinnedSelection.anchors);
  const pinnedCandidates: string[] = [];
  for (const id of pinnedSelection.survivors) {
    if (questionStatus === undefined || (await observeQuestion(id)) === questionStatus) pinnedCandidates.push(id);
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
    pinnedThreads = pinnedItems.flatMap((result) =>
      result.value?.boardId === boardId && result.value.firstPost.availability === 'available' ? [result.value] : [],
    );
  }
  // Close both disclosure witnesses after the same independent-work boundary.
  await dependencies.pageDisclosureBarrier?.({ boardId });
  const questions: BoardQuestion[] = [];
  if (questionsEnabled) {
    for (const thread of [...pinnedThreads, ...pageEntries]) {
      const status =
        thread.availability === 'available' && thread.firstPost.availability === 'available'
          ? await observeQuestion(thread.id)
          : undefined;
      if (questionStatus !== undefined && status !== questionStatus)
        throw new ProblemError('dependency_unavailable', { effectStatus: 'not_applicable' });
      if (status !== undefined) questions.push({ threadId: thread.id, status });
    }
  }
  // Release every thread/parent disclosure snapshot before taking the final
  // board-home observation. A changed cohort (including pin/unpin ABA) cannot
  // issue a token under an old exclusion set. Parent access is current here too.
  const finalObservation = await readBoardPageCandidateSnapshot(dependencies, boardId, context, decisions, (client) =>
    readBoardPinRevision(client, boardId),
  );
  if (!finalObservation) throw new ContentNotFoundError();
  if (finalObservation.candidate !== selected.pinRevision || finalObservation.anchor.anchor.epoch !== selected.epoch)
    throw new TypeError('Invalid content cursor');
  anchors.push(finalObservation.anchor.anchor);

  const hasVisibleMore = current.length > limit;
  const more = hasVisibleMore || scanned < candidates.length || selected.hasMore;
  const cursorAfter =
    hasVisibleMore || (entries.length > limit && pageEntries.length > 0)
      ? currentPositions[Math.min(limit, current.length) - 1]!
      : lastScanned;
  const oldest = pageEntries.at(-1);
  const rankRefreshedAt =
    (sort === 'active' || sort === 'hot') && oldest ? (rankFreshness.get(oldest.id) ?? null) : null;
  let nextCursor: string | null = null;
  if (more && cursorAfter) {
    if (cursorAfter.kind === 'rank') {
      nextCursor = encodeBoardRankCursor(dependencies.tokens, binding, finalState.boardAnchor.epoch, cursorAfter, now);
    } else {
      nextCursor = encodeBoardCursor(
        dependencies.tokens,
        binding,
        finalState.boardAnchor.epoch,
        { createdAt: cursorAfter.createdAt, threadId: cursorAfter.threadId },
        now,
      );
    }
  }
  return {
    entries: pageEntries,
    pinnedThreads,
    ...(questionsEnabled ? { questions } : {}),
    pinRevision: selected.pinRevision,
    anchor: finalState.boardAnchor,
    anchors,
    nextCursor,
    rankRefreshedAt,
  };
}
