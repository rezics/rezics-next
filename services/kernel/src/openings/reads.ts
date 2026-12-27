import {
  OPENING_REQUEST_LIMIT,
  isOpeningQuery,
  type OpeningAttempt,
  type OpeningDetail,
  type OpeningPage,
  type OpeningQuery,
} from '@rezics/openings';
import { authoritativeTimeValue, mintReadTime } from '../command/command.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { withBoundedReadOnlyTransaction, partitionReadClient } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient, AccountActor } from '../request/access.ts';
import { seal, unseal } from '../tokens/seal.ts';
import { card, publicWindow } from './projection.ts';
import { management, participation, planning } from './planning.ts';
import { readStanding } from './standing/index.ts';
import { readNotices } from './notices/index.ts';
import {
  activeAccounts,
  cohort,
  current,
  full,
  hasOwner,
  invalid,
  missing,
  own,
  publicIds,
  requireReader,
  venue,
  type OpeningConfig,
  type StoredVenue,
  type Venue,
} from './store.ts';
import listSql from './list.sql';
import historySql from './history.sql';
import roundSql from './history-round.sql';
import membershipSql from './membership.sql';

type Listed = StoredVenue & {
  requested: boolean;
  booked: boolean;
  unanswered: boolean;
  pending: boolean;
  expires: number | null;
};
type History = {
  round_id: string;
  status: OpeningAttempt['status'];
  snapshot: OpeningAttempt;
  resolved_at: number | null;
  activity_id: string | null;
  seats: number | null;
  unit_price: number | null;
};

async function detail(db: AccessClient, head: Venue, accountId: string, now: number): Promise<OpeningDetail> {
  const owner = head.owner_id === accountId;
  const mine = await own(db, head.id, accountId);
  const round = head.current_round;
  const roster = owner || (mine && !mine.booking && !mine.invited && round?.windowId);
  const rows = roster ? await cohort(db, head.id) : mine ? [mine] : [];
  const state = await planning(db, head, rows, now);
  return {
    ...card(head, accountId, !!mine && !mine.booking, !!mine?.booking),
    description: head.definition.description,
    full: roster
      ? rows.filter((row) => current(row, now)).length >= OPENING_REQUEST_LIMIT
      : await full(db, head.id, now),
    windows: state.definition.windows.map(publicWindow),
    ...(round
      ? {
          round: {
            roundId: round.roundId,
            deadline: round.deadline,
            ...(round.automatic ? { automatic: true } : {}),
            ...(round.windowId && round.activityIds
              ? { windowId: round.windowId, activityIds: round.activityIds }
              : {}),
          },
        }
      : {}),
    ...(mine ? { mine: participation(head, state, mine) } : {}),
    ...(owner && !head.retired ? { organizer: management(head, state) } : {}),
  };
}

async function page(
  db: AccessClient,
  account_id: string,
  query: OpeningQuery,
  after: string,
  next: (id: string) => string,
  now: number,
): Promise<OpeningPage> {
  const { id, view = 'directory' } = query;
  if (view === 'notices') return readNotices(db, account_id, after, next, now);
  if (id) {
    const head = await venue(db, id);
    const owner = head.owner_id === account_id;
    if (head.retired && !owner) {
      const membership = await db.query<{ member: boolean }>(
        membershipSql.sql,
        nativeQueryValues(membershipSql, { id, account_id }),
      );
      if (!membership.rows[0]?.member) missing();
    }
    if (view !== 'history') return { items: [], nextCursor: null, detail: await detail(db, head, account_id, now) };
    const { rows } = query.roundId
      ? await db.query<History>(roundSql.sql, nativeQueryValues(roundSql, { id, account_id, round_id: query.roundId }))
      : await db.query<History>(historySql.sql, nativeQueryValues(historySql, { id, account_id, after }));
    if (query.roundId && !rows.length) missing();
    const history = rows.slice(0, 20).map((row) => {
      const { plan, ...terms } = row.snapshot;
      return {
        ...terms,
        status: row.status,
        ...(owner && plan ? { plan } : {}),
        ...(row.resolved_at !== null ? { resolvedAt: row.resolved_at } : {}),
        ...(row.activity_id && row.seats && row.unit_price !== null
          ? { mine: { activityId: row.activity_id, seats: row.seats, unitPrice: row.unit_price } }
          : {}),
      };
    });
    return {
      items: [],
      history,
      detail: await detail(db, head, account_id, now),
      nextCursor: rows.length > 20 ? next(rows[19]!.round_id) : null,
    };
  }
  const { rows } = await db.query<Listed>(
    listSql.sql,
    nativeQueryValues(listSql, { account_id, view, after, subject: query.subjectId ?? null }),
  );
  const selected = rows.slice(0, 20);
  const live = await activeAccounts(
    db,
    selected.map((row) => row.owner_id),
  );
  const items = selected.flatMap((row) => {
    if (!hasOwner(row) || !live.has(row.owner_id) || (view === 'directory' && (!row.listed || row.retired))) return [];
    if (view === 'inbox' && !row.booked) {
      const round = row.current_round;
      if (
        !row.requested ||
        !round ||
        round.deadline <= now ||
        (row.expires !== null && row.expires <= now) ||
        !(round.windowId ? row.pending : row.unanswered)
      )
        return [];
    }
    return [card(row, account_id, row.requested, row.booked)];
  });
  return { items, nextCursor: rows.length > 20 ? next(rows[19]!.id) : null };
}

export async function readOpenings(
  config: OpeningConfig,
  actor: AccountActor,
  query: OpeningQuery,
  deadline: number,
): Promise<OpeningPage> {
  requireReader(actor);
  if (!isOpeningQuery(query)) invalid();
  if (query.view === 'standing') return readStanding(config, actor, query, deadline);
  const { accountId } = actor;
  const scope = JSON.stringify([
    'opening.v1',
    accountId,
    query.view ?? 'directory',
    query.id ?? null,
    query.subjectId ?? null,
  ]);
  const after = query.cursor ? unseal(config.tokens, scope, query.cursor) : 'ffffffff-ffff-ffff-ffff-ffffffffffff';
  if (typeof after !== 'string') throw new ProblemError('invalid_cursor');
  const result = await withBoundedReadOnlyTransaction(config.pool, deadline, async (db) => {
    await partitionReadClient(db, 0);
    if (!(await activeAccounts(db, [accountId])).has(accountId)) throw new ProblemError('forbidden');
    const now = Date.parse(authoritativeTimeValue(await mintReadTime(db, config.clock)));
    return page(db, accountId, query, after, (id) => seal(config.tokens, scope, id), now);
  });
  // Subject authority owns a separate read. Never open its connection while
  // holding the venue snapshot, and never authorize a historical link by age.
  const activities = [
    ...result.items.flatMap((item) => item.activities),
    ...(result.detail?.activities ?? []),
    ...(result.detail?.organizer?.definition.activities ?? []),
    ...(result.history ?? []).flatMap((item) => item.activities),
  ];
  const ids = activities.flatMap((a) => (a.subjectId ? [a.subjectId] : []));
  // A whole raw page can lose its owners while later listings remain visible.
  if (query.subjectId) ids.push(query.subjectId);
  const visible = await publicIds(config, ids, deadline);
  for (const activity of activities) {
    if (activity.subjectId && !visible.has(activity.subjectId)) delete activity.subjectId;
  }
  if (query.subjectId && !visible.has(query.subjectId)) return { items: [], nextCursor: null };
  return result;
}
