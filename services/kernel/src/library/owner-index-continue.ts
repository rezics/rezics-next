import type { PoolClient } from 'pg';
import { hasLiveOperationalTransaction, type OperationalTransaction } from '../command/operational.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';

type Client = Pick<PoolClient, 'query'>;
/** Exact native SQL text; never round-trip this seek key through Date. */
export type OwnerActivitySeek = Readonly<{ lastActivityAt: string; subjectId: string }>;

/** Proactive bounded backfill within the existing owner's operational fence. */
export async function stepOwnerChronology(tx: OperationalTransaction, accountId: string): Promise<void> {
  if (!hasLiveOperationalTransaction(tx)) throw new TypeError('Owner chronology needs a live operational transaction');
  const route = routeOf(accountId);
  if (route === null) throw new TypeError('Invalid owner account');
  const key = [route, accountId];
  const control = (
    await tx.query<{ ready: boolean; after: string | null }>(
      `SELECT chronology_ready AS ready,activity_after_subject AS after FROM library.owner_index_control
      WHERE route=$1 AND account_id=$2 AND phase='ready' FOR UPDATE`,
      key,
    )
  ).rows[0];
  if (!control || control.ready) return;
  const rows = (
    await tx.query<{ subject: string }>(
      `SELECT subject_id AS subject FROM library.owner_member_index
      WHERE route=$1 AND account_id=$2 AND activity_unknown
        AND subject_id>COALESCE($3::uuid,'00000000-0000-0000-0000-000000000000')
      ORDER BY subject_id LIMIT 100`,
      [...key, control.after],
    )
  ).rows;
  // These are at most 100 indexed point computations, including unchanged rows.
  await tx.query(`SELECT library.refresh_owner_activity($1,$2,s) FROM unnest($3::uuid[]) s`, [
    ...key,
    rows.map((row) => row.subject),
  ]);
  await tx.query(
    `UPDATE library.owner_index_control SET chronology_ready=$3,activity_after_subject=$4
      WHERE route=$1 AND account_id=$2`,
    [...key, rows.length < 100, rows.length < 100 ? null : rows.at(-1)!.subject],
  );
}

/** Finish only pending keys. Never fan out from a role or release to every retained entry on a save. */
export async function settleContinueCandidates(tx: OperationalTransaction, accountId: string) {
  if (!hasLiveOperationalTransaction(tx)) throw new TypeError('Continue preparation needs the owner transaction');
  await tx.query(
    `WITH pending AS MATERIALIZED (
       SELECT subject_id FROM library.owner_member_index
       WHERE route=$1 AND account_id=$2 AND continue_candidate IS NULL
         AND NOT EXISTS (SELECT 1 FROM library.owner_index_pin WHERE route=$1 AND account_id=$2
           AND (NOT meaning_ready OR continue_roles IS NULL))
       ORDER BY subject_id LIMIT 100
     )
     SELECT library.refresh_owner_activity($1,$2,subject_id) FROM pending`,
    [routeOf(accountId), accountId],
  );
}

// Each ordered index has two disjoint seeks. Avoid walking a large equal-time prefix on a deep page.
// A terminal's latest disclosed activity may come from an inactive alias or the terminal itself.
function activityRange(lane: number, source: string, time: string, subject: string) {
  const select = `SELECT ${lane} AS lane, ${subject} AS "subjectId",
    to_char(${time} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "lastActivityAt"
    FROM ${source} AND ${time} IS NOT NULL`;
  const order = `ORDER BY ${time} DESC,${subject} ASC LIMIT $7`;
  return `(${select} AND ${time}=$3::timestamptz AND ${subject}>$4::uuid ${order})
    UNION ALL (${select} AND ${time}<COALESCE($3::timestamptz,'infinity'::timestamptz) ${order})`;
}

const owner = 'library.owner_member_index WHERE route=$1 AND account_id=$2 AND continue_candidate';
const aliases = 'library.canonical_source_reference WHERE route=$1 AND collection_id=$5 AND generation=$6';
const activityPrefix = [
  activityRange(0, owner, 'activity_at', 'subject_id'),
  activityRange(1, aliases, 'continue_original_at', 'canonical_subject_id'),
  activityRange(2, aliases, 'continue_terminal_at', 'canonical_subject_id'),
].join(' UNION ALL ');

export function activityOrder(a: OwnerActivitySeek, b: OwnerActivitySeek) {
  if (a.lastActivityAt !== b.lastActivityAt) return a.lastActivityAt > b.lastActivityAt ? -1 : 1;
  return a.subjectId === b.subjectId ? 0 : a.subjectId < b.subjectId ? -1 : 1;
}

/** A duplicate support is not a missing row. A full arm certifies only through its last distinct pair. */
export function mergeContinuePrefix(rows: readonly (OwnerActivitySeek & { lane: number })[], limit: number) {
  const counts = [0, 0, 0];
  const candidates: OwnerActivitySeek[] = [];
  let exhausted = true;
  for (const row of [...rows].sort(activityOrder)) {
    const previous = candidates.at(-1);
    if (!previous || activityOrder(previous, row) !== 0)
      candidates.push({ lastActivityAt: row.lastActivityAt, subjectId: row.subjectId });
    const count = (counts[row.lane] ?? 0) + 1;
    counts[row.lane] = count;
    if (candidates.length === limit || count === limit) {
      exhausted = false;
      break;
    }
  }
  return { candidates, exhausted };
}

/** Candidate addresses never establish eligibility, activity, membership or permission. */
export async function readContinueCandidatePrefix(
  client: Client,
  accountId: string,
  collectionId: string,
  generation: string,
  after: OwnerActivitySeek | null,
  limit: number,
) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new RangeError('Owner activity limit must be 1..100');
  const route = routeOf(accountId);
  if (route === null || routeOf(collectionId) !== route) throw new TypeError('Invalid owner account');
  const key = [route, accountId];
  const control = await client.query(
    `SELECT 1 FROM library.owner_index_control
      WHERE route=$1 AND account_id=$2 AND chronology_ready AND phase='ready'
        AND NOT EXISTS (SELECT 1 FROM library.owner_member_index
          WHERE route=$1 AND account_id=$2 AND activity_unknown)
        AND NOT EXISTS (SELECT 1 FROM library.owner_member_index
          WHERE route=$1 AND account_id=$2 AND continue_candidate IS NULL)`,
    key,
  );
  if (!control.rows.length) throw new ProblemError('semantic_not_ready');
  const result = await client.query<OwnerActivitySeek & { lane: number }>(activityPrefix, [
    ...key,
    after?.lastActivityAt ?? null,
    after?.subjectId ?? null,
    collectionId,
    generation,
    limit,
  ]);
  return mergeContinuePrefix(result.rows, limit);
}
