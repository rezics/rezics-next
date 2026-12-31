import { readExposure } from '../../src/access/gates/catalogue.ts';
import { createReleasedDiscoveryFixture } from '../support/released-discovery.ts';
import { afterAll, expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { createPool } from '../../src/database/pool.ts';
import { systemClock } from '../../src/clock.ts';
import { subjectGenerations } from '../../src/search/indices.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import { readSearchConfig } from '../../src/search/config.ts';
import { createSearchWorkModule } from '../../src/search/work.ts';
import { createDiscoveryProducerEntry } from '../../src/composition/discovery.ts';
import { createKernelRuntimeDefaults } from '../../src/composition/runtime-defaults.ts';
import { composeSearchNativeAccess, composeSearchNativePorts } from '../../src/composition/search-native.ts';
import { ConfigError, readConfig, startServer } from '../../src/server.ts';
import type { WorkContext, WorkService } from '../../src/work/registry.ts';
import { createWorkClient, type WorkClient } from '../../src/work/client.ts';
import { WORK_QUEUES } from '../../src/work/queues.ts';
import type { Effect, NativeEffect } from '../../src/events/effects.ts';
import { testReceiptKeysEnv } from '../support/receipt-keys.ts';
import { workerTestEnv } from '../support/worker-env.ts';

const databaseUrl = process.env.DATABASE_URL;
const searchUrl = process.env.OPENSEARCH_URL;
if (!databaseUrl || !searchUrl)
  throw new Error('DATABASE_URL and OPENSEARCH_URL must name the check database and node');
const search = createOpenSearch(searchUrl);
const key = () => randomBytes(32).toString('base64url');
const env = {
  DATABASE_URL: databaseUrl,
  KERNEL_ROUTE_KEY: key(),
  KERNEL_SESSION_KEYS: `1:${key()}`,
  ...testReceiptKeysEnv(),
  KERNEL_PORT: '0',
};
const searchWorkModule = createSearchWorkModule(
  createDiscoveryProducerEntry,
  createKernelRuntimeDefaults,
  undefined,
  composeSearchNativePorts,
  composeSearchNativeAccess,
);
// The enabled cases share a real empty-query control and one native publication lineage.
// Only the rebuild case changes that lineage. Its fixture owns both index families and the child.
let enabled: ReturnType<typeof publishedSearch> | undefined;
let owned: Awaited<ReturnType<typeof createReleasedDiscoveryFixture>> | undefined;
async function publishedSearch() {
  const fixture = await createReleasedDiscoveryFixture({ version: 1, search: 'native', searchWorker: 'owned-child' });
  owned = fixture;
  await fixture.setup.openFeatures(['search', 'search_advanced']);
  const native = fixture.search!;
  const witness = await fixture.createSubject('schema:Book', 'Search publication witness');
  await native.converge([witness], Date.now() + 300_000);
  return { native, prefix: native.indexPrefix, witness };
}
const configured = () => (enabled ??= publishedSearch());

afterAll(async () => {
  await owned?.close();
}, 180_000);

function refusal(changes: Record<string, string>, variable: string) {
  let error: unknown;
  try {
    readSearchConfig(changes);
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(ConfigError);
  expect((error as Error).message).toContain(variable);
}

type WorkServiceStart = Parameters<WorkContext['addService']>[0];
type SearchWorkHost = {
  context: WorkContext;
  services: WorkServiceStart[];
  effects: (Effect | NativeEffect)[];
  close(): Promise<void>;
};

/** Complete direct host for module-registration acceptance; only the SDK lifecycle is omitted. */
async function workHost(moduleEnv: Record<string, string | undefined>): Promise<SearchWorkHost> {
  const pool = createPool(databaseUrl!);
  const client: WorkClient = await createWorkClient(databaseUrl!, pool).catch(async (error) => {
    await pool.end();
    throw error;
  });
  const services: WorkServiceStart[] = [];
  const effects: (Effect | NativeEffect)[] = [];
  let closing: Promise<void> | undefined;
  const context: WorkContext = {
    pool,
    queues: WORK_QUEUES,
    client,
    env: { ...workerTestEnv(), ...env, ...moduleEnv },
    clock: systemClock,
    getAuthorization() {
      throw new Error('Search module registration does not consume worker authorization');
    },
    addEffects(registered) {
      effects.push(...registered);
    },
    addNativeEffects(registered) {
      effects.push(...registered);
    },
    addService(start) {
      services.push(start);
    },
  };
  return {
    context,
    services,
    effects,
    close() {
      return (closing ??= client.close().finally(() => pool.end()));
    },
  };
}

/** Registers Search against the complete real pool/client/clock/effects host. */
async function registered(moduleEnv: Record<string, string | undefined>): Promise<SearchWorkHost> {
  const host = await workHost(moduleEnv);
  try {
    await searchWorkModule.register(host.context);
    return host;
  } catch (error) {
    await host.close();
    throw error;
  }
}

const searchRequest = (origin: string, body: unknown) =>
  fetch(`${origin}/v1/subjects:search`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

test('search is configured by OPENSEARCH_URL and KERNEL_SEARCH_PREFIX', () => {
  expect(readSearchConfig({})).toBeUndefined();
  expect(readConfig(env).search).toBeUndefined();
  expect(readSearchConfig({ OPENSEARCH_URL: 'http://127.0.0.1:59200' })).toEqual({
    url: 'http://127.0.0.1:59200',
    prefix: 'rezics-',
  });
  expect(
    readConfig({ ...env, OPENSEARCH_URL: 'https://search.internal:9200', KERNEL_SEARCH_PREFIX: 'staging-' }).search,
  ).toEqual({ url: 'https://search.internal:9200', prefix: 'staging-' });
  const url = 'http://127.0.0.1:59200';
  const catalogue = (value: string) => ({ OPENSEARCH_URL: url, KERNEL_SEARCH_CATALOGUE_PROPERTIES: value });
  expect(readSearchConfig(catalogue('schema:wordCount,schema:keywords'))).toEqual({
    url,
    prefix: 'rezics-',
    catalogueProperties: ['schema:keywords', 'schema:wordCount'],
  });
  for (const value of ['', 'unknown', 'a:b,a:b', 'a:b,,b:c', Array.from({ length: 9 }, (_, i) => 'a:' + i).join(',')])
    refusal(catalogue(value), 'KERNEL_SEARCH_CATALOGUE_PROPERTIES');
  expect(readSearchConfig({ OPENSEARCH_URL: url, KERNEL_SEARCH_SUBJECT_SUBSCRIPTION_PROTOCOL: '0' })).toEqual({
    url,
    prefix: 'rezics-',
  });
  expect(readSearchConfig({ OPENSEARCH_URL: url, KERNEL_SEARCH_SUBJECT_SUBSCRIPTION_PROTOCOL: '1' })).toEqual({
    url,
    prefix: 'rezics-',
    subjectSubscriptionProtocol: 1,
  });
  refusal(
    { OPENSEARCH_URL: url, KERNEL_SEARCH_SUBJECT_SUBSCRIPTION_PROTOCOL: '2' },
    'KERNEL_SEARCH_SUBJECT_SUBSCRIPTION_PROTOCOL',
  );
  refusal({ OPENSEARCH_URL: 'search.internal' }, 'OPENSEARCH_URL');
  refusal({ OPENSEARCH_URL: 'ftp://search.internal' }, 'OPENSEARCH_URL');
  refusal({ OPENSEARCH_URL: 'http://127.0.0.1:59200', KERNEL_SEARCH_PREFIX: 'Bad Prefix' }, 'KERNEL_SEARCH_PREFIX');
});

test('a server without search configured answers search with index_not_ready', async () => {
  // Close the template pool before the enabled worker clones its isolated database.
  const pool = createPool(databaseUrl!);
  const opening = Bun.randomUUIDv7();
  let server: Awaited<ReturnType<typeof startServer>> | undefined;
  try {
    for (const group of ['search', 'search_advanced']) {
      if (!(await readExposure(pool, group, new Date(), Date.now() + 10_000)).open)
        await pool.query(
          `INSERT INTO access.exposure_opening ("group",valid,transaction_id)
           VALUES ($1,tstzrange('2000-01-01'::timestamptz,NULL,'[)'),$2)`,
          [group, opening],
        );
    }
    server = await startServer(readConfig(env));
    const response = await searchRequest(server.url.origin, { text: 'kokoro' });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: 'index_not_ready', retryable: true });
    expect(response.headers.get('retry-after')).toBe('1');
  } finally {
    try {
      await server?.stop();
    } finally {
      try {
        await pool.query('DELETE FROM access.exposure_opening WHERE transaction_id=$1', [opening]);
      } finally {
        await pool.end();
      }
    }
  }
}, 30_000);

test('the search work module starts the indexing runner only when search is configured', async () => {
  const disabled = await registered({});
  const disabledServices: WorkService[] = [];
  try {
    expect(disabled.services.length).toBeGreaterThan(0);
    expect(disabled.effects.map((effect) => effect.name).sort()).toEqual([
      'search_account_erasure',
      'search_erasure',
      'search_knowledge_publication',
      'search_trending_withdrawal',
    ]);
    expect(disabled.effects.every((effect) => effect.delivery === 'native')).toBe(true);
    for (const start of disabled.services) disabledServices.push(await start());
    expect(disabledServices.every((service) => !('pause' in service))).toBe(true);
  } finally {
    try {
      for (const service of [...disabledServices].reverse()) await service.stop();
    } finally {
      await disabled.close();
    }
  }
  const { native, prefix } = await configured();
  const stats = await native.workerStats();
  expect(stats.searchStarterInvocations).toBe(1);
  expect(stats.startedServices.search).toBeGreaterThan(0);
  expect(await subjectGenerations(search, prefix)).toEqual({ generations: [1], active: 1 });
}, 420_000);

test('a configured Search worker refuses a missing or malformed route key', async () => {
  const malformed = 'not-a-canonical-route-key';
  for (const routeKey of [undefined, malformed]) {
    const host = await workHost({
      OPENSEARCH_URL: searchUrl!,
      KERNEL_SEARCH_PREFIX: 'invalid-key-',
      KERNEL_ROUTE_KEY: routeKey,
    });
    let error: unknown;
    try {
      await searchWorkModule.register(host.context);
    } catch (caught) {
      error = caught;
    } finally {
      await host.close();
    }
    expect(error).toBeInstanceOf(ConfigError);
    expect((error as Error).message).toBe('Invalid or missing KERNEL_ROUTE_KEY');
    expect((error as Error).message).not.toContain(malformed);
    expect(host.services).toEqual([]);
  }
});

test('a server answers search and suggest from the index the worker feeds', async () => {
  const { native, witness } = await configured();
  const { origin } = await native.startDefaultSearchServer(() => {});
  const present = await searchRequest(origin, { text: 'Search publication witness' });
  expect(present.status).toBe(200);
  expect(await present.json()).toMatchObject({ subjects: [{ id: witness.id }], next: null });
  const searched = await searchRequest(origin, { text: 'kokoro' });
  expect(searched.status).toBe(200);
  const body = await searched.json();
  expect(body).toMatchObject({ subjects: [], next: null });
  for (const field of ['total', 'count', 'counts', 'lower_bound', 'estimate']) expect(body).not.toHaveProperty(field);
  const suggested = await fetch(`${origin}/v1/subjects:suggest?q=Koko`);
  expect(suggested.status).toBe(200);
  expect(await suggested.json()).toMatchObject({ subjects: [] });
}, 420_000);

test('the rebuild command builds the next generation and switches the alias', async () => {
  const { prefix, native } = await configured();
  expect(await native.rebuildFromCommand()).toEqual({
    generation: 2,
    previous: 1,
    discovery: { generation: 2, previous: 1 },
  });
  expect(await subjectGenerations(search, prefix)).toEqual({ generations: [1, 2], active: 2 });
}, 960_000);
