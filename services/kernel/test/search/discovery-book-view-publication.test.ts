import { expect, test } from 'bun:test';
import type { Pool, PoolClient, QueryConfig } from 'pg';
import { discoveryIndexName } from '../../src/search/indices.ts';
import {
  publishBookViewAtCheckpoint,
  publishDiscoveryBookView,
  type ReserveBookRank,
} from '../../src/search/discovery-replacement.ts';
import {
  checkDiscoveryShardCheckpoint,
  observeDiscoveryShardCheckpoint,
} from '../../src/search/discovery-shard-custody.ts';
import { encode } from '../../src/search/public-filter-codec.ts';
import { readTerminalPhysicalCut } from '../../src/search/terminal-postings.ts';
import { CALENDAR_INDEX_FORMAT } from '../../src/search/release-search-calendar.ts';
import { type OpenSearch, SearchUnavailableError } from '../../src/search/opensearch.ts';

test('Book cutover keeps the predecessor until the named Source and engine receipts agree', async () => {
  const old = { prefix: 'book-', generation: 1, uuid: 'old-engine', incarnation: 'old-allocation' };
  const next = { ...old, generation: 2, uuid: 'new-engine', incarnation: 'new-allocation' };
  const index = discoveryIndexName(next.prefix, next.generation);
  const named = {
    registration: 'book-receiver',
    definition: 'book-definition',
    consumer: encode({ physicalTarget: index, incarnation: next.uuid, readDefinition: 'book-definition' }),
  };
  const writes: unknown[][] = [];
  const renewals: unknown[][] = [];
  const identitiesLocked: string[] = [];
  let stored = { ...old, release_head: 10 };
  let storedReceipt = 'previous-receipt';
  let generationState = 'ready';
  let original = true;
  let storedLineage: string | null = null;
  let storedRanges: Buffer | null = null;
  let sourceRanges = Buffer.alloc(2048, 1);
  let sourceHead = 11;
  let sourceReceipt = 'book-receipt';
  let physicalUuid = next.uuid;
  let position = 29;
  const engine: OpenSearch = {
    async request<T>(method: string, path: string) {
      expect(method).toBe('GET');
      if (path === `/${index}`) {
        return {
          status: 200,
          body: {
            [index]: {
              settings: { index: { uuid: physicalUuid } },
              mappings: { _meta: { incarnation: next.incarnation, calendar_range_format: CALENDAR_INDEX_FORMAT } },
            },
          } as T,
        };
      }
      expect([`/${index}/_stats/docs`, `/${index}/_stats/docs,refresh`]).toContain(path);
      return {
        status: 200,
        body: {
          _shards: { total: 1, successful: 1, failed: 0 },
          indices: {
            [index]: {
              uuid: next.uuid,
              shards: {
                0: [
                  {
                    routing: { primary: true, node: 'node', state: 'STARTED', relocating_node: null },
                    commit: { user_data: { history_uuid: 'history' } },
                    seq_no: { max_seq_no: position, local_checkpoint: position, global_checkpoint: position },
                    refresh: { external_total: position },
                    retention_leases: { primary_term: 1 },
                  },
                ],
              },
            },
          },
        } as T,
      };
    },
    async bulk() {
      throw new Error('Unexpected Engine write');
    },
  };
  const originalCheckpoint = await observeDiscoveryShardCheckpoint(engine, next);
  if (!originalCheckpoint) throw new Error('Missing original engine checkpoint');
  const repairProof = {
    bootstrap: 'book-origin',
    engine_checkpoint: originalCheckpoint,
    can_replay: true,
    retention_current: true,
  };
  position++;
  const engineReads: number[] = [];
  const client = {
    async query(sql: string, params: unknown[] = []) {
      if (sql.includes('UPDATE search.discovery_book_view v SET receiver_receipt')) {
        renewals.push(params);
        storedReceipt = String(params[9]);
        storedLineage = String(params[13]);
        storedRanges = params[14] as Buffer;
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO search.discovery_book_view')) {
        writes.push(params);
        stored = { ...next, release_head: Number(params[4]) };
        storedReceipt = String(params[9]);
        storedLineage = String(params[13]);
        storedRanges = params[14] as Buffer;
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('FROM search.discovery_book_view b WHERE b.prefix'))
        return {
          rows: [
            {
              generation: stored.generation,
              index_uuid: stored.uuid,
              incarnation: stored.incarnation,
              release_head: stored.release_head,
              release_digest: 'release',
              registration: named.registration,
              definition: named.definition,
              bootstrap: 'book-origin',
              receiver_receipt: storedReceipt,
              privacy_head_lineage: storedLineage,
              privacy_head_ranges: storedRanges,
              original,
            },
          ],
        };
      if (sql.startsWith('SELECT head,digest FROM semantic.definition_activation'))
        return { rows: [{ head: 11, digest: 'release' }] };
      if (sql.includes('WITH input AS NOT MATERIALIZED')) {
        expect(params).toEqual([
          next.prefix,
          2,
          next.uuid,
          next.incarnation,
          null,
          named.registration,
          named.consumer,
          named.definition,
          true,
          true,
        ]);
        return {
          rows: [
            {
              ...named,
              release_head: sourceHead,
              release_digest: 'release',
              enrollment_root: 'original-root',
              ...repairProof,
              receiver_receipt: sourceReceipt,
              privacy_baseline_clock: 'original-clock',
              privacy_baseline_continuity: '0',
              privacy_head_lineage: 'store/restore',
              privacy_head_ranges: sourceRanges,
            },
          ],
        };
      }
      if (sql.includes('pg_try_advisory_xact_lock')) {
        if (sql.includes('($1,0)')) identitiesLocked.push(String(params[0]));
        return { rows: [{ locked: true }] };
      }
      if (sql.includes('pg_advisory_xact_lock_shared')) return { rows: [] };
      if (sql.includes('FROM search.discovery_generation g')) return { rows: [{ state: generationState }], rowCount: 1 };
      if (sql.includes('FROM core.partition_coverage topology')) return { rows: [{}], rowCount: 1 };
      throw new Error('Unaccounted publication SQL');
    },
  } as PoolClient;
  const open: Parameters<typeof publishDiscoveryBookView>[3] = async (copy) => {
    engineReads.push(copy.generation);
    const checkpoint = await observeDiscoveryShardCheckpoint(engine, copy);
    return (proof, registration) => checkDiscoveryShardCheckpoint(copy, proof, registration, checkpoint).current;
  };

  expect(await publishDiscoveryBookView(client, next, named, open)).toBe('waiting');
  expect(identitiesLocked).toEqual([discoveryIndexName(next.prefix, 2)]);
  expect(writes).toEqual([]);
  expect(stored.generation).toBe(1);

  position = 29;
  sourceHead = 10;
  expect(await publishDiscoveryBookView(client, next, named, open)).toBe('waiting');
  expect(writes).toEqual([]);

  sourceHead = 11;
  const renewal = { releaseHead: 11, releaseDigest: 'release', bootstrap: 'book-origin' };
  const settled = { ...renewal, settledRegistration: named.registration };
  expect(await publishDiscoveryBookView(client, next, named, open, { ...settled, bootstrap: 'sibling' })).toBe(
    'superseded',
  );
  expect(writes).toEqual([]);
  expect(await publishDiscoveryBookView(client, next, named, open, settled)).toBe('changed');
  expect(identitiesLocked.slice(-2)).toEqual([discoveryIndexName(next.prefix, 2), discoveryIndexName(old.prefix, 1)]);
  expect(writes).toEqual([
    [
      next.prefix,
      2,
      next.uuid,
      next.incarnation,
      11,
      'release',
      named.registration,
      named.definition,
      'book-origin',
      'book-receipt',
      'original-root',
      'original-clock',
      '0',
      'store/restore',
      sourceRanges,
    ],
  ]);
  expect(await publishDiscoveryBookView(client, old, named, open)).toBe('waiting');
  expect(engineReads).toEqual([2, 2, 2, 2]);

  sourceReceipt = 'restored-receipt';
  // A ready candidate leaves the prior receipt in place until settlement.
  position++;
  expect(await publishDiscoveryBookView(client, next, named, open)).toBe('current');
  expect(await publishDiscoveryBookView(client, next, named, open, { ...renewal, bootstrap: 'other' })).toBe('waiting');
  expect(engineReads).toEqual([2, 2, 2, 2]);
  for (const stale of [
    { ...settled, bootstrap: 'sibling' },
    { ...settled, releaseDigest: 'other' },
    { ...settled, settledRegistration: 'sibling' },
  ])
    expect(await publishDiscoveryBookView(client, next, named, open, stale)).toBe('superseded');
  expect(engineReads).toEqual([2, 2, 2, 2]);
  // A temporarily unavailable original cannot be reinstalled by an old or a newly settled sibling.
  original = false;
  expect(await publishDiscoveryBookView(client, next, named, open, settled)).toBe('waiting');
  expect(await publishDiscoveryBookView(client, next, named, open, { ...settled, bootstrap: 'sibling' })).toBe(
    'waiting',
  );
  expect(writes).toHaveLength(1);
  expect(renewals).toEqual([]);
  expect(engineReads).toEqual([2, 2, 2, 2]);
  original = true;
  const work = { deadline: Date.now() + 1000, bytes: 64 * 1024, settle() {} };
  const opening = await readTerminalPhysicalCut(engine, index, work);
  expect(opening).toMatchObject({ uuid: next.uuid, refresh: 30 });
  expect(await readTerminalPhysicalCut(engine, index, work, opening)).toEqual(opening);
  const advancedCheckpoint = await observeDiscoveryShardCheckpoint(engine, next);
  if (!advancedCheckpoint) throw new Error('Missing advanced engine checkpoint');
  expect(checkDiscoveryShardCheckpoint(next, repairProof, named, advancedCheckpoint).current).toBe(false);
  expect(await publishDiscoveryBookView(client, next, named, open, settled)).toBe('waiting');
  expect(renewals).toEqual([]);

  position = 29;
  expect(await publishDiscoveryBookView(client, next, named, open, settled)).toBe('changed');
  expect(renewals).toEqual([[...writes[0]!.slice(0, 9), 'restored-receipt', ...writes[0]!.slice(10)]]);
  expect(await publishDiscoveryBookView(client, next, named, open, settled)).toBe('current');
  expect(renewals).toHaveLength(1);

  sourceRanges = Buffer.alloc(2048, 2);
  expect(await publishDiscoveryBookView(client, next, named, open, renewal)).toBe('changed');
  expect(renewals).toHaveLength(2);
  expect(renewals[1]!.at(-1)).toEqual(sourceRanges);
  expect(writes).toHaveLength(1);

  let commitTag = 'ROLLBACK';
  const rankOrder: string[] = [];
  let allowRank = true;
  const pool = {
    async connect() {
      const before = { stored, storedReceipt, storedLineage, storedRanges };
      let coveragePlanBound = false;
      return {
        release() {},
        async query(query: string | QueryConfig, params?: unknown[]) {
          const sql = typeof query === 'string' ? query : query.text;
          if (sql === 'COMMIT') {
            rankOrder.push(commitTag);
            if (commitTag === 'ROLLBACK') ({ stored, storedReceipt, storedLineage, storedRanges } = before);
            return { command: commitTag, rows: [] };
          }
          if (sql === 'BEGIN' || sql === 'ROLLBACK') return { command: sql, rows: [] };
          if (sql === 'SET LOCAL join_collapse_limit = 1; SET LOCAL from_collapse_limit = 1') {
            coveragePlanBound = true;
            return { command: 'SET', rows: [] };
          }
          if (sql.startsWith('WITH input AS NOT MATERIALIZED')) expect(coveragePlanBound).toBe(true);
          if (sql.endsWith(' book_rank_reservation')) {
            rankOrder.push(sql);
            return { command: sql.split(' ', 1)[0], rows: [] };
          }
          return client.query(sql, typeof query === 'string' ? params : query.values);
        },
      };
    },
  } as unknown as Pool;
  const reserve: ReserveBookRank<string> = async (_tx, proof) => {
    expect(proof).toMatchObject({
      target: next,
      named,
      published: { bootstrap: 'book-origin', receiver_receipt: 'restored-receipt', release_head: 11 },
    });
    rankOrder.push('reserve');
    if (!allowRank) throw new SearchUnavailableError();
    return 'original-book-grant';
  };
  const publish = (exact?: typeof renewal) =>
    publishBookViewAtCheckpoint(pool, engine, next, named, Date.now() + 1000, exact, { reserve });
  sourceRanges = Buffer.alloc(2048, 3);
  await expect(publish(renewal)).rejects.toThrow('Discovery Book view publication did not commit');
  expect(rankOrder.splice(0)).toEqual([
    'SAVEPOINT book_rank_reservation',
    'reserve',
    'RELEASE SAVEPOINT book_rank_reservation',
    'ROLLBACK',
  ]);
  expect(storedRanges).not.toEqual(sourceRanges);
  commitTag = 'COMMIT';
  expect(await publish()).toMatchObject({ published: true, changed: false, rank: undefined });
  expect(rankOrder.splice(0)).toEqual(['COMMIT']);
  position++;
  expect(await publish(renewal)).toMatchObject({ published: false, changed: false, rank: undefined });
  expect(rankOrder.splice(0)).toEqual(['COMMIT']);
  position--;
  expect(await publish(renewal)).toMatchObject({ published: true, changed: true, rank: 'original-book-grant' });
  expect(rankOrder.splice(0)).toEqual([
    'SAVEPOINT book_rank_reservation',
    'reserve',
    'RELEASE SAVEPOINT book_rank_reservation',
    'COMMIT',
  ]);
  allowRank = false;
  expect(await publish(renewal)).toMatchObject({ published: true, changed: false, rank: undefined });
  expect(rankOrder.splice(0)).toEqual([
    'SAVEPOINT book_rank_reservation',
    'reserve',
    'ROLLBACK TO SAVEPOINT book_rank_reservation',
    'RELEASE SAVEPOINT book_rank_reservation',
    'COMMIT',
  ]);
  sourceRanges = Buffer.alloc(2048, 4);
  expect(await publish(renewal)).toMatchObject({ published: true, changed: true, rank: undefined });
  expect(rankOrder.splice(0)).toEqual([
    'SAVEPOINT book_rank_reservation',
    'reserve',
    'ROLLBACK TO SAVEPOINT book_rank_reservation',
    'RELEASE SAVEPOINT book_rank_reservation',
    'COMMIT',
  ]);
  stored = { ...old, release_head: 10 };
  const writesBefore = writes.length;
  expect(
    await publishBookViewAtCheckpoint(pool, engine, next, named, Date.now() + 1000, settled, {
      async prepare() {
        return async (...input) => {
          expect(writes).toHaveLength(writesBefore + 1);
          allowRank = true;
          return reserve(...input);
        };
      },
    }),
  ).toMatchObject({ published: true, changed: true, rank: 'original-book-grant' });
  expect(rankOrder.splice(0)).toEqual([
    'SAVEPOINT book_rank_reservation',
    'reserve',
    'RELEASE SAVEPOINT book_rank_reservation',
    'COMMIT',
  ]);
  const pendingCapture = Promise.withResolvers<ReserveBookRank<string> | undefined>();
  let captures = 0;
  const prepare = () => {
    captures++;
    return pendingCapture.promise;
  };
  const maintain = () =>
    publishBookViewAtCheckpoint(pool, engine, next, named, Date.now() + 1000, undefined, { prepare });
  generationState = 'active';
  const priorRenewals = renewals.length;
  const priorWrites = writes.length;
  position++;
  sourceReceipt = 'advanced-receipt';
  expect(await maintain()).toMatchObject({
    published: false,
    repair: {
      consumer: { physicalTarget: index, incarnation: next.uuid, readDefinition: named.definition },
      job: '0:bootstrap:0%3Abook-origin',
    },
  });
  repairProof.bootstrap = 'sibling';
  expect(await maintain()).toMatchObject({ published: false, repair: undefined });
  repairProof.bootstrap = 'book-origin';
  expect(storedReceipt).toBe('restored-receipt');
  expect(renewals).toHaveLength(priorRenewals);
  repairProof.engine_checkpoint = advancedCheckpoint;
  expect(await maintain()).toMatchObject({ published: true, changed: true, repair: undefined });
  expect(storedReceipt).toBe('advanced-receipt');
  expect(await maintain()).toMatchObject({ published: true, changed: false, rank: undefined });
  expect(renewals).toHaveLength(priorRenewals + 1);
  expect(writes).toHaveLength(priorWrites);
  expect(captures).toBe(0);
  expect(rankOrder.splice(0)).toEqual(['COMMIT', 'COMMIT', 'COMMIT', 'COMMIT']);
  sourceReceipt = 'restored-receipt';
  stored = { ...old, release_head: 10 };
  try {
    physicalUuid = 'replaced-engine';
    expect(
      await publishBookViewAtCheckpoint(pool, engine, next, named, Date.now() + 1000, settled, { prepare }),
    ).toMatchObject({ published: false, changed: false, rank: undefined });
    expect(captures).toBe(0);
    expect(rankOrder.splice(0)).toEqual(['COMMIT']);
    physicalUuid = next.uuid;
    expect(
      await publishBookViewAtCheckpoint(pool, engine, next, named, Date.now() + 1000, settled, { prepare }),
    ).toMatchObject({ published: true, changed: true, rank: undefined });
    expect(captures).toBe(1);
    expect(rankOrder.splice(0)).toEqual(['COMMIT']);
  } finally {
    physicalUuid = next.uuid;
    pendingCapture.resolve(undefined);
  }
  expect(
    await publishBookViewAtCheckpoint(pool, engine, next, named, Date.now() + 1000, undefined, {
      reserve,
      reattest: true,
    }),
  ).toMatchObject({ published: true, changed: false, rank: 'original-book-grant' });
  expect(rankOrder).toEqual([
    'SAVEPOINT book_rank_reservation',
    'reserve',
    'RELEASE SAVEPOINT book_rank_reservation',
    'COMMIT',
  ]);
});
