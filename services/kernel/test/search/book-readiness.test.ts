import { expect, test } from 'bun:test';
import type { Pool, QueryConfig } from 'pg';
import { readBookReadiness, recoverBookReadiness } from '../../src/search/book-readiness.ts';
import { observeDiscoveryShardCheckpoint } from '../../src/search/discovery-shard-custody.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import { CALENDAR_INDEX_FORMAT } from '../../src/search/release-search-calendar.ts';
import { DISCOVERY_FORMAT_MAPPING_FIELDS, discoveryIndexDefinition } from '../../src/search/discovery-documents.ts';
import { discoveryPhysicalTargetMatches } from '../../src/search/indices.ts';

const view = {
  prefix: 'native-',
  generation: 1,
  uuid: 'physical',
  incarnation: 'allocation',
  releaseHead: 1,
  releaseDigest: 'release',
  registration: 'book',
  consumer: 'book-consumer',
  definition: 'book-definition',
  bootstrap: 'original-bootstrap',
  receiverReceipt: 'original-receiver',
};
const index = 'native-discovery-g1';
const allocation = {
  [index]: {
    settings: { index: { uuid: view.uuid } },
    mappings: { _meta: { incarnation: view.incarnation, calendar_range_format: CALENDAR_INDEX_FORMAT } },
  },
};

function engine(position = 5, replica = true): OpenSearch {
  const primary = {
    routing: { primary: true, state: 'STARTED', node: 'primary-node', relocating_node: null },
    seq_no: { max_seq_no: position, local_checkpoint: position, global_checkpoint: position },
    retention_leases: { primary_term: 1 },
  };
  const copies = [
    primary,
    ...(replica ? [{ ...primary, routing: { ...primary.routing, primary: false, node: 'replica-node' } }] : []),
  ];
  return {
    async request<T>(method: string, path: string) {
      expect(method).toBe('GET');
      if (path === '/' + index) return { status: 200, body: allocation as T };
      expect(path).toBe('/' + index + '/_stats/docs');
      return {
        status: 200,
        body: {
          _shards: { total: 2, successful: copies.length, failed: 0 },
          indices: { [index]: { uuid: view.uuid, shards: { 0: copies } } },
        } as T,
      };
    },
    async bulk() {
      throw new Error('Readiness must not dispatch writes');
    },
  };
}

function database(
  views: readonly (typeof view | undefined)[],
  proof?: Record<string, unknown>,
  lockedReceipt?: string,
) {
  let read = 0;
  const substantive: string[] = [];
  const pool = {
    async connect() {
      return {
        async query(input: string | QueryConfig, params?: unknown[]) {
          const sql = typeof input === 'string' ? input : input.text;
          const values = typeof input === 'string' ? params : input.values;
          if (lockedReceipt && sql.includes('b.receiver_receipt,b.privacy_head_lineage')) {
            substantive.push('locked-view');
            return { rows: [{ receiver_receipt: lockedReceipt }] };
          }
          if (sql.includes('FROM search.discovery_book_view b')) {
            substantive.push('view');
            expect(values).toEqual([view.prefix]);
            const selected = views[read++];
            return { rows: selected ? [selected] : [] };
          }
          if (sql.startsWith('WITH input AS NOT MATERIALIZED')) {
            substantive.push('proof');
            expect(values).toEqual([
              view.prefix,
              view.generation,
              view.uuid,
              view.incarnation,
              null,
              view.registration,
              view.consumer,
              view.definition,
              true,
              false,
            ]);
            return { rows: proof ? [proof] : [] };
          }
          if (sql.includes('pg_try_advisory_xact_lock')) {
            substantive.push(lockedReceipt ? 'lock' : 'busy');
            return { rows: [{ locked: !!lockedReceipt }] };
          }
          if (sql === 'ROLLBACK') {
            substantive.push('rollback');
            return { rows: [] };
          }
          if (sql.startsWith('BEGIN') || sql === 'COMMIT') return { command: sql.split(' ')[0], rows: [] };
          throw new Error('Unexpected readiness query');
        },
        release() {},
      };
    },
  } as unknown as Pool;
  return { pool, substantive };
}

test('restore retries a busy publisher but cannot follow a replacement receipt', async () => {
  const db = database([view, view, { ...view, receiverReceipt: 'new-receiver' }]);
  const observed = await recoverBookReadiness(db.pool, engine(), view.prefix, Date.now() + 4000, async () => {
    throw new Error('A busy publisher cannot authorize repair');
  });
  expect(observed).toEqual({ status: 'waiting', reason: 'view-changed' });
  expect(db.substantive).toEqual(['view', 'busy', 'rollback', 'view', 'busy', 'rollback', 'view']);
  const raced = database([view], undefined, 'new-receiver');
  const held = await recoverBookReadiness(raced.pool, engine(), view.prefix, Date.now() + 2000, async () => {
    throw new Error('A changed receiver cannot authorize repair');
  });
  expect(held).toEqual({ status: 'waiting', reason: 'view-changed' });
  expect(raced.substantive).toEqual(['view', 'lock', 'locked-view']);
});

test('cold Book admission requires a matching published receiver and every searchable shard copy', async () => {
  const search = engine();
  const proof = {
    bootstrap: view.bootstrap,
    receiver_receipt: view.receiverReceipt,
    release_head: view.releaseHead,
    release_digest: view.releaseDigest,
    engine_checkpoint: await observeDiscoveryShardCheckpoint(search, view),
    can_replay: false,
    retention_current: true,
  };
  const check = (db: ReturnType<typeof database>, on: OpenSearch) =>
    readBookReadiness(db.pool, on, view.prefix, Date.now() + 2_000);

  const current = database([view, view], proof);
  expect(await check(current, search)).toEqual({
    status: 'ready',
    generation: 1,
    releaseHead: 1,
    releaseDigest: 'release',
  });
  expect(current.substantive).toEqual(['view', 'view', 'proof']);
  expect(await check(database([undefined]), search)).toEqual({ status: 'waiting', reason: 'missing-view' });
  expect(await check(database([view, { ...view, releaseHead: 2 }], proof), search)).toEqual({
    status: 'waiting',
    reason: 'view-changed',
  });
  expect(await check(database([view, view], { ...proof, receiver_receipt: 'other' }), search)).toEqual({
    status: 'waiting',
    reason: 'current-proof',
  });
  expect(await check(database([view, view], proof), engine(6))).toEqual({
    status: 'waiting',
    reason: 'current-proof',
  });
  expect(await check(database([view, view], proof), engine(5, false))).toEqual({
    status: 'waiting',
    reason: 'physical-checkpoint',
  });
});

test('Book ranking binds canonical mappings and the exact physical allocation in one observation', async () => {
  const mapping = discoveryIndexDefinition().mappings;
  const canonical = { ...mapping, _meta: { ...mapping._meta, incarnation: view.incarnation } };
  const requestPaths: string[] = [];
  let body: unknown = {
    [index]: { settings: { index: { uuid: view.uuid } }, mappings: canonical },
  };
  const search: OpenSearch = {
    async request<T>(method: string, path: string, _body: unknown, options?: Parameters<OpenSearch['request']>[3]) {
      expect(method).toBe('GET');
      expect(options?.query).toEqual({
        filter_path: `*.settings.index.uuid,${DISCOVERY_FORMAT_MAPPING_FIELDS},error,status`,
      });
      requestPaths.push(path);
      return { status: 200, body: body as T };
    },
    async bulk() {
      throw new Error('Rank admission must not dispatch writes');
    },
  };
  const check = () => discoveryPhysicalTargetMatches(search, view, 'canonical');
  expect(await check()).toBe(true);
  expect(requestPaths).toEqual(['/' + index]);

  for (const mappings of [
    { ...canonical, _meta: { ...canonical._meta, comparator: 'other-order' } },
    { ...canonical, _meta: { ...canonical._meta, incarnation: 'replacement-allocation' } },
    { ...canonical, properties: { ...canonical.properties, credited_names: { type: 'object' } } },
    { ...canonical, properties: { ...canonical.properties, facts: { type: 'nested' } } },
  ]) {
    body = { [index]: { settings: { index: { uuid: view.uuid } }, mappings } };
    expect(await check()).toBe(false);
  }

  body = { [index]: { settings: { index: { uuid: 'replacement-uuid' } }, mappings: canonical } };
  expect(await check()).toBe(false);
  body = { [index]: allocation[index], 'other-index': allocation[index] };
  await expect(check()).rejects.toThrow();
  expect(requestPaths).toEqual(Array(7).fill('/' + index));
});
