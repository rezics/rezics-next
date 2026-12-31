import type { Pool } from 'pg';
import { memoizedValue } from '../memoized.ts';
import { readAccount, accessCheck } from './access-port.ts';
import type { Access, AccessClient, Actor } from '../request/access.ts';
import { IdempotencyConflictError } from '../command/command.ts';
import { encodeReceiptKey, receiptKeyCandidates, receiptKeysFor } from '../command/receipt-key.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { pg } from '../database/pg-fragment.ts';
import lockAcknowledgement from './lock-notice-acknowledgement.sql';
import recordAcknowledgement from './acknowledge-notice.sql';
import boundWaits from './bound-notice-seen-waits.sql';
import lockFrontier from './lock-notice-frontier.sql';
import advanceFrontier from './advance-notice-frontier.sql';
import readSeenCommand from './read-notice-seen-command.sql';
import recordSeenCommand from './record-notice-seen-command.sql';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeListCursor, encodeListCursor } from '../tokens/list-cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { withNoticeInboxReadConnection } from './notice-inbox-read-connection.ts';
import { lockNoticeRecipient, withWritableNoticeRoute, type GeoNoticeDisclosure } from './notices.ts';
import {
  discloseNoticeCandidates,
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
export type InboxKindFilter = Extract<
  NoticeCandidate['kind'],
  'reply' | 'mention' | 'thread_watch' | 'moderation_decision' | 'answer_change' | 'status_change' | 'discussion_view'
>;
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

function inboxFragments() {
  return memoizedValue(inboxFragments, buildInboxFragments);
}

function buildInboxFragments() {
  // Literal predicates keep the partial recipient indexes usable with generic plans.
  const kindPredicates: Record<InboxKindFilter, ReturnType<typeof pg>> = {
    reply: pg`AND n.kind='reply'`,
    mention: pg`AND n.kind='mention'`,
    thread_watch: pg`AND n.kind='thread_watch'`,
    answer_change: pg`AND n.kind='answer_change'`,
    status_change: pg`AND n.kind='status_change'`,
    discussion_view: pg`AND n.kind='discussion_view'`,
    moderation_decision: pg`AND n.kind='moderation_decision'`,
  };

  const noticeColumns = pg`n.notice_id, n.kind, n.created_at, n.created_at::text AS created_at_key,
    n.source_id, n.actor_id, n.thread_id, n.post_id, n.decision_id, n.report_id, n.geo_context`;

  const noticeWithReadState = pg`SELECT ${noticeColumns},
    n.acknowledged_at IS NULL AND (s.seen_notice_id IS NULL OR
      (n.created_at,n.notice_id) > (s.seen_created_at,s.seen_notice_id)) AS unread
  FROM content.notice AS n
  LEFT JOIN content.notice_seen AS s ON s.route=n.route AND s.account_id=n.recipient_id`;
  return { kindPredicates, noticeColumns, noticeWithReadState };
}

// The arms are exclusive. A saved frontier is a strict lower index bound at full
// PostgreSQL precision, including when retention has removed the marked notice.
function unreadRange(
  accountRoute: number,
  accountId: string,
  request: 'summary' | { filter: ReturnType<typeof pg>; limit: number },
) {
  const { noticeColumns } = inboxFragments();
  const home = pg`${accountRoute}`;
  const recipient = pg`${accountId}`;
  const order = request === 'summary' ? pg`created_at,notice_id` : pg`created_at DESC,notice_id DESC`;
  const filter = request === 'summary' ? pg`` : request.filter;
  const limit = request === 'summary' ? SUMMARY_CANDIDATE_LIMIT + 1 : request.limit;
  const candidates = pg`SELECT ${noticeColumns}, true AS unread
    FROM content.notice AS n
    WHERE n.route=${home} AND n.recipient_id=${recipient} AND n.acknowledged_at IS NULL ${filter}`;
  const bound = pg`ORDER BY ${order} LIMIT ${limit}`;
  return pg`WITH frontier AS MATERIALIZED (
      SELECT seen_created_at,seen_notice_id FROM content.notice_seen WHERE route=${home} AND account_id=${recipient}
    )
    SELECT notices.* FROM (
      (${candidates} AND NOT EXISTS (SELECT 1 FROM frontier) ${bound})
      UNION ALL
      SELECT tail.* FROM frontier f CROSS JOIN LATERAL (
        ${candidates} AND (n.created_at,n.notice_id) > (f.seen_created_at,f.seen_notice_id) ${bound}
      ) tail
    ) notices ORDER BY ${order}`.compile();
}

// A change has an extra pair of exact selection and policy reads. Continue before the next
// such candidate, leaving it unconsumed even on an otherwise empty page.
function disclosurePrefix(rows: NoticeCandidate[]) {
  let changes = 0;
  const end = rows.findIndex((row) => (row.kind === 'answer_change' || row.kind === 'status_change') && ++changes > 12);
  return end === -1 ? rows : rows.slice(0, end);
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
  const { kindPredicates, noticeWithReadState } = inboxFragments();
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
    const seek =
      after === null ? pg`` : pg`AND (n.created_at,n.notice_id) < (${after[0]}::timestamptz,${after[1]}::uuid)`;
    const page = pg`${kind === undefined ? pg`` : kindPredicates[kind]} ${seek}`;
    const query =
      selection === 'unread'
        ? unreadRange(accountRoute, accountId, { filter: page, limit: candidateLimit })
        : pg`${noticeWithReadState}
           WHERE n.route=${accountRoute} AND n.recipient_id=${accountId} ${page}
           ORDER BY n.created_at DESC,n.notice_id DESC LIMIT ${candidateLimit}`.compile();
    const result = await client.query(query);
    return result.rows as NoticeCandidate[];
  });

  const candidates = disclosurePrefix(rows);
  const projections = await discloseNoticeCandidates(dependenciesForDisclosure(visit), accountId, candidates, {
    actorLimit: input.limit,
  });
  const items: InboxItem[] = [];
  let lastScanned: NoticeCandidate | undefined;
  let scanned = 0;
  for (const row of candidates) {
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
  const { noticeWithReadState } = inboxFragments();
  const rows = await withNoticeInboxReadConnection(visit.pool, visit.deadline, async (client) => {
    const result = await client.query(
      pg`${noticeWithReadState}
       WHERE n.route=${accountRoute} AND n.recipient_id=${accountId} AND n.notice_id=${noticeId}
       LIMIT 1`.compile(),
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
        name: 'content_unread_frontier_v3',
        ...unreadRange(accountRoute, accountId, 'summary'),
      });
      return result.rows as NoticeCandidate[];
    },
    { repeatableRead: true },
  );
  const candidates = disclosurePrefix(rows.slice(0, SUMMARY_CANDIDATE_LIMIT));
  const truncated = rows.length > candidates.length;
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

type SeenCommand = Readonly<{ idempotencyKey: string; deadline: number; at: Date }>;

export function markNoticesSeen(pool: Pool, accountId: string, noticeId: string, command: SeenCommand) {
  return recordSeen(pool, accountId, noticeId, 'notifications.mark_seen', command);
}

/** Exact one-item acknowledgement, independent from the monotonic bulk frontier. */
export function acknowledgeNotice(pool: Pool, accountId: string, noticeId: string, command: SeenCommand) {
  return recordSeen(pool, accountId, noticeId, 'notifications.mark_one_seen', command);
}

async function recordSeen(
  pool: Pool,
  accountId: string,
  noticeId: string,
  operation: 'notifications.mark_seen' | 'notifications.mark_one_seen',
  command: SeenCommand,
): Promise<void> {
  const accountRoute = route(accountId);
  if (routeOf(noticeId) !== accountRoute) throw new RangeError('Unknown notice');
  const single = operation === 'notifications.mark_one_seen';
  const principal = { kind: 'account' as const, id: accountId };
  const keys = receiptKeysFor(pool);
  const receipt = encodeReceiptKey(keys, operation, principal, command.idempotencyKey);
  // This owner stores only keyed tokens, including on the first deployment.
  const candidates = receiptKeyCandidates(keys, operation, principal, command.idempotencyKey).filter(
    (key) => key !== command.idempotencyKey,
  );
  await withWritableNoticeRoute(
    pool,
    accountRoute,
    async (client) => {
      await nativeSourceQuery(client, boundWaits, {
        timeout_ms: Math.max(1, Math.min(2_147_483_647, Math.ceil(command.deadline - Date.now()))),
      });
      await lockNoticeRecipient(client, accountId);
      const key = { route: accountRoute, recipient_id: accountId, notice_id: noticeId };
      // Verify ownership and retention on every attempt, including exact retries.
      const target = await nativeSourceQuery(client, single ? lockAcknowledgement : lockFrontier, key);
      if (!target) throw new RangeError('Unknown notice');
      const owner = { route: accountRoute, account_id: accountId, operation };
      const prior = await nativeSourceQuery(client, readSeenCommand, { ...owner, receipt_keys: candidates });
      if (prior) {
        if (prior.notice_id !== target.notice_id) throw new IdempotencyConflictError(partitionOf(accountRoute));
        return;
      }

      // Bind even a new key for an already acknowledged item or an older frontier.
      const position = { notice_id: target.notice_id, created_at: target.created_at! };
      await nativeSourceQuery(client, recordSeenCommand, { ...owner, ...position, receipt_key: receipt });
      if (!single) {
        await nativeSourceQuery(client, advanceFrontier, {
          route: accountRoute,
          account_id: accountId,
          ...position,
          seen_at: command.at.toISOString(),
        });
      } else if (target.pending) {
        const recorded = await client.query(
          recordAcknowledgement.sql,
          nativeQueryValues(recordAcknowledgement, { ...key, acknowledged_at: command.at.toISOString() }),
        );
        if (recorded.rowCount !== 1) throw new RangeError('Unknown notice');
      }
    },
    command.deadline,
  );
}
