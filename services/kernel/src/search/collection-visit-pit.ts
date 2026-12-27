import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { WorkDimensions } from '../library/contract/index.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { validCollectionPit, type VisitorPit } from './collection-relevance.ts';
import attach from './collection-visit-pit-attach.sql';
import due from './collection-visit-pit-due.sql';
import open from './collection-visit-pit-open.sql';
import settle from './collection-visit-pit-settle.sql';
import { assertRetainedPitDeletion } from './erasure-pit.ts';
import { type OpenSearch, OpenSearchError, SearchUnavailableError } from './opensearch.ts';
import { withScopePreparationConnection } from './scope-preparation-store.ts';
import { ScopeWork, scopeAllowance, zeroScopeWork } from './scope-work.ts';

type Claim = {
  pool: Pool;
  prefix: string;
  deadline: number;
  charge(work: WorkDimensions): void;
};
type Key = { binding: Buffer; episode: string; version: string; lease: string };
type Observation = { locator: string; reader: string; expires: number };
const unavailable = () => new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });

function cost(statements: number, nativeRows: number, nativePoints: number, kib: number) {
  return { ...zeroScopeWork(), statements, nativeRows, nativePoints, emptySeeks: nativePoints, bytes: kib * 1024 };
}

function remaining(deadline: number) {
  const ms = Math.floor(deadline - Date.now());
  if (!Number.isFinite(ms) || ms <= 0) throw unavailable();
  return ms;
}

async function clusterId(search: OpenSearch, deadline: number) {
  const { status, body } = await search.request<{ cluster_uuid?: string }>('GET', '/', undefined, {
    query: { filter_path: 'cluster_uuid,error,status' },
    timeoutMs: remaining(deadline),
    maxResponseBytes: 4096,
  });
  const id = body?.cluster_uuid;
  if (
    status !== 200 ||
    typeof id !== 'string' ||
    !id ||
    id === '_na_' ||
    Buffer.byteLength(id) > 256 ||
    'error' in body
  )
    throw new SearchUnavailableError('Visitor PIT cluster identity unavailable');
  return id;
}

async function refund(pool: Pool, episode: string, ticket: string, locator: string | null, deadline: number) {
  return withScopePreparationConnection(pool, deadline, async (client) => {
    const result = await client.query(settle.sql, nativeQueryValues(settle, { episode, ticket, locator }));
    return result.rowCount === 1;
  });
}

async function deleteOriginal(search: OpenSearch, cluster: string, locator: string, deadline: number) {
  if (
    !validCollectionPit(locator) ||
    Buffer.byteLength(locator) > 80 * 1024 ||
    (await clusterId(search, deadline)) !== cluster
  )
    throw unavailable();
  const { status, body } = await search.request(
    'DELETE',
    '/_search/point_in_time',
    { pit_id: [locator] },
    {
      timeoutMs: remaining(deadline),
      maxResponseBytes: 96 * 1024,
    },
  );
  if (status !== 200) throw unavailable();
  assertRetainedPitDeletion(locator, body);
}

/** Only a confirmed reservation can start an open. Its opener is the
 * unique header lease. No other lease can take over an ambiguous dispatch. */
export function visitorPitClaim(input: Claim, key: Key, prior: string | null, cluster: string | null) {
  const { pool, prefix, deadline, charge } = input;
  let observation: Observation | undefined;
  let taken = false;
  let started = false;

  // A timed-out caller can still deliver evidence to its own prepaid slot.
  // Neither this operation nor a retry can extend the visit or publish progress.
  async function record(search: OpenSearch, cluster: string, locator: unknown) {
    if (!validCollectionPit(locator) || Buffer.byteLength(locator) > 80 * 1024) return;
    const cleanup = Date.now() + 2000;
    const values = nativeQueryValues(attach, {
      episode: key.episode,
      lease: key.lease,
      locator,
      until: new Date(deadline).toISOString(),
    });
    const save = () => withScopePreparationConnection(pool, cleanup, (client) => client.query(attach.sql, values));
    try {
      const result = await withRequestDeadline(cleanup, () => save().catch(save));
      if (result.rowCount !== 1) throw unavailable();
    } catch (error) {
      // No scoring or adoption was possible yet. Try the exact original now.
      // A committed but unacknowledged attachment belongs to the worker.
      const closeBy = Date.now() + 2000;
      await withRequestDeadline(closeBy, async () => {
        await deleteOriginal(search, cluster, locator, closeBy);
        await refund(pool, key.episode, key.lease, null, closeBy);
      }).catch(() => {
        /* Ambiguous custody stays charged. */
      });
      throw error;
    }
  }

  return {
    custody(search: OpenSearch): VisitorPit {
      if (taken) throw unavailable();
      taken = true;
      return {
        deadline,
        async open(target, uuid, shards, dispatch) {
          if (started || prior !== null || shards > 256 || Buffer.byteLength(uuid) > 256) throw unavailable();
          started = true;
          // Prepay identity, reservation, native open, two attachment attempts
          // and an emergency close. No charge depends on timely delivery.
          charge(cost(8, 44, 44, 480));
          const cluster = await clusterId(search, deadline);
          let timeoutMs: number;
          try {
            const result = await withScopePreparationConnection(pool, deadline, (client) =>
              client.query(open.sql, nativeQueryValues(open, { ...key, prefix, cluster, target, uuid, shards })),
            );
            if (result.rowCount !== 1) throw unavailable();
            timeoutMs = remaining(deadline);
          } catch (error) {
            // No call to dispatch. Only this opener can cancel, even on a lost SQL reply.
            const cleanup = Date.now() + 2000;
            await withRequestDeadline(cleanup, () => refund(pool, key.episode, key.lease, null, cleanup)).catch(() => {
              /* Keep the charge on uncertainty. */
            });
            throw error;
          }
          const opened = await dispatch(search, timeoutMs).catch(async (error: unknown) => {
            if (error instanceof OpenSearchError)
              await record(search, cluster, (error.body as { pit_id?: unknown })?.pit_id);
            throw error;
          });
          // Keep even a partial, late or unscorable open for exact deletion.
          await record(search, cluster, opened.body?.pit_id);
          remaining(deadline);
          return opened;
        },
        async verify() {
          if (started || !prior || !cluster) throw new ProblemError('search_restart_required');
          started = true;
          charge(cost(1, 0, 0, 5));
          if ((await clusterId(search, deadline)) !== cluster) throw new ProblemError('search_restart_required');
        },
        observed(locator, reader, expires) {
          if (!started || observation) throw unavailable();
          observation = { locator, reader, expires };
        },
      };
    },
    apply(next: string | null, reader: string | null) {
      if (
        ((started || prior !== null) && !observation) ||
        reader !== (next === null ? null : (observation?.reader ?? null))
      )
        throw new ProblemError('stale_cursor');
      return {
        locator: observation?.locator ?? null,
        expires: observation ? new Date(observation.expires).toISOString() : null,
        retained: prior !== null,
      };
    },
  };
}

/** One bounded independent unit on the existing PIT timer. A failed or
 * unconfirmed deletion keeps the same locator and its reserved shard count. */
export async function retireVisitorPit(pool: Pool, search: OpenSearch, prefix: string, deadline: number) {
  const work = new ScopeWork(scopeAllowance(0, randomUUID()));
  const ticket = randomUUID();
  work.consume(cost(1, 20, 16, 88));
  const row = await withScopePreparationConnection(
    pool,
    deadline,
    async (client) =>
      (
        await client.query<{ episode: string; locator: string; cluster_id: string }>(
          due.sql,
          nativeQueryValues(due, { prefix, ticket }),
        )
      ).rows[0],
  );
  if (!row) return false;
  // GET cluster, DELETE and fenced SQL refund. Each native response and
  // the two copies of the locator in outbound bodies have separate room.
  work.consume(cost(3, 12, 12, 280));
  await deleteOriginal(search, row.cluster_id, row.locator, deadline);
  await refund(pool, row.episode, ticket, row.locator, deadline);
  return true;
}
