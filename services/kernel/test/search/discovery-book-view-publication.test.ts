import { expect, test } from 'bun:test';
import type { Pool, PoolClient, QueryConfig } from 'pg';
import { discoveryIndexName } from '../../src/search/indices.ts';
import { publishBookViewAtCheckpoint, publishDiscoveryBookView } from '../../src/search/discovery-replacement.ts';

test('Book cutover keeps the predecessor until the named Source and engine receipts agree', async () => {
  const old = { prefix: 'book-', generation: 1, uuid: 'old-engine', incarnation: 'old-allocation' };
  const next = { ...old, generation: 2, uuid: 'new-engine', incarnation: 'new-allocation' };
  const named = { registration: 'book-receiver', definition: 'book-definition', consumer: 'book-consumer' };
  const writes: unknown[][] = [];
  const renewals: unknown[][] = [];
  const identitiesLocked: string[] = [];
  let stored = { ...old, release_head: 10 };
  let storedReceipt = 'previous-receipt';
  let sourceHead = 11;
  let sourceReceipt = 'book-receipt';
  let checkpoint = 'other-checkpoint';
  const engineReads: number[] = [];
  const client = {
    async query(sql: string, params: unknown[] = []) {
      if (sql.includes('UPDATE search.discovery_book_view SET receiver_receipt')) {
        renewals.push(params);
        storedReceipt = String(params[9]);
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO search.discovery_book_view')) {
        writes.push(params);
        stored = { ...next, release_head: Number(params[4]) };
        storedReceipt = String(params[9]);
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
              original: true,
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
        ]);
        return {
          rows: [
            {
              ...named,
              bootstrap: 'book-origin',
              release_head: sourceHead,
              release_digest: 'release',
              engine_checkpoint: 'original-checkpoint',
              receiver_receipt: sourceReceipt,
            },
          ],
        };
      }
      if (sql.includes('pg_try_advisory_xact_lock')) {
        if (sql.includes('($1,0)')) identitiesLocked.push(String(params[0]));
        return { rows: [{ locked: true }] };
      }
      if (sql.includes('pg_advisory_xact_lock_shared')) return { rows: [] };
      if (sql.includes('FROM search.discovery_generation g') || sql.includes('FROM core.partition_coverage topology'))
        return { rows: [{}], rowCount: 1 };
      throw new Error('Unaccounted publication SQL');
    },
  } as PoolClient;
  const open: Parameters<typeof publishDiscoveryBookView>[3] = async (copy) => {
    engineReads.push(copy.generation);
    return (proof) => proof.engine_checkpoint === checkpoint;
  };

  expect(await publishDiscoveryBookView(client, next, named, open)).toBe(false);
  expect(identitiesLocked).toEqual([discoveryIndexName(next.prefix, 2)]);
  expect(writes).toEqual([]);
  expect(stored.generation).toBe(1);

  checkpoint = 'original-checkpoint';
  sourceHead = 10;
  expect(await publishDiscoveryBookView(client, next, named, open)).toBe(false);
  expect(writes).toEqual([]);

  sourceHead = 11;
  expect(await publishDiscoveryBookView(client, next, named, open)).toBe(true);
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
    ],
  ]);
  expect(await publishDiscoveryBookView(client, old, named, open)).toBe(false);
  expect(engineReads).toEqual([2, 2, 2]);

  const renewal = { releaseHead: 11, releaseDigest: 'release', bootstrap: 'book-origin' };
  sourceReceipt = 'restored-receipt';
  checkpoint = 'other-checkpoint';
  expect(await publishDiscoveryBookView(client, next, named, open)).toBe(true);
  expect(await publishDiscoveryBookView(client, next, named, open, { ...renewal, bootstrap: 'other' })).toBe(false);
  expect(engineReads).toEqual([2, 2, 2]);
  expect(await publishDiscoveryBookView(client, next, named, open, renewal)).toBe(false);
  expect(renewals).toEqual([]);

  checkpoint = 'original-checkpoint';
  expect(await publishDiscoveryBookView(client, next, named, open, renewal)).toBe(true);
  expect(renewals).toEqual([[...writes[0]!.slice(0, 9), 'restored-receipt']]);
  expect(await publishDiscoveryBookView(client, next, named, open, renewal)).toBe(true);
  expect(renewals).toHaveLength(1);
  expect(writes).toHaveLength(1);

  let commitTag = 'ROLLBACK';
  const pool = {
    async connect() {
      return {
        release() {},
        async query(query: string | QueryConfig, params?: unknown[]) {
          const sql = typeof query === 'string' ? query : query.text;
          if (sql === 'COMMIT') return { command: commitTag, rows: [] };
          if (sql === 'BEGIN' || sql === 'ROLLBACK') return { command: sql, rows: [] };
          return client.query(sql, typeof query === 'string' ? params : query.values);
        },
      };
    },
  } as unknown as Pool;
  async function unexpectedEngineRead(): Promise<never> {
    throw new Error('The already-published Book view does not need a fresh engine observation');
  }
  const search = { request: unexpectedEngineRead, bulk: unexpectedEngineRead };
  const publish = () => publishBookViewAtCheckpoint(pool, search, next, named, Date.now() + 1000);
  await expect(publish()).rejects.toThrow('Discovery Book view publication did not commit');
  commitTag = 'COMMIT';
  expect(await publish()).toMatchObject({ published: true });
});
