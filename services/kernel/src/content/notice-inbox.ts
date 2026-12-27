import type { Pool } from 'pg';
import { readAccount, accessCheck } from './access-port.ts';
import type { Access, AccessClient, Actor } from '../request/access.ts';
import { withConnection } from '../database/pool.ts';
import { routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { withNoticeInboxReadConnection } from './notice-inbox-read-connection.ts';
import {
  discloseNoticeCandidates,
  type GeoNoticeDisclosure,
  type NoticeActor,
  type NoticeCandidate,
  type NoticeOpenAction,
  type NoticeProjection,
  type NoticeTarget,
} from './notice-disclosure.ts';

export type InboxDependencies = Readonly<{
  pool: Pool;
  tokens: KeyRing;
  access: Access;
  actor: Actor;
  routeKey: Uint8Array;
  deadline?: number;
  now: () => Date;
  geoNoticeDisclosure?: GeoNoticeDisclosure;
}>;

export const INBOX_SELECTIONS = ['all', 'unread'] as const;
export type InboxSelection = (typeof INBOX_SELECTIONS)[number];
export const DEFAULT_INBOX_SELECTION: InboxSelection = 'all';
// Literal predicates keep the partial recipient indexes usable with generic plans.
const kindPredicates = {
  reply: "AND n.kind='reply'",
  mention: "AND n.kind='mention'",
  moderation_decision: "AND n.kind='moderation_decision'",
} satisfies Partial<Record<NoticeCandidate['kind'], string>>;
export type InboxKindFilter = keyof typeof kindPredicates;
const LIST_CURSOR_EPOCH = 2;
const MARK_SEEN_METHOD = 'POST' as const;

export type InboxItem = Readonly<{
  id: string;
  kind: NoticeCandidate['kind'];
  createdAt: string;
  actorId: string | null;
  actor: NoticeActor;
  threadId: string | null;
  postId: string | null;
  decisionId: string | null;
  reportId: string | null;
  target: NoticeTarget;
  summary: string;
  actions: Readonly<{
    open: NoticeOpenAction;
    markSeen: Readonly<{ method: 'POST'; path: string }>;
  }>;
  unread: boolean;
}>;

export type InboxNoticeDetail = Readonly<{
  viewer: Readonly<{ state: 'current' }>;
  notice: InboxItem;
}>;
export type InboxPageMarkSeen = Readonly<{ method: 'POST'; path: string; through: string }>;
export type InboxListPage = Readonly<{
  items: InboxItem[];
  next: string | null;
  viewer: Readonly<{ accountId: string }>;
  selection: InboxSelection;
  kind?: InboxKindFilter;
  actions: Readonly<{ markSeen: InboxPageMarkSeen | null }>;
}>;

export type UnreadNoticeSummary = Readonly<{
  count: number;
  capped: boolean;
  basis: 'current-visible-unread' | 'current-visible-lower-bound';
  witness: Readonly<{ kind: 'current-disclosure'; at: string }>;
}>;

const LIST_ROUTE = 'GET /v1/accounts/{accountId}/notifications';
export const INBOX_CANDIDATE_FACTOR = 4;
export const INBOX_CANDIDATE_SCAN_CEILING = 200;
const DEFAULT_INBOX_READ_MS = 3_000;

type InboxReadVisit = Omit<InboxDependencies, 'deadline'> & { deadline: number };

function inboxReadVisit(dependencies: InboxDependencies): InboxReadVisit {
  return { ...dependencies, deadline: dependencies.deadline ?? Date.now() + DEFAULT_INBOX_READ_MS };
}

export function inboxCandidateScanLimit(pageSize: number): number {
  return Math.min(pageSize * INBOX_CANDIDATE_FACTOR, INBOX_CANDIDATE_SCAN_CEILING);
}
const SUMMARY_CANDIDATE_LIMIT = 200;
export class InvalidInboxCursorError extends Error {}
export class InboxViewerUnavailableError extends Error {}

function route(accountId: string): number {
  const value = routeOf(accountId);
  if (value === null) throw new TypeError('Invalid account id');
  return value;
}

function readerActor(dependencies: InboxDependencies, accountId: string): Extract<Actor, { kind: 'account' }> {
  const actor = dependencies.actor;
  if (actor.kind !== 'account' || actor.accountId !== accountId || routeOf(accountId) === null)
    throw new InboxViewerUnavailableError('Current Inbox viewer is unavailable');
  return actor;
}

async function prepareInboxViewer(visit: InboxReadVisit, accountId: string) {
  const actor = readerActor(visit, accountId);
  const accountRoute = route(accountId);
  const check = await accessCheck(
    visit.access,
    actor,
    'account:read',
    { route: accountRoute, id: accountId },
    { pool: visit.pool, deadline: visit.deadline },
  );
  return async (client: AccessClient): Promise<void> => {
    const account = await readAccount(client, accountRoute, accountId);
    const eligible =
      account &&
      account.accountId === accountId &&
      account.kind === 'actor' &&
      account.state === 'active' &&
      !account.fenced &&
      Number.isSafeInteger(actor.authnEpoch) &&
      actor.authnEpoch > 0 &&
      BigInt(actor.authnEpoch) >= account.minimumAuthnEpoch;
    if (!eligible || !(await check(client)))
      throw new InboxViewerUnavailableError('Current Inbox viewer is unavailable');
  };
}

/** Recheck account status, authn epoch and account:read after source hydration. */
export async function assertCurrentInboxViewer(dependencies: InboxDependencies, accountId: string): Promise<void> {
  const visit = inboxReadVisit(dependencies);
  const checkViewer = await prepareInboxViewer(visit, accountId);
  await withNoticeInboxReadConnection(visit.pool, visit.deadline, checkViewer);
}

function dependenciesForDisclosure(dependencies: InboxReadVisit) {
  return {
    pool: dependencies.pool,
    access: dependencies.access,
    tokens: dependencies.tokens,
    routeKey: dependencies.routeKey,
    clock: dependencies.now,
    actor: dependencies.actor,
    deadline: dependencies.deadline,
    ...(dependencies.geoNoticeDisclosure ? { geoNoticeDisclosure: dependencies.geoNoticeDisclosure } : {}),
  };
}

function unacknowledgedSql(): string {
  return `NOT EXISTS (
           SELECT 1 FROM content.notice_ack AS ack
           WHERE ack.route=n.route AND ack.account_id=n.recipient_id AND ack.notice_id=n.notice_id
         )`;
}

function unreadSql(): string {
  return `${unacknowledgedSql()} AND (s.seen_notice_id IS NULL OR
           (n.created_at,n.notice_id) > (s.seen_created_at,s.seen_notice_id))`;
}

function inboxSelection(value: InboxSelection | undefined): InboxSelection {
  if (value === undefined) return DEFAULT_INBOX_SELECTION;
  if (value === 'all' || value === 'unread') return value;
  throw new RangeError('Invalid selection');
}

function markSeenPath(accountId: string): string {
  return `/v1/accounts/${accountId}/notifications:markSeen`;
}

function pageMarkSeen(accountId: string, items: readonly InboxItem[], next: string | null, selection: InboxSelection) {
  const newest = items[0];
  if (!newest || !items.some((item) => item.unread)) return null;
  // Unread continuation still has unseen later notices; do not admit a through-id from this page.
  if (selection === 'unread' && next !== null) return null;
  return { method: MARK_SEEN_METHOD, path: markSeenPath(accountId), through: newest.id };
}

function buildInboxItem(accountId: string, row: NoticeCandidate, projection: NoticeProjection): InboxItem {
  return {
    id: row.notice_id,
    kind: row.kind,
    createdAt: new Date(row.created_at).toISOString(),
    actorId: projection.actorId,
    actor: projection.actor,
    threadId: projection.decisionTarget?.threadId ?? projection.target.threadId,
    postId: projection.decisionTarget ? projection.decisionTarget.postId : projection.target.postId,
    decisionId: projection.decisionId,
    reportId: projection.reportId,
    target: projection.target,
    summary: projection.summary,
    actions: {
      open: projection.open,
      markSeen: {
        method: 'POST',
        path: `/v1/accounts/${accountId}/notifications/${row.notice_id}:markSeen`,
      },
    },
    unread: row.unread,
  };
}

export async function listNoticeInbox(
  dependencies: InboxDependencies,
  accountId: string,
  input: { limit: number; cursor?: string; selection?: InboxSelection; kind?: InboxKindFilter },
): Promise<InboxListPage> {
  const visit = inboxReadVisit(dependencies);
  const accountRoute = route(accountId);
  if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 50) throw new RangeError('Invalid limit');
  const selection = inboxSelection(input.selection);
  const kind = input.kind;
  if (kind !== undefined && (typeof kind !== 'string' || !Object.hasOwn(kindPredicates, kind)))
    throw new RangeError('Invalid notice kind filter');
  const actor = readerActor(visit, accountId);
  await assertCurrentInboxViewer(visit, accountId);
  const binding = {
    route: LIST_ROUTE,
    viewer: accountId,
    query: {
      limit: input.limit,
      selection,
      ...(kind === undefined ? {} : { kind }),
      clientId: actor.clientId,
      authnEpoch: actor.authnEpoch,
    },
  } as const;
  let after: [string, string] | null = null;
  if (input.cursor !== undefined) {
    const value = await decodeListCursor(visit.tokens, binding, input.cursor, visit.now());
    if (
      !value.ok ||
      value.epoch !== LIST_CURSOR_EPOCH ||
      value.after.length !== 2 ||
      typeof value.after[0] !== 'string' ||
      typeof value.after[1] !== 'string'
    )
      throw new InvalidInboxCursorError('Invalid list cursor');
    after = [value.after[0], value.after[1]];
  }
  const candidateLimit = inboxCandidateScanLimit(input.limit);
  const rows = await withNoticeInboxReadConnection(visit.pool, visit.deadline, async (client) => {
    const values: unknown[] = [accountRoute, accountId];
    let seek = '';
    if (after !== null) {
      values.push(after[0], after[1]);
      seek = `AND (n.created_at,n.notice_id) < ($${values.length - 1}::timestamptz,$${values.length}::uuid)`;
    }
    const unreadSeek = selection === 'unread' ? `AND ${unreadSql()}` : '';
    const kindSeek = kind === undefined ? '' : kindPredicates[kind];
    values.push(candidateLimit);
    const result = await client.query(
      `SELECT n.notice_id, n.kind, n.created_at, n.created_at::text AS created_at_key,
              n.source_id, n.actor_id, n.thread_id, n.post_id, n.decision_id, n.report_id, n.geo_context,
              ${unreadSql()} AS unread
       FROM content.notice AS n
       LEFT JOIN content.notice_seen AS s ON s.route=n.route AND s.account_id=n.recipient_id
       WHERE n.route=$1 AND n.recipient_id=$2 ${kindSeek} ${seek} ${unreadSeek}
       ORDER BY n.created_at DESC,n.notice_id DESC LIMIT $${values.length}`,
      values,
    );
    return result.rows as NoticeCandidate[];
  });

  const projections = await discloseNoticeCandidates(dependenciesForDisclosure(visit), accountId, rows, {
    actorLimit: input.limit,
  });
  const items: InboxItem[] = [];
  let lastScanned: NoticeCandidate | undefined;
  let scanned = 0;
  for (const row of rows) {
    scanned++;
    lastScanned = row;
    const projection = projections.get(row.notice_id);
    if (projection) {
      items.push(buildInboxItem(accountId, row, projection));
      if (items.length === input.limit) break;
    }
  }
  await assertCurrentInboxViewer(visit, accountId);
  const next =
    lastScanned && (scanned < rows.length || rows.length === candidateLimit)
      ? await encodeListCursor(
          visit.tokens,
          binding,
          { epoch: LIST_CURSOR_EPOCH, after: [lastScanned.created_at_key, lastScanned.notice_id] },
          visit.now(),
        )
      : null;
  return {
    items,
    next,
    viewer: { accountId },
    selection,
    ...(kind === undefined ? {} : { kind }),
    // A through mark would also acknowledge notices outside the filtered population.
    actions: { markSeen: kind === undefined ? pageMarkSeen(accountId, items, next, selection) : null },
  };
}

/** Read one owned identity without scanning the rolling page or changing its read state. */
export async function readNoticeInboxItem(
  dependencies: InboxDependencies,
  accountId: string,
  noticeId: string,
): Promise<InboxNoticeDetail> {
  const visit = inboxReadVisit(dependencies);
  const accountRoute = route(accountId);
  if (routeOf(noticeId) !== accountRoute) throw new RangeError('Unknown notice');
  await assertCurrentInboxViewer(visit, accountId);
  const rows = await withNoticeInboxReadConnection(visit.pool, visit.deadline, async (client) => {
    const result = await client.query(
      `SELECT n.notice_id, n.kind, n.created_at, n.created_at::text AS created_at_key,
              n.source_id, n.actor_id, n.thread_id, n.post_id, n.decision_id, n.report_id, n.geo_context,
              ${unreadSql()} AS unread
       FROM content.notice AS n
       LEFT JOIN content.notice_seen AS s ON s.route=n.route AND s.account_id=n.recipient_id
       WHERE n.route=$1 AND n.notice_id=$3 AND n.recipient_id=$2
       LIMIT 1`,
      [accountRoute, accountId, noticeId],
    );
    return result.rows as NoticeCandidate[];
  });
  const row = rows[0];
  if (!row) throw new RangeError('Unknown notice');
  const projection = (
    await discloseNoticeCandidates(dependenciesForDisclosure(visit), accountId, [row], { actorLimit: 1 })
  ).get(row.notice_id);
  await assertCurrentInboxViewer(visit, accountId);
  if (!projection) throw new RangeError('Unknown notice');
  return { viewer: { state: 'current' }, notice: buildInboxItem(accountId, row, projection) };
}

// The two branches are exclusive. An existing frontier becomes an index seek with its exact PostgreSQL timestamp.
const unreadCandidatesAfter = (condition: string) => `
    SELECT n.notice_id,n.kind,n.created_at,n.created_at::text AS created_at_key,
           n.source_id,n.actor_id,n.thread_id,n.post_id,n.decision_id,n.report_id,n.geo_context,true AS unread
    FROM content.notice n WHERE n.route=$1 AND n.recipient_id=$2 AND ${condition} AND ${unacknowledgedSql()}
    ORDER BY n.created_at,n.notice_id LIMIT $3`;

const unreadFrontierSql = `WITH frontier AS MATERIALIZED (
         SELECT seen_created_at,seen_notice_id FROM content.notice_seen WHERE route=$1 AND account_id=$2
       )
       SELECT notices.* FROM (
         (${unreadCandidatesAfter('NOT EXISTS (SELECT 1 FROM frontier)')})
         UNION ALL
         SELECT tail.* FROM frontier f CROSS JOIN LATERAL
           (${unreadCandidatesAfter('(n.created_at,n.notice_id) > (f.seen_created_at,f.seen_notice_id)')}) tail
       ) notices ORDER BY created_at,notice_id`;

export async function countUnreadNotices(
  dependencies: InboxDependencies,
  accountId: string,
): Promise<UnreadNoticeSummary> {
  const visit = inboxReadVisit(dependencies);
  const accountRoute = route(accountId);
  const checkViewer = await prepareInboxViewer(visit, accountId);
  const rows = await withNoticeInboxReadConnection(
    visit.pool,
    visit.deadline,
    async (client) => {
      // Read eligibility and the unread frontier from one snapshot. With no candidates,
      // this snapshot already witnesses the complete disclosure.
      await checkViewer(client);
      const result = await client.query({
        name: 'content_unread_frontier_v2',
        text: unreadFrontierSql,
        values: [accountRoute, accountId, SUMMARY_CANDIDATE_LIMIT + 1],
      });
      return result.rows as NoticeCandidate[];
    },
    { repeatableRead: true },
  );
  const truncated = rows.length > SUMMARY_CANDIDATE_LIMIT;
  const candidates = rows.slice(0, SUMMARY_CANDIDATE_LIMIT).filter((row) => row.unread);
  let visible = 0;
  if (rows.length) {
    const projections = await discloseNoticeCandidates(dependenciesForDisclosure(visit), accountId, candidates, {
      includeActors: false,
    });
    await assertCurrentInboxViewer(visit, accountId);
    visible = projections.size;
  }
  const count = Math.min(visible, 100);
  const capped = truncated || visible > 100;
  return {
    count,
    capped,
    basis: truncated ? 'current-visible-lower-bound' : 'current-visible-unread',
    witness: { kind: 'current-disclosure', at: visit.now().toISOString() },
  };
}

export async function markNoticesSeen(pool: Pool, accountId: string, noticeId: string, at = new Date()): Promise<void> {
  const accountRoute = route(accountId);
  if (routeOf(noticeId) !== accountRoute) throw new RangeError('Unknown notice');
  await withConnection(pool, async (client) => {
    await client.query('BEGIN');
    try {
      const target = await client.query(
        `SELECT notice_id FROM content.notice
         WHERE route=$1 AND recipient_id=$2 AND notice_id=$3
         FOR SHARE`,
        [accountRoute, accountId, noticeId],
      );
      if (target.rowCount !== 1) throw new RangeError('Unknown notice');
      await client.query(
        `INSERT INTO content.notice_seen AS frontier
           (route,account_id,seen_notice_id,seen_created_at,seen_at)
         SELECT route,recipient_id,notice_id,created_at,$4
         FROM content.notice WHERE route=$1 AND recipient_id=$2 AND notice_id=$3
         ON CONFLICT (route,account_id) DO UPDATE
         SET seen_notice_id=EXCLUDED.seen_notice_id,
             seen_created_at=EXCLUDED.seen_created_at,
             seen_at=EXCLUDED.seen_at
         WHERE (frontier.seen_created_at,frontier.seen_notice_id)
             < (EXCLUDED.seen_created_at,EXCLUDED.seen_notice_id)`,
        [accountRoute, accountId, noticeId, at],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
}

/** Exact one-item acknowledgement, independent from the monotonic bulk frontier. */
export async function acknowledgeNotice(
  pool: Pool,
  accountId: string,
  noticeId: string,
  at = new Date(),
): Promise<void> {
  const accountRoute = route(accountId);
  if (routeOf(noticeId) !== accountRoute) throw new RangeError('Unknown notice');
  await withConnection(pool, async (client) => {
    await client.query('BEGIN');
    try {
      const target = await client.query(
        `SELECT notice_id FROM content.notice
         WHERE route=$1 AND recipient_id=$2 AND notice_id=$3
         FOR SHARE`,
        [accountRoute, accountId, noticeId],
      );
      if (target.rowCount !== 1) throw new RangeError('Unknown notice');
      await client.query(
        `INSERT INTO content.notice_ack(route,account_id,notice_id,acknowledged_at)
         VALUES($1,$2,$3,$4)
         ON CONFLICT(route,account_id,notice_id) DO NOTHING`,
        [accountRoute, accountId, noticeId, at],
      );
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
}
