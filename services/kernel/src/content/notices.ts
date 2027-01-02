import { jsonParameter } from '../database/json.ts';
import type { Pool, PoolClient } from 'pg';
import { systemClock, type KernelClock } from '../clock.ts';
import type { Actor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { beginTransaction, discardConnection, withBoundedCommandConnection, withConnection } from '../database/pool.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { noticeConnectionBounds } from './notice-inbox-read-connection.ts';
import recipientLock from './lock-notice-recipient.sql';
import deleteAccountCommands from './delete-account-notice-seen-commands.sql';
import deleteExpiredCommands from './delete-expired-notice-seen-commands.sql';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { notificationAllowed, readAccount, deadlineClient, within } from './access-port.ts';
import { deleteDiscussionViews } from './discussion-view-store.ts';
import readOverlap from './notice-overlap.sql';
import readFinalization from './notice-read-finalization.sql';
import recordFinalization from './notice-record-finalization.sql';
import deleteFinalizations from './notice-delete-finalizations.sql';
import expireFinalizations from './notice-expire-finalizations.sql';
import deleteAccountNoticePageSql from './delete-account-notices-page.sql';
import eraseAccountNoticePageSql from './account-notice-erasure-page.sql';
import deleteNoticeSeen from './delete-account-notice-seen.sql';
import deleteAccountThreadWatchPage from './delete-account-thread-watch-page.sql';
import deleteExpiredPage from './delete-expired-notices-page.sql';
import noticePartitionState from './read-notice-partition-state.sql';
import writeNoticeRows from './write-notices.sql';
import { isGeoNoticeContext, type GeoNoticeContext } from './geo-notice-contract.ts';
import watchNoticeIsActive from './watch-active-at-send.sql';
import publicationWatchActive from './board-watch-active.sql';
import deleteWatchNoticeWorkPage from './delete-watch-notice-work-page.sql';
import {
  conversationMuteApplies,
  deleteAccountConversationMutes,
  deleteExpiredConversationMutes,
  lockConversationMute,
} from './conversation-mute-store.ts';

export type { GeoNoticeContext } from './geo-notice-contract.ts';

export type GeoNoticeDisclosure = (
  actor: Actor,
  sourceId: string,
  deadline: number,
  context: GeoNoticeContext,
) => Promise<Readonly<{
  transition: 'entered' | 'left' | 'published';
  target: Readonly<{ kind: 'subject' | 'thread'; id: string }>;
}> | null>;

export const NOTICE_WRITE_LIMIT = 100;
export const NOTICE_PAGE_SIZE = 1000;
export const NOTICE_RETENTION_DAYS = 180;
export const NOTICE_RETENTION_MS = NOTICE_RETENTION_DAYS * 24 * 60 * 60 * 1000;

const NOTICE_KINDS = [
  'reply',
  'mention',
  'thread_watch',
  'publication_activity',
  'answer_change',
  'status_change',
  'discussion_view',
  'geo_subscription',
  'moderation_decision',
] as const;
export type NoticeKind = (typeof NOTICE_KINDS)[number];
type OptionalNoticeKind = Exclude<NoticeKind, 'moderation_decision'>;

const noticeKinds: ReadonlySet<string> = new Set(NOTICE_KINDS);

export type NoticeInput = Readonly<{
  recipientId: string;
  noticeId: string;
  kind: NoticeKind;
  actorId: string | null;
  threadId: string | null;
  postId: string | null;
  decisionId: string | null;
  reportId: string | null;
  sourceId: string;
  /** Native event or decision timestamp. Keep its microseconds until PostgreSQL orders the Inbox. */
  createdAt: string;
  context?: GeoNoticeContext;
}>;

type QueryClient = Pick<Pool | PoolClient, 'query'>;

/** Hold the recipient partition stable through the notice write, including concurrent erasure. */
export async function withWritableNoticeRoute<T>(
  pool: Pool,
  route: number,
  action: (client: Pick<PoolClient, 'query'>) => Promise<T>,
  deadline?: number,
): Promise<T> {
  const run = async (client: PoolClient) => {
    await beginTransaction(client, client, 'BEGIN');
    try {
      const partition = partitionOf(route);
      const state = await noticePartitionState.run(client, { partition_no: partition });
      if (!state) throw new CommandUnavailableError('deadline', partition);
      if (state.write_state === 'moved') throw new CommandUnavailableError('moved', partition, state.moved_to);
      if (state.write_state !== 'active') throw new CommandUnavailableError('fenced', partition);
      const result = await action(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        discardConnection(client, rollbackError as Error);
      }
      throw error;
    }
  };
  return deadline === undefined
    ? withConnection(pool, run)
    : withBoundedCommandConnection(pool, deadline, run, noticeConnectionBounds());
}

function requiredRoute(id: string, name: string): number {
  const route = routeOf(id);
  if (route === null) throw new TypeError(`Invalid ${name}`);
  return route;
}

function validateNotice(notice: NoticeInput): number {
  const route = requiredRoute(notice.recipientId, 'notice recipient');
  if (requiredRoute(notice.noticeId, 'notice id') !== route)
    throw new TypeError('Notice id must use the recipient route');
  if (!noticeKinds.has(notice.kind)) throw new TypeError('Invalid notice kind');
  const sourceRoute = requiredRoute(notice.sourceId, 'notice source');
  if (notice.kind === 'geo_subscription') {
    if (
      sourceRoute !== route ||
      !isGeoNoticeContext(notice.context) ||
      routeOf(notice.context.subscriptionId) !== route ||
      notice.actorId !== null ||
      notice.threadId !== null ||
      notice.postId !== null ||
      notice.decisionId !== null ||
      notice.reportId !== null
    )
      throw new TypeError('Invalid geographic notice context');
  } else if (notice.context !== undefined) {
    throw new TypeError('Unexpected geographic notice context');
  }
  for (const [name, id] of [
    ['notice actor', notice.actorId],
    ['notice thread', notice.threadId],
    ['notice post', notice.postId],
    ['notice decision', notice.decisionId],
    ['notice report', notice.reportId],
  ] as const) {
    if (id !== null) requiredRoute(id, name);
  }
  if (typeof notice.createdAt !== 'string' || !Number.isFinite(Date.parse(notice.createdAt)))
    throw new TypeError('Invalid notice creation time');
  return route;
}

/** Insert at most 100 notices with one statement per recipient partition. */
export async function writeNotices(client: QueryClient, notices: readonly NoticeInput[]): Promise<number> {
  if (notices.length > NOTICE_WRITE_LIMIT) throw new RangeError(`Notice writes are limited to ${NOTICE_WRITE_LIMIT}`);
  const groups = new Map<number, Array<Record<string, unknown>>>();
  for (const notice of notices) {
    const route = validateNotice(notice);
    const partition = partitionOf(route);
    const rows = groups.get(partition) ?? [];
    rows.push({
      route,
      recipient_id: notice.recipientId,
      notice_id: notice.noticeId,
      kind: notice.kind,
      actor_id: notice.actorId,
      thread_id: notice.threadId,
      post_id: notice.postId,
      decision_id: notice.decisionId,
      report_id: notice.reportId,
      source_id: notice.sourceId,
      created_at: notice.createdAt,
      geo_context: notice.context ?? null,
    });
    groups.set(partition, rows);
  }

  let written = 0;
  for (const [partition, rows] of groups) {
    written += (
      await writeNoticeRows.run(client, {
        partition,
        notices: jsonParameter(rows),
      })
    ).length;
  }
  return written;
}

type NoticeWatch = Readonly<
  { watchId: string } & (
    | { threadId: string; publishedAt: Date }
    | { boardId: string; publishedAt: string; choiceIds: string[] | null }
  )
>;

type RecipientNoticeGuard = (client: Pick<PoolClient, 'query'>) => Promise<boolean>;

export async function finalizeOptionalNotice(
  pool: Pool,
  notice: NoticeInput & { kind: Exclude<OptionalNoticeKind, 'geo_subscription' | 'discussion_view'> },
  readable: boolean,
  deadline: number,
  clock: KernelClock = systemClock,
  watch?: NoticeWatch,
): Promise<void> {
  await finalizeRecipientNotice(pool, notice, readable, deadline, clock, watch);
}

type OpeningMatch = Pick<NoticeInput, 'recipientId' | 'createdAt'> & {
  threadId: string;
  postId: string;
  actorId: string;
  readable: boolean;
};

/** Losing the last qualified enrollment invalidates this attempt, including a possible refusal.
 * Reconsider the surviving views before advancing the event's recipient cursor. */
export function finalizeDiscussionViewNotice(
  pool: Pool,
  { readable, ...match }: OpeningMatch,
  deadline: number,
  guard: RecipientNoticeGuard,
  clock: KernelClock = systemClock,
): Promise<'reconsider' | void> {
  if (match.actorId === match.recipientId) return Promise.resolve();
  return finalizeRecipientNotice(
    pool,
    {
      ...match,
      noticeId: newId(requiredRoute(match.recipientId, 'recipient')),
      kind: 'discussion_view',
      sourceId: match.postId,
      decisionId: null,
      reportId: null,
    },
    readable,
    deadline,
    clock,
    undefined,
    { beforeDecision: guard },
  );
}

/** Geo owns the immutable transition and checks its current enrollment at the recipient commit. */
export async function finalizeGeoNotice(
  pool: Pool,
  {
    readable,
    ...notice
  }: Pick<NoticeInput, 'recipientId' | 'noticeId' | 'sourceId' | 'createdAt'> & {
    readable: boolean;
    context: GeoNoticeContext;
  },
  deadline: number,
  guard: RecipientNoticeGuard,
  clock: KernelClock = systemClock,
): Promise<void> {
  await finalizeRecipientNotice(
    pool,
    {
      ...notice,
      kind: 'geo_subscription',
      actorId: null,
      threadId: null,
      postId: null,
      decisionId: null,
      reportId: null,
    },
    readable,
    deadline,
    clock,
    undefined,
    { beforeSend: guard },
  );
}

// A reply and a thread watch remain independent. A single opening can qualify via several watches.
const openingKinds = ['publication_activity', 'discussion_view'];
const overlapKinds: Partial<Record<OptionalNoticeKind, string[]>> = {
  publication_activity: ['reply', 'mention', 'thread_watch', 'discussion_view'],
  discussion_view: ['reply', 'mention', 'thread_watch', 'publication_activity'],
  reply: openingKinds,
  mention: openingKinds,
  thread_watch: openingKinds,
};

/** Finalize an optional send only after independently released resource Access.
 * Native recipient writers must update core.partition before committing. Its
 * shared lock prevents a preference or account writer from committing between
 * the READ COMMITTED authority read and this notice's COMMIT. No source checkout
 * or Access work may run inside this recipient transaction.
 * A recipient/source decision commits atomically with the insert or refusal;
 * even a failed multi-recipient effect cannot reevaluate an earlier refusal.
 */
async function finalizeRecipientNotice(
  pool: Pool,
  notice: NoticeInput & { kind: OptionalNoticeKind },
  readable: boolean,
  deadline: number,
  clock: KernelClock,
  watch?: NoticeWatch,
  guards?: { beforeDecision?: RecipientNoticeGuard; beforeSend?: RecipientNoticeGuard },
): Promise<'reconsider' | void> {
  const route = validateNotice(notice);
  // A redrive older than the retained decision horizon cannot reopen a send.
  if (Date.parse(notice.createdAt) < clock().getTime() - NOTICE_RETENTION_MS) return;
  return within(deadline, () =>
    withConnection(pool, async (connection) => {
      const client = deadlineClient(connection, deadline);
      await beginTransaction(connection, client, 'BEGIN ISOLATION LEVEL READ COMMITTED');
      try {
        const partition = partitionOf(route);
        const state = await noticePartitionState.run(client, {
          partition_no: partition,
        });
        if (!state) throw new CommandUnavailableError('deadline', partition);
        if (state.write_state === 'moved') throw new CommandUnavailableError('moved', partition, state.moved_to);
        if (state.write_state !== 'active') throw new CommandUnavailableError('fenced', partition);
        // All optional kinds serialize on the same recipient/source, so worker
        // ordering cannot produce both a board opening and its thread notice.
        await client.query(
          "SELECT pg_advisory_xact_lock(hashtextextended('content.optional-notice:' || $1::text || ':' || $2::text,0))",
          [notice.recipientId, notice.sourceId],
        );
        const key = {
          route,
          recipient_id: notice.recipientId,
          kind: notice.kind,
          source_id: notice.sourceId,
        };
        if (!(await readFinalization.run(client, key))) {
          // This owner port is solely the terminal erasure fence, never preference
          // authority. Do not recreate recipient records after account erasure.
          const account = await readAccount(client, route, notice.recipientId);
          if (account && account.state !== 'deleted') {
            if (guards?.beforeDecision && !(await guards.beforeDecision(client))) {
              await client.query('COMMIT');
              return 'reconsider' as const;
            }
            const allowed = await notificationAllowed(client, {
              recipient: notice.recipientId,
              kind: notice.kind,
            });
            let muted = false;
            if (readable && account.state === 'active' && !account.fenced && allowed && notice.threadId !== null) {
              const thread = { route, accountId: notice.recipientId, threadId: notice.threadId };
              await lockConversationMute(client, thread);
              muted = await conversationMuteApplies(client, thread, notice.createdAt);
            }
            const watching =
              watch === undefined ||
              ('threadId' in watch
                ? (await watchNoticeIsActive.run(client, {
                    route,
                    thread_id: watch.threadId,
                    watch_id: watch.watchId,
                    watcher_account_id: notice.recipientId,
                    published_at: watch.publishedAt.toISOString(),
                  })) !== null
                : (await publicationWatchActive.run(client, {
                    route,
                    owner: notice.recipientId,
                    board_id: watch.boardId,
                    watch_id: watch.watchId,
                    whole: watch.choiceIds === null,
                    choices: watch.choiceIds ?? [],
                    published_at: watch.publishedAt,
                  })) !== null);
            const kinds = overlapKinds[notice.kind];
            const overlapping =
              !!kinds &&
              (await readOverlap.run(client, {
                route,
                recipient_id: notice.recipientId,
                source_id: notice.sourceId,
                kinds,
              })) !== null;
            // Source Access observations precede this checkout. Fence an
            // intervening suspension at the current native account point,
            // without another Access checkout under the recipient transaction.
            const sent =
              readable &&
              account.state === 'active' &&
              !account.fenced &&
              allowed &&
              !muted &&
              watching &&
              !overlapping &&
              (!guards?.beforeSend || (await guards.beforeSend(client)));
            const claimed = await recordFinalization.run(client, {
              ...key,
              sent,
              created_at: notice.createdAt,
            });
            if (claimed && sent) await writeNotices(client, [notice]);
          }
        }
        await client.query('COMMIT');
      } catch (error) {
        try {
          await connection.query('ROLLBACK');
        } catch (rollbackError) {
          discardConnection(connection, rollbackError as Error);
        }
        throw error;
      }
    }),
  );
}

/** Delete one index-seek page of expired notices. The cutoff is exclusive. */
export async function deleteExpiredNoticesPage(pool: Pool, route: number, cutoff: Date): Promise<number> {
  if (!Number.isSafeInteger(route) || route < 0 || route > 65535) throw new TypeError('Invalid notice route');
  if (!(cutoff instanceof Date) || !Number.isFinite(cutoff.getTime())) throw new TypeError('Invalid notice cutoff');
  return withWritableNoticeRoute(pool, route, async (client) => {
    const deleted = (
      await deleteExpiredPage.run(client, {
        route,
        cutoff: cutoff.toISOString(),
      })
    ).length;
    const finalized = (
      await expireFinalizations.run(client, {
        route,
        cutoff: cutoff.toISOString(),
        limit: NOTICE_PAGE_SIZE - deleted,
      })
    ).length;
    const work = (
      await deleteWatchNoticeWorkPage.run(client, {
        route,
        cutoff: cutoff.toISOString(),
        limit: NOTICE_PAGE_SIZE - deleted - finalized,
      })
    ).length;
    const boardWork = await client.query(
      `WITH page AS MATERIALIZED (
         SELECT ctid AS row_id FROM content.publication_watch_notice_work
         WHERE route=$1 AND published_at<$2::timestamptz ORDER BY published_at,post_id LIMIT $3 FOR UPDATE
       ) DELETE FROM content.publication_watch_notice_work w
         WHERE w.ctid=ANY(ARRAY(SELECT row_id FROM page)) RETURNING w.post_id`,
      [route, cutoff.toISOString(), NOTICE_PAGE_SIZE - deleted - finalized - work],
    );
    const removed = deleted + finalized + work + boardWork.rows.length;
    const total = removed + (await deleteExpiredConversationMutes(client, route, cutoff, NOTICE_PAGE_SIZE - removed));
    if (total === NOTICE_PAGE_SIZE) return total;
    const commands = await nativeSourceQuery(client, deleteExpiredCommands, {
      route,
      cutoff: cutoff.toISOString(),
      limit: NOTICE_PAGE_SIZE - total,
    });
    return total + commands.length;
  });
}

// Serialize report delivery with recipient erasure and bind seen keys across receipt-key rotation.
export async function lockNoticeRecipient(client: Pick<PoolClient, 'query'>, recipientId: string) {
  await nativeSourceQuery(client, recipientLock, { recipient_id: recipientId });
}

async function deleteRecipientReceipts(
  client: Pick<PoolClient, 'query'>,
  route: number,
  accountId: string,
  limit: number,
) {
  const deliveries = await deleteReportDeliveryPage(client, route, accountId, limit);
  if (deliveries === limit) return deliveries;
  const commands = await nativeSourceQuery(client, deleteAccountCommands, {
    route,
    account_id: accountId,
    limit: limit - deliveries,
  });
  return deliveries + commands.length;
}

async function deleteReportDeliveryPage(client: QueryClient, route: number, recipientId: string, limit: number) {
  if (limit === 0) return 0;
  const deleted = await client.query(
    `WITH page AS MATERIALIZED (
       SELECT report_id FROM content.report_outcome_delivery
       WHERE route=$1 AND recipient_id=$2 ORDER BY report_id LIMIT $3 FOR UPDATE
     )
     DELETE FROM content.report_outcome_delivery AS delivery USING page
     WHERE delivery.route=$1 AND delivery.recipient_id=$2 AND delivery.report_id=page.report_id`,
    [route, recipientId, limit],
  );
  return deleted.rowCount ?? 0;
}

/** Delete one recipient-index page for the account being erased. */
export async function deleteAccountNoticePage(pool: Pool, accountId: string): Promise<number> {
  const route = requiredRoute(accountId, 'notice account');
  return withWritableNoticeRoute(pool, route, async (client) => {
    await lockNoticeRecipient(client, accountId);
    const deleted = (
      await deleteAccountNoticePageSql.run(client, {
        route,
        account_id: accountId,
      })
    ).length;
    const finalized = (
      await deleteFinalizations.run(client, {
        route,
        recipient_id: accountId,
        limit: NOTICE_PAGE_SIZE - deleted,
      })
    ).length;
    const watches = (
      await deleteAccountThreadWatchPage.run(client, {
        route,
        account_id: accountId,
        limit: NOTICE_PAGE_SIZE - deleted - finalized,
      })
    ).length;
    const boards = await deleteBoardWatchPage(
      client,
      route,
      accountId,
      NOTICE_PAGE_SIZE - deleted - finalized - watches,
    );
    const remaining = NOTICE_PAGE_SIZE - deleted - finalized - watches - boards;
    const views = remaining ? await deleteDiscussionViews(client, route, accountId, remaining) : 0;
    const removed = deleted + finalized + watches + boards + views;
    const total =
      removed + (await deleteAccountConversationMutes(client, route, accountId, NOTICE_PAGE_SIZE - removed));
    return total + (await deleteRecipientReceipts(client, route, accountId, NOTICE_PAGE_SIZE - total));
  });
}

/** Remove the account's single inbox position marker after its notices are deleted. */
export async function deleteAccountNoticeSeen(pool: Pool, accountId: string): Promise<number> {
  const route = requiredRoute(accountId, 'notice account');
  return withWritableNoticeRoute(pool, route, async (client) =>
    (await deleteNoticeSeen.run(client, { route, account_id: accountId })) === null ? 0 : 1,
  );
}

export type NoticeErasureCursor = string;

type NoticeErasurePageCursor = {
  version: 1;
  accountId: string;
  stage: 'notices' | 'finalizations' | 'watches' | 'board-watches' | 'discussion-positions';
  noticeAfter: { createdAt: string; noticeId: string } | null;
  finalizationAfter: { createdAt: string; kind: string; sourceId: string } | null;
};

type NoticeErasurePage = {
  found: number;
  nextStage: 'notices' | 'finalizations' | 'watches' | null;
  done: boolean;
  pending: number;
  noticeCreatedAt: string | null;
  noticeId: string | null;
  finalizationCreatedAt: string | null;
  finalizationKind: string | null;
  finalizationSourceId: string | null;
};

function readNoticeErasureCursor(value: string | null, accountId: string): NoticeErasurePageCursor {
  if (value === null) {
    return {
      version: 1,
      accountId,
      stage: 'notices',
      noticeAfter: null,
      finalizationAfter: null,
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new TypeError('Invalid notice erasure cursor');
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed) ||
    !('version' in parsed) ||
    parsed.version !== 1 ||
    !('accountId' in parsed) ||
    parsed.accountId !== accountId ||
    !('stage' in parsed) ||
    (parsed.stage !== 'notices' &&
      parsed.stage !== 'finalizations' &&
      parsed.stage !== 'watches' &&
      parsed.stage !== 'board-watches' &&
      parsed.stage !== 'discussion-positions') ||
    !('noticeAfter' in parsed) ||
    !('finalizationAfter' in parsed)
  )
    throw new TypeError('Invalid notice erasure cursor');

  const validNoticeAfter = (after: unknown): after is NoticeErasurePageCursor['noticeAfter'] =>
    after === null ||
    (typeof after === 'object' &&
      !Array.isArray(after) &&
      after !== null &&
      'createdAt' in after &&
      typeof after.createdAt === 'string' &&
      Number.isFinite(Date.parse(after.createdAt)) &&
      'noticeId' in after &&
      typeof after.noticeId === 'string' &&
      routeOf(after.noticeId) === routeOf(accountId));
  const validFinalizationAfter = (after: unknown): after is NoticeErasurePageCursor['finalizationAfter'] =>
    after === null ||
    (typeof after === 'object' &&
      !Array.isArray(after) &&
      after !== null &&
      'createdAt' in after &&
      typeof after.createdAt === 'string' &&
      Number.isFinite(Date.parse(after.createdAt)) &&
      'kind' in after &&
      typeof after.kind === 'string' &&
      noticeKinds.has(after.kind) &&
      'sourceId' in after &&
      typeof after.sourceId === 'string' &&
      routeOf(after.sourceId) !== null);

  if (!validNoticeAfter(parsed.noticeAfter) || !validFinalizationAfter(parsed.finalizationAfter))
    throw new TypeError('Invalid notice erasure cursor');
  if (
    (parsed.stage === 'notices' && parsed.finalizationAfter !== null) ||
    (parsed.stage === 'finalizations' && parsed.noticeAfter !== null) ||
    ((parsed.stage === 'watches' || parsed.stage === 'board-watches' || parsed.stage === 'discussion-positions') &&
      (parsed.noticeAfter !== null || parsed.finalizationAfter !== null))
  )
    throw new TypeError('Invalid notice erasure cursor');
  return parsed as NoticeErasurePageCursor;
}

/** Delete one bounded recipient-index page and retain a real keyset cursor for all remaining work. */
export async function eraseAccountNoticesPage(
  deps: { pool: Pool },
  accountId: string,
  after: NoticeErasureCursor | null,
): Promise<{ next: NoticeErasureCursor | null; found: number; pending: number }> {
  const route = requiredRoute(accountId, 'notice account');
  const cursor = readNoticeErasureCursor(after, accountId);
  return withWritableNoticeRoute(deps.pool, route, async (client) => {
    if (cursor.stage === 'notices' && cursor.noticeAfter === null) await lockNoticeRecipient(client, accountId);
    if (cursor.stage === 'discussion-positions') {
      const result = await client.query(
        `WITH page AS MATERIALIZED (
          SELECT row_id FROM content.thread_reading_position
          WHERE route=$1 AND account_id=$2 ORDER BY row_id LIMIT 50 FOR UPDATE
        )
        DELETE FROM content.thread_reading_position AS position USING page
        WHERE position.route=$1 AND position.account_id=$2 AND position.row_id=page.row_id`,
        [route, accountId],
      );
      const positions = result.rowCount ?? 0;
      const frontiers = await client.query(
        `WITH page AS MATERIALIZED (
          SELECT version FROM content.thread_read_frontier
          WHERE route=$1 AND account_id=$2 ORDER BY version LIMIT $3 FOR UPDATE
        )
        DELETE FROM content.thread_read_frontier AS frontier USING page
        WHERE frontier.route=$1 AND frontier.account_id=$2 AND frontier.version=page.version`,
        [route, accountId, 50 - positions],
      );
      const removed = positions + (frontiers.rowCount ?? 0);
      const lists = await client.query(
        `WITH page AS MATERIALIZED (
          SELECT version FROM content.discussion_list
          WHERE route=$1 AND account_id=$2 ORDER BY version LIMIT $3 FOR UPDATE
        )
        DELETE FROM content.discussion_list AS list USING page
        WHERE list.route=$1 AND list.account_id=$2 AND list.version=page.version`,
        [route, accountId, 50 - removed],
      );
      const removedWithLists = removed + (lists.rowCount ?? 0);
      const remaining = 50 - removedWithLists;
      const total =
        removedWithLists + (remaining ? await deleteDiscussionViews(client, route, accountId, remaining) : 0);
      const removedWithMutes = total + (await deleteAccountConversationMutes(client, route, accountId, 50 - total));
      const found =
        removedWithMutes + (await deleteRecipientReceipts(client, route, accountId, 50 - removedWithMutes));
      return { found, pending: found === 50 ? 1 : 0, next: found === 50 ? JSON.stringify(cursor) : null };
    }
    if (cursor.stage === 'board-watches') {
      const found = await deleteBoardWatchPage(client, route, accountId, 50);
      return {
        found,
        pending: 1,
        next: JSON.stringify(found === 50 ? cursor : { ...cursor, stage: 'discussion-positions' }),
      };
    }
    const page = (await eraseAccountNoticePageSql.run(client, {
      route,
      account_id: accountId,
      stage: cursor.stage,
      notice_after_created_at: cursor.noticeAfter?.createdAt ?? null,
      notice_after_id: cursor.noticeAfter?.noticeId ?? null,
      finalization_after_created_at: cursor.finalizationAfter?.createdAt ?? null,
      finalization_after_kind: cursor.finalizationAfter?.kind ?? null,
      finalization_after_id: cursor.finalizationAfter?.sourceId ?? null,
    })) as NoticeErasurePage;
    if (!page) throw new Error('Notice erasure page returned no status');
    if (
      !Number.isSafeInteger(page.found) ||
      page.found < 0 ||
      page.found > 50 ||
      !Number.isSafeInteger(page.pending) ||
      page.pending < 0 ||
      page.done !== (page.nextStage === null) ||
      page.done !== (page.pending === 0)
    )
      throw new Error('Notice erasure page returned an invalid completion status');
    let next: NoticeErasureCursor | null = null;
    if (!page.done) {
      const nextStage = page.nextStage;
      if (nextStage === null) throw new Error('Notice erasure page has pending work without a next stage');
      next = JSON.stringify({
        version: 1,
        accountId,
        stage: nextStage,
        noticeAfter:
          nextStage === 'notices' && page.noticeCreatedAt !== null && page.noticeId !== null
            ? { createdAt: page.noticeCreatedAt, noticeId: page.noticeId }
            : null,
        finalizationAfter:
          nextStage === 'finalizations' &&
          cursor.stage === 'finalizations' &&
          page.finalizationCreatedAt !== null &&
          page.finalizationKind !== null &&
          page.finalizationSourceId !== null
            ? {
                createdAt: page.finalizationCreatedAt,
                kind: page.finalizationKind,
                sourceId: page.finalizationSourceId,
              }
            : null,
      } satisfies NoticeErasurePageCursor);
    }
    // Preserve existing thread/notices cursor semantics, then erase board tombstones too.
    if (page.done)
      next = JSON.stringify({
        version: 1,
        accountId,
        stage: 'board-watches',
        noticeAfter: null,
        finalizationAfter: null,
      } satisfies NoticeErasurePageCursor);
    return { next, found: Number(page.found), pending: Math.max(1, Number(page.pending)) };
  });
}

async function deleteBoardWatchPage(client: QueryClient, route: number, accountId: string, limit: number) {
  const result = await client.query(
    `WITH page AS MATERIALIZED (
       SELECT ctid AS row_id FROM content.publication_watch WHERE route=$1 AND watcher_account_id=$2
       ORDER BY board_id LIMIT $3 FOR UPDATE
     ) DELETE FROM content.publication_watch w
       WHERE w.ctid=ANY(ARRAY(SELECT row_id FROM page)) RETURNING w.watch_id`,
    [route, accountId, limit],
  );
  return result.rows.length;
}
