import { createHmac } from 'node:crypto';
import type { Pool } from 'pg';
import { memoizedValue } from '../memoized.ts';
import { AccessUnavailableError, classifyUnavailability } from '../access/unavailable.ts';
import { withConnection } from '../database/pool.ts';
import type { Effect } from '../events/effects.ts';
import type { AccessClient } from '../request/access.ts';
import { deadlineClient } from './access-port.ts';
import { moderationReadSnapshot } from './moderation-read-connection.ts';
import { withWritableNoticeRoute } from './notices.ts';
import { PUBLICATION_FREQUENCY_THRESHOLD, PUBLICATION_FREQUENCY_WINDOW_SECONDS } from './publication-frequency.ts';
import { reservePublicationShadowWrite } from './publication-frequency-shadow-erasure.ts';
import {
  PUBLICATION_EVENT,
  publicationFrequencyActorKey,
  readCurrentPublicationSource,
  readPublicationSource,
} from './publication-frequency-source.ts';

const GRACE = 120_000_000n;
const BACKLOG = 900_000_000n;
const GROUP_PAGE = 16;
const ENDPOINT_PAGE = 16;
const DEADLINE_MS = 30_000;
const RETRY_INTERVAL = 30_000_000n;
export const PUBLICATION_SHADOW_OBSERVATION_LIMIT = 64;

type ShadowClock = Readonly<{ now?: () => string }>;
type ShadowOptions = ShadowClock & Readonly<{ observationLimit?: number }>;
type Key = Readonly<{ boardRoute: number; boardId: string; actorKey: Buffer }>;
type Source = NonNullable<Awaited<ReturnType<typeof readPublicationSource>>>;
type Observation = Omit<Source, 'actorId'> & Readonly<{ time: bigint }>;
type Group = Readonly<{
  settled_at: string | null;
  gap_from: string | null;
  gap_until: string | null;
  blocked_until: string | null;
}>;
type Gap = Readonly<{ from: bigint; until: bigint }>;
type CoverageReason = 'late' | 'future' | 'overflow' | 'backlog';
type Outcome = { state: 'signal'; anchor: Observation } | { state: 'incomplete' | 'no_signal' };

function actorKey(routeKey: Uint8Array, boardId: string, accountId: string) {
  return createHmac('sha256', routeKey)
    .update('content.publication-frequency.shadow.actor.v1\0')
    .update(boardId)
    .update(accountId)
    .digest();
}

function keyParams(key: Key) {
  return [key.boardRoute, key.boardId, key.actorKey] as const;
}

function min(a: bigint, b: bigint) {
  return a < b ? a : b;
}

function max(a: bigint, b: bigint) {
  return a > b ? a : b;
}

function floor(time: bigint, unit: bigint) {
  return time >= 0n ? time / unit : (time - unit + 1n) / unit;
}

// PostgreSQL supplies epoch microseconds. Preserve the last three digits that Date cannot represent.
function timestamp(time: bigint) {
  const millis = floor(time, 1_000n);
  const remainder = (time - millis * 1_000n).toString().padStart(3, '0');
  return new Date(Number(millis)).toISOString().replace('Z', remainder + 'Z');
}

function windowMicros() {
  return memoizedValue(windowMicros, () => BigInt(PUBLICATION_FREQUENCY_WINDOW_SECONDS) * 1_000_000n);
}

function minute(time: bigint) {
  const duration = windowMicros();
  return floor(time, duration) * duration;
}

function appendGap(gap: Gap | null, time: bigint): Gap {
  const until = time + windowMicros();
  return gap ? { from: min(gap.from, time), until: max(gap.until, until) } : { from: time, until };
}

function readGap(group: Group): Gap | null {
  return group.gap_from === null || group.gap_until === null
    ? null
    : { from: BigInt(group.gap_from), until: BigInt(group.gap_until) };
}

async function lockGroup(client: AccessClient, key: Key, createUntil?: string, dueAt?: string): Promise<Group | null> {
  if (createUntil)
    await client.query(
      `INSERT INTO content.publication_frequency_shadow_group(route,board_id,actor_key,expires_at)
       SELECT $1,$2,$3,clock_timestamp()+interval '15 minutes'
       WHERE $4::timestamptz > clock_timestamp() ON CONFLICT DO NOTHING`,
      [...keyParams(key), createUntil],
    );
  const { rows } = await client.query<Group>(
    `SELECT (extract(epoch FROM settled_at)*1000000)::bigint::text AS settled_at,
            (extract(epoch FROM gap_from)*1000000)::bigint::text AS gap_from,
            (extract(epoch FROM gap_until)*1000000)::bigint::text AS gap_until,
            blocked_until::text
     FROM content.publication_frequency_shadow_group
     WHERE route=$1 AND board_id=$2 AND actor_key=$3
       AND ($4::timestamptz IS NULL OR due_at=$4) FOR UPDATE`,
    [...keyParams(key), dueAt ?? null],
  );
  return rows[0] ?? null;
}

async function coverage(client: AccessClient, key: Key, reason: CoverageReason, now: bigint) {
  await client.query(
    `INSERT INTO content.publication_frequency_shadow_coverage AS c (route,bucket,reason,count)
     VALUES ($1,date_trunc('hour',$2::timestamptz AT TIME ZONE 'UTC') AT TIME ZONE 'UTC',$3,1)
     ON CONFLICT (route,bucket,reason) DO UPDATE SET count=least(c.count,2147483646)+1`,
    [key.boardRoute, timestamp(now), reason],
  );
}

async function clockAfterLock(client: AccessClient, options: ShadowClock, writeUntil?: string, occurredAt?: string) {
  const { rows } = await client.query<{ now_us: string; source_us: string | null; permitted: boolean }>(
    `SELECT (extract(epoch FROM coalesce($1::timestamptz,clock_timestamp()))*1000000)::bigint::text AS now_us,
            (extract(epoch FROM $2::timestamptz)*1000000)::bigint::text AS source_us,
            $3::timestamptz > clock_timestamp() AS permitted`,
    [options.now?.() ?? null, occurredAt ?? null, writeUntil ?? '-infinity'],
  );
  const row = rows[0]!;
  if (writeUntil && !row.permitted) throw new AccessUnavailableError('deadline');
  return { now: BigInt(row.now_us), time: row.source_us === null ? null : BigInt(row.source_us) };
}

async function verifyPermit(client: AccessClient, writeUntil: string) {
  const {
    rows: [row],
  } = await client.query<{ permitted: boolean }>('SELECT $1::timestamptz > clock_timestamp() AS permitted', [
    writeUntil,
  ]);
  if (!row?.permitted) throw new AccessUnavailableError('deadline');
}

async function reserve(pool: Pool, key: Key, accountId: string, basis: string, deadline: number) {
  const permit = await reservePublicationShadowWrite(pool, { ...key, accountId, basis }, deadline);
  if (
    permit &&
    (permit.accountId !== accountId ||
      permit.boardRoute !== key.boardRoute ||
      permit.boardId !== key.boardId ||
      !permit.actorKey.equals(key.actorKey) ||
      permit.basis !== basis)
  )
    throw new Error('Publication shadow permit scope mismatch');
  return permit;
}

async function storeObservation(
  client: AccessClient,
  key: Key,
  source: Source,
  group: Group,
  now: bigint,
  time: bigint,
  limit: number,
) {
  if (time > now) return coverage(client, key, 'future', now);
  if (time <= now - GRACE || (group.settled_at !== null && time <= BigInt(group.settled_at)))
    return coverage(client, key, 'late', now);

  const { rows } = await client.query<{ duplicate: boolean; count: number }>(
    `SELECT EXISTS (
       SELECT 1 FROM content.publication_frequency_shadow_observation
       WHERE route=$1 AND board_id=$2 AND actor_key=$3 AND post_id=$4
     ) AS duplicate, (
       SELECT count(*)::integer FROM content.publication_frequency_shadow_observation
       WHERE route=$1 AND board_id=$2 AND actor_key=$3
     ) AS count`,
    [...keyParams(key), source.postId],
  );
  if (rows[0]!.duplicate) return;
  let gap = readGap(group);
  if (rows[0]!.count >= limit) {
    gap = appendGap(gap, time);
    await coverage(client, key, 'overflow', now);
  } else {
    await client.query(
      `INSERT INTO content.publication_frequency_shadow_observation
       (route,board_id,actor_key,post_id,thread_id,revision_id,event_id,source_epoch,source_position,recorded_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        ...keyParams(key),
        source.postId,
        source.threadId,
        source.revisionId,
        source.eventId,
        source.sourceEpoch,
        source.sourcePosition,
        source.occurredAt,
      ],
    );
  }
  await client.query(
    `UPDATE content.publication_frequency_shadow_group
     SET due_at=least(due_at,$4::timestamptz), gap_from=$5, gap_until=$6,
         expires_at=greatest(expires_at,clock_timestamp()+interval '15 minutes')
     WHERE route=$1 AND board_id=$2 AND actor_key=$3`,
    [...keyParams(key), timestamp(time + GRACE), gap && timestamp(gap.from), gap && timestamp(gap.until)],
  );
}

export function createPublicationFrequencyShadowEffect(
  pool: Pool,
  routeKey: Uint8Array,
  options: ShadowOptions = {},
): Effect {
  const limit = options.observationLimit ?? PUBLICATION_SHADOW_OBSERVATION_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > PUBLICATION_SHADOW_OBSERVATION_LIMIT)
    throw new RangeError('Invalid publication shadow observation limit');
  return {
    name: 'content_publication_frequency_shadow',
    types: [PUBLICATION_EVENT],
    async run(event) {
      const deadline = Date.now() + DEADLINE_MS;
      const source = await readPublicationSource(pool, event, deadline);
      if (!source) return;
      const key = {
        boardRoute: source.boardRoute,
        boardId: source.boardId,
        actorKey: actorKey(routeKey, source.boardId, source.actorId),
      };
      const permit = await reserve(pool, key, source.actorId, 'observe:' + source.eventId, deadline);
      if (!permit) return;
      await withWritableNoticeRoute(
        pool,
        key.boardRoute,
        async (client) => {
          const group = await lockGroup(client, key, permit.writeUntil);
          if (!group || group.blocked_until !== null) return;
          const proof = await readCurrentPublicationSource(client, source);
          const { now, time } = await clockAfterLock(client, options, permit.writeUntil, source.occurredAt);
          if (proof?.actorId === source.actorId && time !== null)
            await storeObservation(client, key, source, group, now, time, limit);
          // Revert even an empty newly inserted group if its Account permit expired while waiting.
          await verifyPermit(client, permit.writeUntil);
        },
        deadline,
      );
    },
  };
}

async function observations(client: AccessClient, key: Key): Promise<Observation[]> {
  const { rows } = await client.query<{
    post_id: string;
    thread_id: string;
    revision_id: string;
    event_id: string;
    source_epoch: number;
    source_position: string;
    recorded_at: string;
    recorded_us: string;
  }>(
    `SELECT post_id,thread_id,revision_id,event_id,source_epoch,source_position::text,
       to_char(recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS recorded_at,
       (extract(epoch FROM recorded_at)*1000000)::bigint::text AS recorded_us
     FROM content.publication_frequency_shadow_observation o
     WHERE route=$1 AND board_id=$2 AND actor_key=$3
     ORDER BY o.recorded_at,o.post_id LIMIT $4`,
    [...keyParams(key), PUBLICATION_SHADOW_OBSERVATION_LIMIT + 1],
  );
  if (rows.length > PUBLICATION_SHADOW_OBSERVATION_LIMIT) throw new Error('Publication shadow capacity violated');
  return rows.map((row) => ({
    boardId: key.boardId,
    boardRoute: key.boardRoute,
    postId: row.post_id,
    threadId: row.thread_id,
    revisionId: row.revision_id,
    eventId: row.event_id,
    sourceEpoch: row.source_epoch,
    sourcePosition: row.source_position,
    occurredAt: row.recorded_at,
    time: BigInt(row.recorded_us),
  }));
}

function dueEndpoints(rows: readonly Observation[], gap: Gap | null, settled: bigint | null, watermark: bigint) {
  const duration = windowMicros();
  const times = new Set<bigint>();
  for (const { time } of rows) if (settled === null || time > settled) times.add(time);
  if (gap) {
    const first = settled === null ? gap.from : max(gap.from, settled + 1n);
    if (first < gap.until) {
      times.add(first);
      for (
        let t = minute(first) + duration, count = 0;
        t < gap.until && t <= watermark && count < ENDPOINT_PAGE;
        t += duration, count++
      )
        times.add(t);
    }
  }
  return [...times].sort((a, b) => (a < b ? -1 : 1));
}

async function saveOutcome(client: AccessClient, key: Key, baseline: Buffer, at: bigint, outcome: Outcome) {
  const anchor = outcome.state === 'signal' ? outcome.anchor : null;
  await client.query(
    `INSERT INTO content.publication_frequency_shadow_result AS r
       (route,board_id,actor_key,terminal_minute,state,event_id,post_id,thread_id,revision_id,recorded_at,
        baseline_signal,compared_at,expires_at)
     SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,
       CASE WHEN $4::timestamptz + interval '24 hours 1 minute' > statement_timestamp() THEN EXISTS (
         SELECT 1 FROM content.publication_frequency_window w
         WHERE w.route=$1 AND w.board_id=$2 AND w.actor_key=$11 AND w.starts_at=$4
           AND cardinality(w.post_ids)=$12 AND w.expires_at>statement_timestamp()
       ) END,statement_timestamp(),statement_timestamp()+interval '7 days'
     ON CONFLICT (route,board_id,actor_key,terminal_minute) DO UPDATE SET
       state=EXCLUDED.state,event_id=EXCLUDED.event_id,post_id=EXCLUDED.post_id,
       thread_id=EXCLUDED.thread_id,revision_id=EXCLUDED.revision_id,recorded_at=EXCLUDED.recorded_at,
       baseline_signal=EXCLUDED.baseline_signal,compared_at=EXCLUDED.compared_at,expires_at=EXCLUDED.expires_at
     WHERE r.state='no_signal'`,
    [
      ...keyParams(key),
      timestamp(at),
      outcome.state,
      anchor?.eventId ?? null,
      anchor?.postId ?? null,
      anchor?.threadId ?? null,
      anchor?.revisionId ?? null,
      anchor?.occurredAt ?? null,
      baseline,
      PUBLICATION_FREQUENCY_THRESHOLD,
    ],
  );
}

async function finishGroup(
  client: AccessClient,
  key: Key,
  settled: bigint | null,
  gap: Gap | null,
  due: bigint | null,
  wroteResults: boolean,
) {
  await client.query(
    `UPDATE content.publication_frequency_shadow_group
     SET settled_at=$4,gap_from=$5,gap_until=$6,due_at=$7,
         expires_at=CASE WHEN $8 THEN greatest(expires_at,clock_timestamp()+interval '7 days') ELSE expires_at END
     WHERE route=$1 AND board_id=$2 AND actor_key=$3`,
    [
      ...keyParams(key),
      settled === null ? null : timestamp(settled),
      gap && timestamp(gap.from),
      gap && timestamp(gap.until),
      due === null ? null : timestamp(due),
      wroteResults,
    ],
  );
}

function nextDue(first: bigint | null, second: bigint | null) {
  if (first === null) return second;
  return second === null ? first : min(first, second);
}

async function deleteObservations(client: AccessClient, key: Key, through: bigint) {
  await client.query(
    `DELETE FROM content.publication_frequency_shadow_observation
     WHERE route=$1 AND board_id=$2 AND actor_key=$3 AND recorded_at<=$4`,
    [...keyParams(key), timestamp(through)],
  );
}

async function evaluateEndpoints(
  client: AccessClient,
  endpoints: readonly bigint[],
  retained: readonly Observation[],
  gap: Gap | null,
  accountId: string,
) {
  const duration = windowMicros();
  const checked = new Map<string, boolean>();
  const eligible = async (row: Observation) => {
    const known = checked.get(row.postId);
    if (known !== undefined) return known;
    const current = (await readCurrentPublicationSource(client, row))?.actorId === accountId;
    checked.set(row.postId, current);
    return current;
  };
  const results = new Map<bigint, Outcome>();
  for (const terminal of endpoints) {
    const at = minute(terminal);
    const existing = results.get(at);
    if (existing?.state === 'signal' || existing?.state === 'incomplete') continue;
    if (gap && terminal >= gap.from && terminal < gap.until) {
      results.set(at, { state: 'incomplete' });
      continue;
    }
    const window = retained.filter(({ time }) => time > terminal - duration && time <= terminal);
    let anchor: Observation | undefined;
    let count = 0;
    if (window.length >= PUBLICATION_FREQUENCY_THRESHOLD) {
      for (const observation of window) {
        if (!(await eligible(observation))) continue;
        count++;
        if (observation.time === terminal) anchor ??= observation;
        if (count >= PUBLICATION_FREQUENCY_THRESHOLD && anchor) break;
      }
    }
    results.set(
      at,
      count >= PUBLICATION_FREQUENCY_THRESHOLD && anchor ? { state: 'signal', anchor } : { state: 'no_signal' },
    );
  }
  return results;
}

async function settleGroup(
  client: AccessClient,
  key: Key,
  group: Group,
  now: bigint,
  accountId: string,
  routeKey: Uint8Array,
) {
  const duration = windowMicros();
  const prior = group.settled_at === null ? null : BigInt(group.settled_at);
  let gap = readGap(group);
  const inputs = await observations(client, key);
  const stale = inputs.filter(({ time }) => time <= now - BACKLOG && (prior === null || time + duration > prior));
  if (stale.length > 0) {
    for (const { time } of stale) gap = appendGap(gap, time);
    await coverage(client, key, 'backlog', now);
  }

  const retained = inputs.filter(({ time }) => time > now - BACKLOG);
  const watermark = now - GRACE;
  const due = dueEndpoints(retained, gap, prior, watermark);
  const ready = due.filter((time) => time <= watermark).slice(0, ENDPOINT_PAGE);
  const results = await evaluateEndpoints(client, ready, retained, gap, accountId);
  const baseline = publicationFrequencyActorKey(routeKey, key.boardId, accountId);
  for (const [at, outcome] of results) await saveOutcome(client, key, baseline, at, outcome);

  const pending = due[ready.length];
  const settled = pending !== undefined && pending <= watermark ? ready.at(-1)! : watermark;
  const frontier = prior === null ? settled : max(prior, settled);
  const pruneThrough = max(frontier - duration, now - BACKLOG);
  await deleteObservations(client, key, pruneThrough);
  if (gap && gap.until <= frontier + 1n) gap = null;
  const remaining = retained.filter(({ time }) => time > pruneThrough);
  const next = dueEndpoints(remaining, gap, frontier, watermark)[0];
  const oldest = remaining[0]?.time;
  const expiry = oldest === undefined ? null : oldest + duration + GRACE;
  await finishGroup(
    client,
    key,
    frontier,
    gap,
    nextDue(next === undefined ? null : next + GRACE, expiry),
    results.size > 0,
  );
}

async function expireUnresolved(
  client: AccessClient,
  key: Key,
  group: Group,
  rows: readonly Observation[],
  now: bigint,
  retryAt: bigint | null,
) {
  const duration = windowMicros();
  const cutoff = now - BACKLOG;
  const settled = group.settled_at === null ? null : BigInt(group.settled_at);
  const expired = rows.filter(({ time }) => time <= cutoff);
  let gap = readGap(group);
  for (const { time } of expired) if (settled === null || time + duration > settled) gap = appendGap(gap, time);
  const expiredGap = gap !== null && gap.until <= cutoff;
  if (expired.length > 0 || expiredGap) await coverage(client, key, 'backlog', now);
  if (expired.length > 0) await deleteObservations(client, key, cutoff);

  const next = rows.find(({ time }) => time > cutoff);
  if (expiredGap) gap = null;
  let due = nextDue(next ? next.time + BACKLOG : null, gap ? gap.until + BACKLOG : null);
  if (next && retryAt !== null) due = nextDue(due, retryAt);
  await finishGroup(client, key, settled, gap, due, false);
}

async function retireUnavailable(client: AccessClient, key: Key, group: Group, now: bigint) {
  // Without a current source, expire observations only. A concurrent usable source keeps its existing wake.
  const rows = await observations(client, key);
  for (const row of rows) if (await readCurrentPublicationSource(client, row)) return false;
  await expireUnresolved(client, key, group, rows, now, null);
  return true;
}

async function settleKey(pool: Pool, key: Key, routeKey: Uint8Array, deadline: number, options: ShadowClock) {
  const { value: identity } = await moderationReadSnapshot(pool, key.boardRoute, deadline, async (client) => {
    for (const row of await observations(client, key)) {
      const source = await readCurrentPublicationSource(client, row);
      if (source && key.actorKey.equals(actorKey(routeKey, key.boardId, source.actorId)))
        return { row, accountId: source.actorId };
    }
    return null;
  });
  const permit = identity
    ? await reserve(pool, key, identity.accountId, 'settle:' + identity.row.eventId, deadline)
    : null;
  if (identity && !permit) return false;
  return withWritableNoticeRoute(
    pool,
    key.boardRoute,
    async (client) => {
      const group = await lockGroup(client, key);
      if (!group || group.blocked_until !== null) return true;
      if (!identity || !permit) {
        const { now } = await clockAfterLock(client, options);
        return retireUnavailable(client, key, group, now);
      }
      if ((await readCurrentPublicationSource(client, identity.row))?.actorId !== identity.accountId) return false;
      const { now } = await clockAfterLock(client, options, permit.writeUntil);
      await settleGroup(client, key, group, now, identity.accountId, routeKey);
      await verifyPermit(client, permit.writeUntil);
      return true;
    },
    deadline,
  );
}

async function deferKey(pool: Pool, key: Key, dueAt: string, deadline: number, options: ShadowClock) {
  try {
    await withWritableNoticeRoute(
      pool,
      key.boardRoute,
      async (client) => {
        const group = await lockGroup(client, key, undefined, dueAt);
        if (!group || group.blocked_until !== null) return;
        const { now } = await clockAfterLock(client, options);
        // A Thread's unavailable home cannot prevent the Board from retiring over-age private inputs.
        await expireUnresolved(client, key, group, await observations(client, key), now, now + RETRY_INTERVAL);
      },
      deadline,
    );
  } catch (error) {
    if (!classifyUnavailability(error)) throw error;
  }
}

export async function settlePublicationShadowDuePage(
  pool: Pool,
  routeKey: Uint8Array,
  deadline = Date.now() + DEADLINE_MS,
  options: ShadowClock = {},
) {
  const selected = await withConnection(pool, (connection) =>
    deadlineClient(connection, deadline).query<{ route: number; board_id: string; actor_key: Buffer; due_at: string }>(
      `SELECT g.route,g.board_id,g.actor_key,g.due_at::text
       FROM content.publication_frequency_shadow_group g
       JOIN core.partition p ON p.partition_no=(g.route >> 4) AND p.write_state='active'
       WHERE g.due_at<=coalesce($1::timestamptz,statement_timestamp()) AND g.blocked_until IS NULL
       ORDER BY g.due_at,g.route,g.board_id,g.actor_key LIMIT $2`,
      [options.now?.() ?? null, GROUP_PAGE],
    ),
  );
  let processed = 0;
  for (const row of selected.rows) {
    if (Date.now() >= deadline - 1_000) break;
    const key = { boardRoute: row.route, boardId: row.board_id, actorKey: row.actor_key };
    try {
      if (await settleKey(pool, key, routeKey, deadline, options)) {
        processed++;
        continue;
      }
    } catch (error) {
      if (!classifyUnavailability(error)) throw error;
    }
    if (Date.now() < deadline - 1_000) await deferKey(pool, key, row.due_at, deadline, options);
  }
  return processed;
}
