import { DBOS } from '@dbos-inc/dbos-sdk';
import { expect, spyOn, test } from 'bun:test';
import type { Pool } from 'pg';
import { createKernelRuntimeDefaults } from '../../src/composition/runtime-defaults.ts';
import { composeSearchNativePorts } from '../../src/composition/search-native.ts';
import * as discovery from '../../src/search/account-discovery.ts';
import { readSearchConfig } from '../../src/search/config.ts';
import { discoveryIndexDefinition } from '../../src/search/discovery-documents.ts';
import { DISCOVERY_LIVE_GENERATIONS_SQL } from '../../src/search/generations.ts';
import { subjectIndexDefinition } from '../../src/search/indices.ts';
import { createSearchWorkModule } from '../../src/search/work.ts';
import { WORK_QUEUES } from '../../src/work/queues.ts';
import type { WorkContext, WorkService } from '../../src/work/registry.ts';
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
});

test.each([false, true])(
  'ordinary Search worker allocates Subject and mixed Discovery with Book rank opt-in %p',
  async (enabled) => {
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
        client: { applySchedules: async () => {} } as WorkContext['client'],
        env: workerTestEnv({
          OPENSEARCH_URL: engine.url.href,
          KERNEL_SEARCH_PREFIX: prefix,
          ...(enabled && { REZICS_BOOK_RANK_REQUEST_KEY: requestKey, REZICS_BOOK_RANK_RECEIPT_KEY: receiptKey }),
        }),
        queues: WORK_QUEUES,
        getAuthorization() {
          throw new Error('Unexpected authorization request');
        },
        addEffects() {},
        addService(service, options) {
          if (options?.servesOriginals) start = service;
        },
      });
      if (!start) throw new Error('Search did not register its indexing service');
      runner = await start();
      timeout = setTimeout(
        () => both.reject(new Error('Missing index allocation, received ' + [...allocations.keys()].join(', '))),
        2500,
      );
      await both.promise;
      expect(allocations.get('/launch-subjects-g1')?.settings).toEqual(subjectIndexDefinition().settings);
      expect(allocations.get('/launch-discovery-g1')?.settings).toEqual({
        ...discoveryIndexDefinition().settings,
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
      await DBOS.shutdown({ deregister: true });
    }
  },
);
