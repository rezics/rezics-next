import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { systemClock, type KernelClock } from '../clock.ts';
import {
  authoritativeTimeValue,
  commandTime,
  principalCommandIdentity,
  type CommandAuthorization,
} from '../command/command.ts';
import { runOperationalTransaction, type OperationalTransaction } from '../command/operational.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import type { WorkClient } from '../work/client.ts';
import { withCollectionReadConnection } from './collection-read-connection.ts';
import { collectionReadEligibility } from './collection-read-eligibility.ts';
import type {
  OrderedCollectionRequest,
  OrderedCollectionRow,
  OrderedCollectionTurn,
} from './contract/ordered-collection.ts';
import { guardOrderedCollectionSource } from './direct-collection.ts';
import { requireLibraryDomain } from './domain-binding.ts';
import {
  ensureOwnerControl,
  LIVE_LIMIT,
  retireHeaders,
  retireOldest,
  setLiveCount,
} from './members-preparation-quota.ts';
import ownerLock from './members-preparation-owner-lock.sql';
import lockCollection from './ordered-collection-lock.sql';
import readHeader from './ordered-collection-header.sql';
import createEpisode from './ordered-collection-create.sql';
import acquire from './ordered-collection-lease.sql';
import apply from './ordered-collection-apply.sql';
import seek from './ordered-collection-seek.sql';
import touch from './ordered-collection-touch.sql';
import validate from './ordered-collection-validate.sql';

type Input = OrderedCollectionRequest & {
  pool: Pool;
  access: Access;
  clock?: KernelClock;
  workClient: WorkClient;
};

type Turn = Readonly<{
  episode: string;
  version: string;
  lease: string | null;
  checkpoint: string | null;
  watermark: string | null;
  reader: string | null;
  complete: boolean;
  count: number;
}>;

const unavailable = () => new ProblemError('dependency_unavailable');
const stale = () => new ProblemError('stale_cursor');
const notFound = () => new ProblemError('not_found');

function bounded(value: string, limit: number) {
  if (
    typeof value !== 'string' ||
    !value.length ||
    value.includes('\0') ||
    Buffer.byteLength(value) > limit ||
    Buffer.from(value).toString() !== value
  )
    throw new ProblemError('unsupported_query');
}

function copyRow({ terminal, original, occurrence, key }: OrderedCollectionRow, route: number) {
  if (
    routeOf(terminal) === null ||
    routeOf(original) === null ||
    routeOf(occurrence) !== route ||
    !(key instanceof Uint8Array) ||
    !key.byteLength ||
    key.byteLength > 1546
  )
    throw unavailable();
  return { terminal, original, occurrence, key: Buffer.from(key) };
}

// Bound the currently dispatched Members branch, including the native source guard.
// One initial claim, at most one seek, one final command. A failed dispatch is spent.
function debit(
  input: Input,
  statements: number,
  nativeRows: number,
  nativePoints: number,
  bytes: number,
  keys = 0,
  emptySeeks = nativePoints,
) {
  if (Date.now() >= input.deadline) throw unavailable();
  input.charge({
    candidateKeys: keys,
    nativeRows,
    nativePoints,
    emptySeeks,
    identityMetadataRows: 0,
    witnessKeys: keys,
    statements,
    bytes,
  });
}

/** Every API call is confined to this verified request. Preparation retains only
 * private order witnesses and source controls. A page is releasable after finish. */
export async function openOrderedCollection(request: Input): Promise<OrderedCollectionTurn> {
  const input = { ...request };
  const {
    actor,
    collectionId,
    access,
    pool,
    workClient,
    deadline,
    basis,
    observation,
    source,
    episode: cursor,
    clock = systemClock,
  } = input;
  const route = routeOf(collectionId);
  if (route === null || actor.kind !== 'account' || routeOf(actor.accountId) !== route) throw notFound();
  if (!Number.isFinite(deadline) || Date.now() >= deadline) throw unavailable();
  if (cursor !== undefined && routeOf(cursor) !== route) throw stale();
  const owner = actor.accountId;
  const key = { route, owner_account_id: owner, collection_id: collectionId };
  const sourceDigest = source.digest;
  bounded(basis, 196608);
  bounded(sourceDigest, 256);
  bounded(observation, 4096);
  const digest = createHash('sha256')
    .update('ordered-collection/v1\0')
    .update(owner)
    .update(collectionId)
    .update(basis)
    .digest();

  // Reopen the real request command on every mutation, including a no-result
  // seal, retirement or touch. No work intent or independent approval is minted.
  async function command<T>(
    operation: 'claim' | 'apply' | 'touch' | 'retire' | 'validate',
    expected: Turn | null,
    action: (
      tx: OperationalTransaction,
      state: {
        live: number;
        at: string;
        incarnation: string;
        generation: string;
        current: Turn | null;
        replace: string | null;
      },
    ) => Promise<T>,
  ): Promise<T> {
    if (Date.now() >= deadline || actor.accountId !== owner || source.digest !== sourceDigest) throw unavailable();
    const identity = principalCommandIdentity(actor);
    if (identity.principal.kind !== 'account' || identity.principal.id !== owner) throw notFound();
    const authorization = (await requireLibraryDomain().authorization.commandAuthorization(
      access,
      actor,
      'collection:read',
      {
        route: key.route,
        id: collectionId,
        eligibility: collectionReadEligibility({ route: key.route, id: collectionId }),
      },
      { pool, deadline },
      notFound,
    )) as CommandAuthorization;
    return runOperationalTransaction(
      pool,
      {
        mode: 'request',
        ...identity,
        partition: partitionOf(key.route),
        kind: 'library.orderedCollection.' + operation,
        accounts: [owner],
        workClient,
        authorization,
        deadline,
        clock,
        attemptLimit: 1,
      },
      async (tx) => {
        const time = commandTime(tx);
        if (!time) throw unavailable();
        const at = authoritativeTimeValue(time);
        // Collection, current source, owner and exact live header. A new owner may
        // also need insert-on-conflict and a second lock.
        debit(input, 4, 40, 13, 320 * 1024);
        const collection = await nativeSourceQuery(tx, lockCollection, key);
        if (!collection) throw notFound();
        await guardOrderedCollectionSource(source, tx, actor, collectionId);
        const live = expected
          ? (await nativeSourceQuery(tx, ownerLock, { route: key.route, owner_account_id: owner }))?.liveCount
          : await ensureOwnerControl(tx, key.route, owner, () => debit(input, 2, 4, 5, 2048));
        if (live === undefined || live < 0 || live > LIVE_LIMIT) throw stale();
        const header = await nativeSourceQuery(tx, readHeader, { ...key, digest, at });
        if (header && header.basis !== basis) throw new ProblemError('unsupported_query');
        if (header && !live) throw unavailable();
        const current =
          header &&
          !header.expired &&
          header.incarnation === collection.incarnation &&
          header.generation === collection.generation &&
          header.observation === observation &&
          header.source === sourceDigest
            ? header
            : null;

        if (cursor !== undefined && (!current?.complete || current.episode !== cursor)) throw stale();
        if (
          expected &&
          (!current ||
            current.episode !== expected.episode ||
            current.version !== expected.version ||
            current.complete !== expected.complete ||
            current.count !== expected.count ||
            current.watermark !== expected.watermark ||
            current.checkpoint !== expected.checkpoint ||
            current.reader !== expected.reader ||
            current.lease !== expected.lease ||
            (!current.complete && !current.leased))
        )
          throw stale();

        return action(tx, {
          live,
          at,
          incarnation: collection.incarnation,
          generation: collection.generation,
          current,
          replace: !current && header ? header.episode : null,
        });
      },
    );
  }

  const turn = await command<Turn>(
    'claim',
    null,
    async (tx, { live, at, current, replace, incarnation, generation }) => {
      if (current?.complete) return current;
      const lease = randomUUID();
      const until = new Date(Math.min(deadline, Date.now() + 5000)).toISOString();
      if (current) {
        debit(input, 1, 2, 8, 4096);
        const claimed = await tx.query(
          acquire.sql,
          nativeQueryValues(acquire, {
            ...key,
            episode_id: current.episode,
            version: current.version,
            lease,
            until,
          }),
        );
        if (claimed.rowCount !== 1) throw new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });
        return { ...current, lease };
      }
      // At most one replacement. Both modes are evictable. Retired queued
      // episodes are left to their own fenced cleanup without a new SDK copy.
      const full = live === LIVE_LIMIT;
      debit(input, full && !replace ? 3 : 2, 72, 26, 224 * 1024);
      if (replace) await retireHeaders(tx, route, owner, [{ collectionId, episodeId: replace }]);
      else if (full) await retireOldest(tx, route, owner, 1, []);
      const episode = newId(route);
      const inserted = await tx.query(
        createEpisode.sql,
        nativeQueryValues(createEpisode, {
          ...key,
          episode_id: episode,
          basis,
          digest,
          incarnation,
          generation,
          source: sourceDigest,
          observation,
          at,
          lease,
          until,
        }),
      );
      if (inserted.rowCount !== 1) throw unavailable();
      if (!replace && !full) await setLiveCount(tx, route, owner, live + 1);
      return {
        episode,
        version: '0',
        checkpoint: null,
        watermark: null,
        reader: null,
        complete: false,
        count: 0,
        lease,
      };
    },
  );

  const { episode, version, watermark, count } = turn;
  const exact = { ...key, episode_id: episode, version };
  let phase: 'open' | 'reading' | 'read' | 'failed' | 'closed' = 'open';
  function close(required?: 'open' | 'read') {
    if (phase === 'closed' || phase === 'reading' || (required && phase !== required)) throw unavailable();
    phase = 'closed';
  }
  async function validateThrough(nextWatermark: string) {
    close('open');
    bounded(nextWatermark, 2048);
    if (!watermark || watermark === nextWatermark) throw stale();
    await command('validate', turn, async (tx) => {
      debit(input, 1, 2, 10, 8192);
      const result = await tx.query(
        validate.sql,
        nativeQueryValues(validate, {
          ...exact,
          lease: turn.lease,
          previous: watermark,
          watermark: nextWatermark,
        }),
      );
      if (result.rowCount !== 1) throw stale();
    });
  }
  async function retire() {
    close();
    await command('retire', turn, async (tx, { live }) => {
      debit(input, 2, 36, 14, 8192);
      await retireHeaders(tx, key.route, owner, [{ collectionId, episodeId: episode }]);
      await setLiveCount(tx, key.route, owner, live - 1);
    });
  }

  if (!turn.complete) {
    const { lease, checkpoint, reader } = turn;
    if (!lease || (checkpoint === null) !== (watermark === null)) throw unavailable();
    return {
      kind: 'building',
      episode,
      after: checkpoint,
      watermark,
      reader,
      retire,
      validateThrough,
      async commit({ rows, next, reader: nextReader, watermark: nextWatermark }) {
        close('open');
        bounded(nextWatermark, 2048);
        if (next !== null) {
          bounded(next, 2048);
          if (next === checkpoint) throw unavailable();
          if (nextReader !== null) bounded(nextReader, 65536);
          else if (reader !== null) throw stale();
        } else if (nextReader !== null) throw unavailable();
        if (rows.length > 100) throw unavailable();
        const output = rows.map((row) => copyRow(row, route));
        const subjects = output.map((row) => row.terminal);
        if (new Set(subjects).size !== subjects.length) throw unavailable();
        await command('apply', turn, async (tx) => {
          // The parent CAS counts all inserts. A duplicate from an earlier
          // slice aborts the transaction, including a would-be final seal.
          const size = output.length;
          debit(input, 1, 8 + 3 * size, 12 + 7 * size, 96 * 1024 + size * 4096, size);
          const result = await tx.query(
            apply.sql,
            nativeQueryValues(apply, {
              ...exact,
              lease,
              after: checkpoint,
              next,
              reader: nextReader,
              watermark: nextWatermark,
              subjects,
              originals: output.map((row) => row.original),
              occurrences: output.map((row) => row.occurrence),
              keys: output.map((row) => row.key),
            }),
          );
          if (result.rowCount !== 1) throw unavailable();
        });
      },
    };
  }
  if (!watermark || turn.lease || turn.checkpoint || turn.reader) throw unavailable();
  return {
    kind: 'ready',
    episode,
    count,
    watermark,
    retire,
    validateThrough,
    async seek(after, limit) {
      if (phase !== 'open' || !Number.isInteger(limit) || limit < 1 || limit > 100) throw unavailable();
      if (after !== null && (cursor === undefined || routeOf(after) === null)) throw stale();
      phase = 'reading';
      try {
        debit(input, 1, 4 + 2 * limit, 3, 8192 + limit * 4096, limit);
        const { rows } = await withCollectionReadConnection(pool, deadline, (client) =>
          client.query<OrderedCollectionRow | { terminal: null }>(
            seek.sql,
            nativeQueryValues(seek, {
              ...exact,
              count,
              after,
              limit,
              at: clock().toISOString(),
            }),
          ),
        );
        if (!rows.length || rows.length > limit || Date.now() >= deadline) throw stale();
        const result = rows.flatMap((row) => (row.terminal === null ? [] : [copyRow(row, route)]));
        if (result.length > count || (after === null && result.length !== Math.min(limit, count))) throw stale();
        phase = 'read';
        return result;
      } catch (error) {
        phase = 'failed';
        throw error;
      }
    },
    async finish(nextWatermark) {
      close('read');
      bounded(nextWatermark, 2048);
      await command('touch', turn, async (tx, { at }) => {
        debit(input, 1, 2, 10, 8192);
        const result = await tx.query(
          touch.sql,
          nativeQueryValues(touch, {
            ...exact,
            at,
            watermark: nextWatermark,
            previous: watermark,
          }),
        );
        if (result.rowCount !== 1) throw stale();
      });
    },
  };
}
