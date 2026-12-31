import { expect, spyOn, test } from 'bun:test';
import type { Pool } from 'pg';
import { createKernelRuntimeDefaults } from '../../src/composition/runtime-defaults.ts';
import { composeSearchNativePorts } from '../../src/composition/search-native.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import * as discovery from '../../src/search/account-discovery.ts';
import { readSearchConfig } from '../../src/search/config.ts';
import type { DiscoveryServingObservation } from '../../src/search/default-discovery.ts';
import { discoveryIndexDefinition } from '../../src/search/discovery-documents.ts';
import { DISCOVERY_LIVE_GENERATIONS_SQL } from '../../src/search/generations.ts';
import type { SubjectHttpHit } from '../../src/search/http/discovery/subject.ts';
import {
  discoveryAlias,
  discoveryIndexName,
  readDiscoveryPhysicalIdentity,
  readIndexPrimaryShards,
  subjectAlias,
  subjectGenerations,
  subjectIndexDefinition,
  subjectIndexName,
} from '../../src/search/indices.ts';
import { createOpenSearch, OpenSearchError } from '../../src/search/opensearch.ts';
import { createSearchWorkModule } from '../../src/search/work.ts';
import { WORK_QUEUES } from '../../src/work/queues.ts';
import type { WorkContext, WorkService } from '../../src/work/registry.ts';
import { createReleasedDiscoveryFixture, discoveryKey, discoveryStatement } from '../support/released-discovery.ts';
import { workerTestEnv } from '../support/worker-env.ts';

const requestKey = 'Ab'.repeat(32);
const receiptKey = 'cD'.repeat(32);
const env = { OPENSEARCH_URL: 'http://127.0.0.1:9200' };

test('Book rank allocation requires two distinct 32-byte hex keys and retains only the opt-in', () => {
  const config = (request?: string, receipt?: string) =>
    readSearchConfig({ ...env, REZICS_BOOK_RANK_REQUEST_KEY: request, REZICS_BOOK_RANK_RECEIPT_KEY: receipt });
  const stock = { url: env.OPENSEARCH_URL, prefix: 'rezics-' };
  for (const [request, receipt] of [
    [undefined, undefined],
    [requestKey, undefined],
    [undefined, receiptKey],
    [requestKey, requestKey.toUpperCase()],
    ['zz'.repeat(32), receiptKey],
    [requestKey, '0'.repeat(63)],
    [requestKey + '\n', receiptKey],
  ])
    expect(config(request, receipt)).toEqual(stock);
  expect(config(requestKey, receiptKey)).toEqual({ ...stock, provisionBookRank: true });
  for (const value of ['0', '-1', '1.5', ' 2', '9007199254740992'])
    expect(() => readSearchConfig({ ...env, KERNEL_SEARCH_PRIMARY_SHARDS: value })).toThrow(
      'KERNEL_SEARCH_PRIMARY_SHARDS',
    );
  expect(readSearchConfig({ ...env, KERNEL_SEARCH_PRIMARY_SHARDS: '2' })).toEqual({ ...stock, primaryShards: 2 });
});

test.each([
  { hasKeys: false, shardSetting: undefined },
  { hasKeys: true, shardSetting: undefined },
  { hasKeys: true, shardSetting: '2' },
])(
  'ordinary Search worker allocates the configured Subject and Discovery layout %p',
  async ({ hasKeys, shardSetting }) => {
    const enabled = hasKeys && shardSetting === undefined;
    const settings = shardSetting === undefined ? {} : { number_of_shards: Number(shardSetting) };
    const prefix = 'launch-';
    const incarnation = crypto.randomUUID();
    const pool = {
      options: { max: 2 },
      query() {
        throw new Error('Unexpected pool query');
      },
      async connect() {
        return {
          async query(query: string | { text: string }) {
            const sql = typeof query === 'string' ? query : query.text;
            if (enabled && (sql === 'BEGIN' || sql === 'COMMIT')) return { command: sql, rows: [], rowCount: 0 };
            if (enabled && sql.startsWith('SELECT birth_tracking FROM search.book_rank_admission'))
              return { rows: [], rowCount: 0 };
            if (
              sql.includes('UPDATE search.public_preparation p SET') ||
              sql.includes('UPDATE search.scope_preparation p SET')
            )
              return { rows: [], rowCount: 0 };
            if (sql !== DISCOVERY_LIVE_GENERATIONS_SQL) throw new Error('Unexpected generation query');
            const rows = [{ prefix, generation: 1, incarnation, uuid: null, kinds: [], state: 'allocated' }];
            return { rows, rowCount: rows.length };
          },
          release() {},
        };
      },
    } as unknown as Pool;
    const registry = spyOn(discovery, 'nativeDiscoveryRegistry').mockResolvedValue({ entries: [] } as never);
    type Allocation = { settings: Record<string, unknown> };
    const allocations = new Map<string, Allocation>();
    const both = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const engine = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      async fetch(request) {
        const path = new URL(request.url).pathname;
        if (request.method === 'GET' && path === '/_resolve/index/launch-subjects*')
          return Response.json({ indices: [], aliases: [], data_streams: [] });
        if (request.method === 'GET' && path === '/launch-discovery-g1')
          return Response.json({ status: 404 }, { status: 404 });
        if (request.method === 'PUT' && ['/launch-subjects-g1', '/launch-discovery-g1'].includes(path)) {
          allocations.set(path, (await request.json()) as Allocation);
          if (allocations.size === 2) both.resolve();
          await release.promise;
          return Response.json({ acknowledged: true });
        }
        both.reject(new Error('Unexpected worker request ' + request.method + ' ' + path));
        return new Response(null, { status: 400 });
      },
    });
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let runner: WorkService | undefined;
    try {
      const work = createSearchWorkModule(
        ({ subjects }) => ({ subjects, metadataProducers: {} }) as never,
        createKernelRuntimeDefaults,
        undefined,
        composeSearchNativePorts,
        () => ({ authenticate() {}, authorize() {} }) as never,
      );
      let start: Parameters<WorkContext['addService']>[0] | undefined;
      await work.register({
        pool,
        clock: () => new Date(),
        client: { getSchedule: async () => null } as unknown as WorkContext['client'],
        env: workerTestEnv({
          OPENSEARCH_URL: engine.url.href,
          KERNEL_SEARCH_PREFIX: prefix,
          KERNEL_SEARCH_PRIMARY_SHARDS: shardSetting,
          ...(hasKeys && { REZICS_BOOK_RANK_REQUEST_KEY: requestKey, REZICS_BOOK_RANK_RECEIPT_KEY: receiptKey }),
        }),
        queues: WORK_QUEUES,
        getAuthorization() {
          throw new Error('Unexpected authorization request');
        },
        addEffects() {},
        addNativeEffects() {},
        addService(service) {
          // The configured runner starts after the independent native consumers.
          start = service;
        },
      });
      if (!start) throw new Error('Search did not register its indexing service');
      runner = await start();
      expect(runner).toHaveProperty('refresh');
      timeout = setTimeout(
        () => both.reject(new Error('Missing index allocation, received ' + [...allocations.keys()].join(', '))),
        2500,
      );
      await both.promise;
      expect(allocations.get('/launch-subjects-g1')?.settings).toEqual({
        ...(subjectIndexDefinition().settings as Record<string, unknown>),
        ...settings,
      });
      expect(allocations.get('/launch-discovery-g1')?.settings).toEqual({
        ...discoveryIndexDefinition().settings,
        ...settings,
        ...(enabled && { 'index.search.concurrent_segment_search.mode': 'none' }),
      });
    } finally {
      clearTimeout(timeout);
      const draining = runner?.stopAdmission?.();
      release.resolve();
      await draining;
      await runner?.stop();
      await engine.stop(true);
      registry.mockRestore();
    }
  },
);

test('two primary shards publish the native Subject and Discovery generations', async () => {
  const fixture = await createReleasedDiscoveryFixture({ version: 1, search: 'native', searchPrimaryShards: 2 });
  try {
    await fixture.setup.openFeatures(['search', 'search_advanced']);
    const text = 'shardlayoutnative';
    const books = [await fixture.createSubject('schema:Book', text), await fixture.createSubject('schema:Book', text)];
    const ids = books.map(({ id }) => id).sort();
    const search = createOpenSearch(process.env.OPENSEARCH_URL!);
    const prefix = fixture.search!.indexPrefix;
    const deadline = Date.now() + 180_000;
    for (const alias of [subjectAlias(prefix), discoveryAlias(prefix)]) {
      let physical: string | undefined;
      while (Date.now() < deadline) {
        try {
          const { body } = await search.request<{
            _shards: { total: number; failed: number };
            hits: { hits: { _index: string; _source: { id: string } }[] };
          }>('POST', `/${alias}/_search`, { size: 2, query: { terms: { id: ids } } });
          const hits = body.hits.hits;
          const target = hits[0]?._index;
          if (target && hits.length === ids.length && hits.every(({ _index }) => _index === target)) {
            expect(hits.map(({ _source }) => _source.id).sort()).toEqual(ids);
            expect(body._shards).toMatchObject({ total: 2, failed: 0 });
            physical = target;
            break;
          }
        } catch (error) {
          if (!(error instanceof OpenSearchError) || error.status !== 404) throw error;
        }
        await Bun.sleep(250);
      }
      if (!physical) throw new Error('Both Books must appear on ' + alias);
      expect(await readIndexPrimaryShards(search, physical)).toBe(2);
    }
    await fixture.catchUp(books);
    const query = { text, filter: { type: { in: ['schema:Book'] } }, sort: 'id', limit: 1 };
    const first = await fixture.request('anonymous', 'POST', '/v1/subjects:search', query);
    expect(first.status).toBe(200);
    expect((first.body.subjects as { id: string }[]).map(({ id }) => id)).toEqual(ids.slice(0, 1));
    expect(typeof first.body.next).toBe('string');
    const second = await fixture.request('anonymous', 'POST', '/v1/subjects:search', {
      ...query,
      cursor: first.body.next,
    });
    expect(second.status).toBe(200);
    expect((second.body.subjects as { id: string }[]).map(({ id }) => id)).toEqual(ids.slice(1));
    expect(second.body.next).toBeNull();
  } finally {
    await fixture.close();
  }
}, 300_000);

test('Search rebuild switches both families to two primary shards and preserves current Book disclosure', async () => {
  const fixture = await createReleasedDiscoveryFixture({ version: 1, search: 'native', searchWorker: 'owned-child' });
  try {
    const native = fixture.search!;
    const prefix = native.indexPrefix;
    const engine = createOpenSearch(process.env.OPENSEARCH_URL!);
    await fixture.setup.openFeatures(['search', 'search_advanced']);
    const tag = await fixture.createSubject('skos:Concept', 'Shard migration Books');
    const text = 'shardmigrationbook';
    const statements = {
      'schema:keywords': [discoveryStatement('schema:keywords', tag.id)],
      'schema:wordCount': [discoveryStatement('schema:wordCount', { amount: '+100000', unit: '1' })],
    };
    const books = [
      await fixture.createSubject('schema:Book', text, statements),
      await fixture.createSubject('schema:Book', text, statements),
    ];
    const ids = books.map(({ id }) => id).sort();
    const query = {
      representation: 'discovery-v1',
      text,
      filter: {
        and: [
          { type: { in: ['schema:Book'] } },
          { statement: { property: 'schema:keywords', in: [tag.id] } },
          { statement: { property: 'schema:wordCount', range: { gte: 100_000, unit: '1' } } },
        ],
      },
      limit: 1,
    };
    const observations: DiscoveryServingObservation[] = [];
    async function send(cursor?: string, limit = 1) {
      const before = observations.length;
      const response = await fetch(new URL('/v1/subjects:search', origin), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...query, limit, ...(cursor === undefined ? {} : { cursor }) }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await response.json()) as {
        hits?: SubjectHttpHit[];
        next?: string | null;
        bookDisclosureChecked?: true;
        code?: string;
      };
      return { status: response.status, body, serving: observations.slice(before) };
    }
    async function firstPage(expected: string[], limit = 1) {
      const deadline = Date.now() + 90_000;
      do {
        const { status, body } = await send(undefined, limit);
        if (status === 200) {
          expect(body.bookDisclosureChecked).toBe(true);
          expect(body.hits?.map(({ key }) => key.id)).toEqual(expected);
          return body;
        }
        expect([
          [503, 'index_not_ready'],
          [409, 'search_restart_required'],
        ]).toContainEqual([status, body.code!]);
        await Bun.sleep(250);
      } while (Date.now() < deadline);
      throw new Error('Current Book Search did not settle');
    }
    async function observeAliases(subject: number, discovery: number, shards: number, expected: string[], waitMs = 0) {
      const deadline = Date.now() + waitMs;
      for (const [alias, physical] of [
        [subjectAlias(prefix), subjectIndexName(prefix, subject)],
        [discoveryAlias(prefix), discoveryIndexName(prefix, discovery)],
      ] as const) {
        let covered = false;
        do {
          try {
            const { body } = await engine.request<{
              _shards: { total: number; failed: number };
              hits: { hits: { _index: string; _source: { id: string } }[] };
            }>('POST', `/${alias}/_search`, { size: ids.length, query: { terms: { id: ids } } });
            const matches = body.hits.hits.map(({ _source }) => _source.id).sort();
            if (matches.join() === expected.join() && body.hits.hits.every(({ _index }) => _index === physical)) {
              expect(body._shards).toMatchObject({ total: shards, failed: 0 });
              covered = true;
              break;
            }
          } catch (error) {
            if (!(error instanceof OpenSearchError) || error.status !== 404) throw error;
          }
          if (Date.now() < deadline) await Bun.sleep(250);
        } while (Date.now() < deadline);
        if (!covered) throw new Error('Expected exact current originals on ' + alias);
        expect(await readIndexPrimaryShards(engine, physical)).toBe(shards);
      }
    }
    await observeAliases(1, 1, 1, ids, 150_000);
    // The worker and HTTP server apply the target configuration while the old copies still serve.
    await native.restart(2);
    const origin = await native.startDefaultSearchServer((event) => observations.push(event));
    const old = await firstPage(ids.slice(0, 1));
    expect(typeof old.next).toBe('string');
    // Each reader gets one continuation attempt. Keep the first cursor unused until Book moves.
    const held = await send();
    expect(held.status).toBe(200);
    expect(held.body.bookDisclosureChecked).toBe(true);
    expect(held.body.hits?.map(({ key }) => key.id)).toEqual(ids.slice(0, 1));
    expect(typeof held.body.next).toBe('string');
    expect(held.body.next).not.toBe(old.next);
    console.info('Search shard cutover source verified');

    let observed = '';
    let reading: Promise<void> | undefined;
    const observeProgress = async () => {
      const [subjects, discovery, preparation] = await Promise.all([
        subjectGenerations(engine, prefix),
        fixture.inspect(
          `SELECT g.generation,g.state,p.owner,count(*) FILTER(WHERE p.complete)::int AS complete
             FROM search.discovery_generation g LEFT JOIN search.discovery_population p
               USING (prefix,generation)
            WHERE g.prefix=$1 GROUP BY g.generation,g.state,p.owner ORDER BY g.generation,p.owner`,
          [prefix],
        ),
        fixture.inspect(
          `SELECT kind,locator->>'generation' AS generation,locator->>'phase' AS phase
             FROM search.public_preparation WHERE prefix=$1 AND kind='population' ORDER BY id`,
          [prefix],
        ),
      ]);
      const state = JSON.stringify({ subjects, discovery: discovery.rows, preparation: preparation.rows });
      if (state === observed) return;
      observed = state;
      console.info('Search shard cutover progress', state);
    };
    const timer = setInterval(() => {
      reading ??= observeProgress()
        .catch(() => console.info('Search shard cutover progress unavailable'))
        .finally(() => {
          reading = undefined;
        });
    }, 15_000);
    let rebuilt: Awaited<ReturnType<typeof native.rebuildFromCommand>>;
    try {
      rebuilt = await native.rebuildFromCommand();
    } catch (error) {
      await observeProgress().catch(() => {});
      throw error;
    } finally {
      clearInterval(timer);
      await reading;
    }
    expect(rebuilt).toEqual({ previous: 1, generation: 2, discovery: { previous: 1, generation: 2 } });
    await observeAliases(rebuilt.generation, rebuilt.discovery.generation, 2, ids);
    console.info('Search shard cutover successors verified');
    // The shared alias can switch before the independently published Book view.
    function expectRestart(result: Awaited<ReturnType<typeof send>>) {
      expect(result.serving.filter(({ stage }) => stage === 'allocation')).toEqual([
        expect.objectContaining({ result: 'book-view', generation: rebuilt.discovery.generation }),
      ]);
      expect([result.status, result.body.code]).toEqual([409, 'search_restart_required']);
      expect(result.body.hits).toBeUndefined();
      expect(result.body.next).toBeUndefined();
    }
    const transition = await send(held.body.next!);
    const allocation = transition.serving.filter(({ stage }) => stage === 'allocation');
    if (allocation[0]?.generation === rebuilt.discovery.previous) {
      expect(allocation).toEqual([expect.objectContaining({ result: 'book-view' })]);
      expect(transition.status).toBe(200);
      expect(transition.serving).toContainEqual(
        expect.objectContaining({ stage: 'final', result: 'finished', generation: rebuilt.discovery.previous }),
      );
      expect(transition.body.bookDisclosureChecked).toBe(true);
      expect(transition.body.hits).toHaveLength(1);
      expect(transition.body.hits?.[0]).toMatchObject({
        key: { owner: 'semantic', kind: 'schema:Book', id: ids[1] },
        summary: { kind: 'subject', value: { type: 'schema:Book', id: ids[1] } },
        matchEvidence: { state: 'current', source: { id: ids[1] } },
      });
      expect(transition.body.next).toBeNull();
    } else expectRestart(transition);

    const target = await readDiscoveryPhysicalIdentity(
      engine,
      discoveryIndexName(prefix, rebuilt.discovery.generation),
      discoveryAlias(prefix),
    );
    if (!target?.incarnation) throw new Error('Missing Discovery successor identity');
    const bookDeadline = Date.now() + 180_000;
    for (;;) {
      const { rowCount } = await fixture.inspect(
        `SELECT 1 FROM search.discovery_book_view
         WHERE partition_no=0 AND prefix=$1 AND generation=$2 AND release_digest=$3
           AND index_uuid=$4 AND incarnation=$5`,
        [prefix, rebuilt.discovery.generation, fixture.release.digest, target.uuid, target.incarnation],
      );
      if (rowCount === 1) break;
      if (Date.now() >= bookDeadline) throw new Error('Book view did not select the two-shard successor');
      await Bun.sleep(250);
    }
    expectRestart(await send(old.next!));
    const first = await firstPage(ids.slice(0, 1));
    expect(typeof first.next).toBe('string');
    const second = await send(first.next!);
    expect(second.status).toBe(200);
    expect(second.body.bookDisclosureChecked).toBe(true);
    expect(second.body.hits?.map(({ key }) => key.id)).toEqual(ids.slice(1));
    expect(second.body.next).toBeNull();

    await fixture.grant('editor', ['moderation:hide'], GLOBAL_CONTEXT);
    await native.backgroundWork('paused');
    try {
      await fixture.renewCredential('editor', 60_000);
      const hidden = await fixture.request(
        'editor',
        'POST',
        '/v1/subjects/' + ids[0] + ':hide',
        { reason: 'Shard replacement withdrawal control' },
        discoveryKey(),
      );
      expect(hidden.status).toBe(200);
      await observeAliases(rebuilt.generation, rebuilt.discovery.generation, 2, ids);
      const current = await send(undefined, 10);
      if (current.status === 200) expect(current.body.hits?.map(({ key }) => key.id)).toEqual(ids.slice(1));
      else {
        expect([
          [503, 'index_not_ready'],
          [409, 'search_restart_required'],
        ]).toContainEqual([current.status, current.body.code!]);
        expect(current.body.hits).toBeUndefined();
      }
    } finally {
      await native.backgroundWork('running');
    }
    const settled = await firstPage(ids.slice(1), 10);
    expect(settled.next).toBeNull();
    await observeAliases(rebuilt.generation, rebuilt.discovery.generation, 2, ids.slice(1), 30_000);
  } finally {
    await fixture.close();
  }
}, 840_000);
