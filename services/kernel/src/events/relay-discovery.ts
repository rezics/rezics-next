import type { Pool, PoolClient } from 'pg';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { discardConnection, withConnection } from '../database/pool.ts';
import readCut from './read-relay-cut.sql';
import scanChanged from './scan-changed-partitions.sql';
import scanAll from './scan-partitions.sql';
import upsertLag from './upsert-consumer-lag.sql';

type Home = { partition_no: number; position: string | bigint; oldest_pending_at: string | Date | null };
type Found = Map<string, readonly Home[]>;
type Cut = { snapshot: string; revision: string | null };
type Previous = Cut & { pending: number[] };
type Subscription = { consumer: string; previous?: Previous };
// Preserve PostgreSQL's microseconds across the read and the conditional write.
type LagSample = { observed_at: string; expected_at: string | null };
type Observation = LagSample & { homes: readonly Home[]; cut: Cut; due: boolean };
type Scan = Map<string, Observation>;
const POINT_LIMIT = 128;
const MAX_CONSUMERS = 16;

async function fullScan(client: PoolClient, consumers: readonly string[], result: Scan) {
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  try {
    const {
      rows: [sample],
    } = await client.query<Cut & { observed_at: string; expected_ats: (string | null)[] }>(
      readCut.sql,
      nativeQueryValues(readCut, { consumers: [...consumers] }),
    );
    const { snapshot, revision, observed_at, expected_ats } = sample!;
    const cut = { snapshot, revision };
    for (const [index, consumer] of consumers.entries()) {
      const homes = await scanAll.run(client, { consumer });
      result.set(consumer, { homes, cut, due: true, observed_at, expected_at: expected_ats[index] ?? null });
    }
    await client.query('COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      discardConnection(
        client,
        rollbackError instanceof Error ? rollbackError : new Error('Relay discovery rollback failed'),
      );
    }
    throw error;
  }
}

async function discover(pool: Pool, subscriptions: Subscription[]) {
  return withConnection(pool, async (client) => {
    const found: Scan = new Map();
    const warm = new Map<string, Previous>();
    for (const { consumer, previous } of subscriptions)
      if (previous?.revision && previous.pending.length <= POINT_LIMIT) warm.set(consumer, previous);
    // The prior snapshot can include a still-running transaction whose XID
    // precedes xmax. Check both sets in the same statement as every cursor.
    if (warm.size > 0) {
      const requests = [...warm].map(([consumer, { snapshot, revision, pending }]) => ({
        consumer,
        prior: snapshot,
        revision,
        pending,
      }));
      const { rows } = await client.query<
        LagSample & {
          consumer: string;
          snapshot: string;
          positions: [number, string][];
          oldest: Date | string | null;
          due: boolean;
        }
      >({
        name: 'events_discover_changes_v2',
        text: scanChanged.sql,
        values: [JSON.stringify(requests), POINT_LIMIT],
      });
      for (const { consumer, snapshot, positions, oldest, due, observed_at, expected_at } of rows) {
        const homes = positions.map(([partition_no, position]) => ({
          partition_no,
          position,
          oldest_pending_at: oldest,
        }));
        const cut = { snapshot, revision: warm.get(consumer)!.revision };
        found.set(consumer, { homes, cut, due, observed_at, expected_at });
      }
    }
    const missing = subscriptions.map((s) => s.consumer).filter((consumer) => !found.has(consumer));
    if (missing.length) await fullScan(client, missing, found);
    const polled = [...found].filter(([, entry]) => entry.due);
    if (polled.length)
      await upsertLag.run(client, {
        consumers: polled.map(([consumer]) => consumer),
        observed_ats: polled.map(([, entry]) => entry.observed_at),
        expected_ats: polled.map(([, entry]) => entry.expected_at ?? ''),
        revisions: polled.map(([, entry]) => entry.cut.revision ?? ''),
        oldest_pending_ats: polled.map(([, entry]) => {
          const oldest = entry.homes[0]?.oldest_pending_at;
          return oldest ? new Date(oldest).toISOString() : '';
        }),
      });
    return found;
  });
}

type Window = {
  members: Map<string, Subscription>;
  result: PromiseWithResolvers<Scan>;
  timer?: ReturnType<typeof setTimeout>;
};
const windows = new WeakMap<Pool, Window>();

function flush(pool: Pool, window: Window) {
  if (windows.get(pool) !== window) return;
  windows.delete(pool);
  clearTimeout(window.timer);
  window.result.resolve(discover(pool, [...window.members.values()]));
}

// Only coalesce live polls. Retain no shared scan after the statement starts.
// A restart, a second scheduler for the same consumer or a cold subscription
// keeps its own first scan. No connection is acquired while collecting work.
function collect(pool: Pool, subscriptions: Subscription[], wait: number) {
  if (
    !wait ||
    subscriptions.length > MAX_CONSUMERS ||
    subscriptions.some((s) => !s.previous?.revision || s.previous.pending.length > POINT_LIMIT)
  )
    return discover(pool, subscriptions);
  let window = windows.get(pool);
  if (
    window &&
    (window.members.size + subscriptions.length > MAX_CONSUMERS ||
      subscriptions.some((s) => window!.members.has(s.consumer)))
  ) {
    flush(pool, window);
    window = undefined;
  }
  if (!window) {
    window = { members: new Map(), result: Promise.withResolvers<Scan>() };
    windows.set(pool, window);
    window.timer = setTimeout(flush, wait, pool, window);
  }
  for (const request of subscriptions) window.members.set(request.consumer, request);
  if (window.members.size === MAX_CONSUMERS) flush(pool, window);
  return window.result.promise;
}

/** A covered home can fall behind only when its head changes or its checkpoint resets.
 * Keep pending homes until a native reread covers them. Each scheduler owns its history. */
export function createRelayDiscovery(pool: Pool, intervalMs = 0) {
  const previous = new Map<string, Previous>();
  const wait = Math.min(16, Math.floor(intervalMs / 5));
  return async (consumers: readonly string[]): Promise<Found> => {
    const found: Found = new Map();
    if (!consumers.length) return found;
    const subscriptions = [...new Set(consumers)].map((consumer) => {
      const cut = previous.get(consumer);
      return { consumer, ...(cut && { previous: cut }) };
    });
    const observed = await collect(pool, subscriptions, wait);
    for (const { consumer } of subscriptions) {
      const { homes, cut } = observed.get(consumer)!;
      previous.set(consumer, { ...cut, pending: homes.map((row) => row.partition_no) });
      found.set(consumer, homes);
    }
    return found;
  };
}
