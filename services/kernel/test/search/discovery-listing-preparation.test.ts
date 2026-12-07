import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { Pool } from 'pg';
import { createDiscoveryProjection } from '../../src/search/account-discovery.ts';
import { prepareBoundedSortKeys } from '../../src/search/bounded-sort-keys.ts';
import {
  discoveryBulkBody,
  discoveryDocumentActions,
  discoveryDocumentId,
  discoveryIndexDefinition,
} from '../../src/search/discovery-documents.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import type { DiscoveryKey } from '../../src/search/discovery.ts';
import type { OpenSearch } from '../../src/search/opensearch.ts';
import type { SubjectListingSource, SubjectSnapshot } from '../../src/search/source.ts';

const id = '018f0000-0000-7000-8000-00a000000001';
const partition = 10;
const position = 9_007_199_254_740_997n;
const book: DiscoveryKey = { owner: 'semantic', kind: 'schema:Book', route: 160, id };
const oldKind: DiscoveryKey = { ...book, kind: 'schema:Person' };
const keys = [oldKind, book];
const target = { prefix: 'listing-', generation: 1, uuid: 'index-uuid', incarnation: 'incarnation' };
const index = target.prefix + 'discovery-g1';
const snapshot: SubjectSnapshot = {
  partition,
  position,
  subjects: [
    {
      id,
      type: book.kind,
      visibility: 'visible',
      redirect: null,
      securityRevision: 1,
      labels: [{ language: 'en', value: 'FIRST Book' }],
      aliases: [],
      descriptions: [],
      statements: [],
    },
  ],
};
const noRead = async (): Promise<never> => {
  throw new Error('Unexpected owner read');
};
function registryFor(source: SubjectSnapshot) {
  return createDiscoveryRegistry({
    release: bundledRelease,
    semantic: {
      source: { read: async () => source, readForIndex: async () => source, count: noRead },
      hydrate: noRead,
      icons: Object.fromEntries(Object.keys(bundledRelease.types).map((kind) => [kind, 'catalogue'])),
    },
    accounts: {
      source: { read: noRead, count: noRead, page: noRead },
      hydrate: noRead,
      labels: { en: 'Accounts' },
      icon: 'account',
    },
  });
}
const registry = registryFor(snapshot);

function engine(onAnalyze: () => Promise<void>): OpenSearch {
  return {
    async request<T>(...args: Parameters<OpenSearch['request']>) {
      const [method, path, body] = args;
      if (method === 'GET' && path === `/${index}/_mapping`)
        return { status: 200, body: { [index]: { mappings: discoveryIndexDefinition().mappings } } as T };
      expect([method, path, body]).toEqual([
        'POST',
        `/${index}/_analyze`,
        { normalizer: 'name_key', text: ['FIRST Book'] },
      ]);
      await onAnalyze();
      return {
        status: 200,
        body: { tokens: [{ token: 'first book', position: 0, start_offset: 0, end_offset: 10 }] } as T,
      };
    },
    async bulk() {
      throw new Error('Preparation must not submit writes');
    },
  };
}

test('ordinary Discovery starts name analysis while listing is outstanding and drains both on failure', async () => {
  const listed = Promise.withResolvers<Map<string, number>>();
  const analysisStarted = Promise.withResolvers<void>();
  const analyzed = Promise.withResolvers<void>();
  const listingFailure = new Error('listing failed');
  const search = engine(async () => {
    analysisStarted.resolve();
    await analyzed.promise;
    throw new Error('analyze failed');
  });
  const connect = () => {
    throw new Error('A failed preparation must not acquire writer custody');
  };
  const listing: SubjectListingSource = {
    read: async (home, ids) => {
      expect([home, ids]).toEqual([partition, [id]]);
      return listed.promise;
    },
  };
  const projection = createDiscoveryProjection({
    pool: { connect } as unknown as Pool,
    search,
    registry,
    listing,
    target,
  });
  const ordinary = projection.project(partition, keys, position);
  let failed = false;
  void ordinary.catch(() => {
    failed = true;
  });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      analysisStarted.promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Discovery waited for listing before starting analysis')), 1_000);
      }),
    ]);
    listed.reject(listingFailure);
    await Bun.sleep(0);
    expect(failed).toBe(false);
    analyzed.resolve();
    await expect(ordinary).rejects.toBe(listingFailure);
  } finally {
    clearTimeout(timer);
    listed.resolve(new Map());
    analyzed.resolve();
    await ordinary.catch(() => {});
  }
});

test('Discovery preparation preserves exact serial bulk bytes for both listed and unlisted Books', async () => {
  const search = engine(async () => {});
  const pool = { query: async () => ({ rows: [{ kind: oldKind.kind }] }) } as unknown as Pool;
  for (const counts of [new Map([[id, 4]]), new Map<string, number>()]) {
    const listingReads: [number, readonly string[]][] = [];
    const listing: SubjectListingSource = {
      read: async (home, ids) => {
        listingReads.push([home, ids]);
        return counts;
      },
    };
    const projection = createDiscoveryProjection({ pool, search, registry, listing, target });
    const actual = await projection.prepareRepair(id, position);
    expect(listingReads).toEqual([[partition, [id]]]);
    const expected = await prepareBoundedSortKeys(
      search,
      index,
      discoveryDocumentActions(registry, { owner: 'semantic', snapshot }, keys, counts),
    );
    expect(actual).toMatchObject([
      { op: 'delete', version: position },
      { op: 'index', version: position, document: { id, public_collection_count: counts.get(id) ?? 0 } },
    ]);
    expect(discoveryBulkBody(registry, index, actual)).toBe(discoveryBulkBody(registry, index, expected));
  }
  const listing = { read: async () => new Map([[id, -1]]) };
  const projection = createDiscoveryProjection({ pool, search, registry, listing, target });
  await expect(projection.prepareRepair(id, position)).rejects.toThrow('Invalid Subject discovery document');
});

test('Discovery can prepare versioned Book withdrawals while listing counts are unavailable', async () => {
  const hidden: SubjectSnapshot = {
    ...snapshot,
    subjects: snapshot.subjects.map((row) => ({ ...row, visibility: 'hidden' })),
  };
  const hiddenRegistry = registryFor(hidden);
  const pool = { query: async () => ({ rows: [{ kind: oldKind.kind }] }) } as unknown as Pool;
  const projection = createDiscoveryProjection({
    pool,
    search: engine(noRead),
    registry: hiddenRegistry,
    listing: { read: noRead },
    target,
  });

  const expected = discoveryDocumentActions(hiddenRegistry, { owner: 'semantic', snapshot: hidden }, keys);
  expect(expected.map(({ op, version }) => [op, version])).toEqual([
    ['delete', position],
    ['delete', position],
  ]);
  expect(await projection.prepareRepair(id, position)).toEqual(expected);
});

test('ordinary Discovery overlaps its admission reads and drains both before releasing custody', async () => {
  const nativeStarted = Promise.withResolvers<void>();
  const native = Promise.withResolvers<never>();
  const physicalStarted = Promise.withResolvers<void>();
  const physical = Promise.withResolvers<void>();
  const nativeFailure = new Error('Discovery generation query failed');
  const base = engine(async () => {});
  let unlocked = false;
  let returned = false;
  const pool = {
    async connect() {
      return {
        async query(sql: string) {
          if (sql.startsWith('WITH home AS')) return { rows: [] };
          if (sql.startsWith('SELECT index_uuid')) {
            nativeStarted.resolve();
            return native.promise;
          }
          if (sql.startsWith('SELECT pg_advisory_unlock')) {
            unlocked = true;
            return { rows: [{ unlocked: true }] };
          }
          throw new Error('Refused admission must not retain a copy intent');
        },
        release() {},
      };
    },
  } as unknown as Pool;
  const search: OpenSearch = {
    ...base,
    async request<T>(...args: Parameters<OpenSearch['request']>) {
      if (args[0] !== 'GET' || args[1] !== `/${index}`) return base.request<T>(...args);
      physicalStarted.resolve();
      await physical.promise;
      return { status: 404, body: {} as T };
    },
  };
  const projection = createDiscoveryProjection({
    pool,
    search,
    registry,
    listing: { read: async () => new Map() },
    target,
  });
  const running = projection.project(partition, [book], position);
  void running.catch(() => {
    returned = true;
  });
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.all([nativeStarted.promise, physicalStarted.promise]),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Discovery started only one admission read')), 1_000);
      }),
    ]);
    native.reject(nativeFailure);
    await Bun.sleep(0);
    expect(returned).toBe(false);
    expect(unlocked).toBe(false);
    physical.resolve();
    await expect(running).rejects.toBe(nativeFailure);
    expect(unlocked).toBe(true);
  } finally {
    clearTimeout(timeout);
    native.reject(nativeFailure);
    physical.resolve();
    await running.catch(() => {});
  }
});

test('ordinary Discovery requires covering Book settlement evidence', async () => {
  const attempt = crypto.randomUUID();
  const actionId = discoveryDocumentId(registry, book);
  const applied: string[] = [];
  let successor: { deleted: boolean; settled: boolean } | undefined;
  const client = {
    async query(sql: string | { name: string; values: [string, number, string] }) {
      if (typeof sql !== 'string') {
        expect(sql.name).toBe('search_settle_discovery_book_copy_groups_v2');
        const [prefix, generation, requested] = sql.values;
        expect([prefix, generation]).toEqual([target.prefix, target.generation]);
        expect(JSON.parse(requested)).toEqual([
          { group_no: 0, route: book.route, source_id: id, position: String(position), attempt },
        ]);
        applied.push('settlement');
        return { rows: [] };
      }
      if (sql.startsWith('WITH home AS')) return { rows: [] };
      if (sql.startsWith('SELECT pg_advisory_unlock')) return { rows: [{ unlocked: true }] };
      if (sql.startsWith('SELECT index_uuid'))
        return { rows: [{ index_uuid: target.uuid, incarnation: target.incarnation, state: 'active' }] };
      if (sql.includes('WITH intent AS')) {
        applied.push('intent');
        if (successor)
          return { rows: [{ retained: false, position: String(position + 1n), revision: '0', ...successor }] };
        return { rows: [{ retained: true, bookWriteAttempt: attempt }] };
      }
      throw new Error('Unexpected Discovery SQL');
    },
    release() {},
  };
  const pool = { connect: async () => client } as unknown as Pool;
  const base = engine(async () => {});
  const canonical = discoveryIndexDefinition().mappings;
  const mappings = { ...canonical, _meta: { ...canonical._meta, incarnation: target.incarnation } };
  const search: OpenSearch = {
    ...base,
    async request<T>(...args: Parameters<OpenSearch['request']>) {
      if (args[0] !== 'GET' || args[1] !== `/${index}`) return base.request<T>(...args);
      return {
        status: 200,
        body: {
          [index]: {
            settings: { index: { uuid: target.uuid } },
            mappings,
          },
        } as T,
      };
    },
    async bulkRaw<T>() {
      applied.push('visible');
      return {
        errors: false,
        items: [
          {
            index: {
              _index: index,
              _id: actionId,
              _version: String(position),
              _seq_no: 1,
              _primary_term: 1,
              _shards: { total: 1, successful: 1, failed: 0 },
              status: 201,
              result: 'created',
            },
          },
        ],
      } as T;
    },
  };
  const projection = createDiscoveryProjection({
    pool,
    search,
    registry,
    listing: { read: async () => new Map() },
    target,
  });
  await expect(projection.project(partition, [book], position)).rejects.toThrow(
    'Discovery write intent changed before settlement',
  );
  expect(applied).toEqual(['intent', 'visible', 'settlement']);
  for (const deleted of [false, true]) {
    applied.length = 0;
    successor = { deleted, settled: false };
    await expect(projection.project(partition, [book], position)).rejects.toThrow(
      'Discovery Book has a newer unsettled copy',
    );
    successor.settled = true;
    await expect(projection.project(partition, [book], position)).resolves.toBeUndefined();
    expect(applied).toEqual(['intent', 'intent']);
  }
});

test('Discovery repair requalifies a Book withdrawal only after its exact delete is visible', async () => {
  const action = { op: 'delete', id: discoveryDocumentId(registry, book), version: position } as const;
  const steps: string[] = [];
  const client = {
    async query(statement: string | { name: string; values: unknown[] }) {
      if (typeof statement !== 'string') {
        expect(statement.values).toEqual([
          book.route,
          id,
          target.prefix,
          target.generation,
          String(position),
          target.uuid,
          target.incarnation,
        ]);
        steps.push(statement.name);
        return { rows: [] };
      }
      if (statement.includes('WITH intent AS')) {
        steps.push('intent');
        return { rows: [{ retained: true, settled: false, deleted: true, position: String(position) }] };
      }
      if (statement.startsWith('SELECT index_uuid')) {
        return { rows: [{ index_uuid: target.uuid, incarnation: target.incarnation, state: 'active' }] };
      }
      if (statement.startsWith('SELECT pg_advisory_unlock')) return { rows: [{ unlocked: true }] };
      if (statement.startsWith('SELECT pg_advisory_lock')) return { rows: [] };
      if (statement.startsWith('UPDATE search.discovery_copy SET settled=true')) {
        steps.push('ordinary-copy-bit');
        return { rows: [] };
      }
      throw new Error('Unexpected Discovery repair SQL');
    },
    release() {},
  };
  const pool = { connect: async () => client } as unknown as Pool;
  const shards = { total: 1, successful: 1, failed: 0, skipped: 0 };
  const canonical = discoveryIndexDefinition().mappings;
  const mappings = { ...canonical, _meta: { ...canonical._meta, incarnation: target.incarnation } };
  let visible = true;
  let replacement = false;
  const search: OpenSearch = {
    bulk: noRead,
    async bulkRaw<T>(_body: string, options?: Parameters<NonNullable<OpenSearch['bulkRaw']>>[1]) {
      expect(options?.query?.refresh).toBe('wait_for');
      steps.push('delete');
      return {
        errors: false,
        items: [
          {
            delete: {
              _index: index,
              _id: action.id,
              _version: String(position),
              _seq_no: 1,
              _primary_term: 1,
              _shards: shards,
              status: 404,
              result: 'not_found',
            },
          },
        ],
      } as T;
    },
    async request<T>(method: string, path: string) {
      if (method === 'GET' && path === `/${index}`) {
        const uuid = replacement && steps.includes('search') ? 'replacement-uuid' : target.uuid;
        return { status: 200, body: { [index]: { settings: { index: { uuid } }, mappings } } as T };
      }
      if (method === 'POST' && path === `/${index}/_search`) {
        steps.push('search');
        return {
          status: 200,
          body: { timed_out: false, _shards: shards, hits: { hits: visible ? [{ _id: action.id }] : [] } } as T,
        };
      }
      throw new Error(`Unexpected Discovery repair request ${method} ${path}`);
    },
  };
  const projection = createDiscoveryProjection({ pool, search, registry, listing: { read: noRead }, target });

  await expect(projection.applyRepair([action])).rejects.toThrow('winner changed or is not visible');
  expect(steps.splice(0)).toEqual(['intent', 'delete', 'search']);
  visible = false;
  replacement = true;
  await expect(projection.applyRepair([action])).rejects.toThrow('physical incarnation is no longer writable');
  expect(steps.splice(0)).toEqual(['intent', 'delete', 'search']);
  replacement = false;
  expect(await projection.applyRepair([action])).toHaveLength(1);
  expect(steps).toEqual([
    'intent',
    'delete',
    'search',
    'search_settle_discovery_book_withdrawal_v1',
    'search_publish_discovery_book_withdrawal_v1',
  ]);
});
