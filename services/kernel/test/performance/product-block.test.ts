import { expect, test } from 'bun:test';
import { readConfig, startServer } from '../../src/server.ts';
import { createOpenSearch } from '../../src/search/opensearch.ts';
import { bootstrapProfile } from '../../src/presentation/profiles.ts';
import { platformProfile } from '../../src/presentation/setup.ts';
import { accountDeletionRuntime } from '../support/account-deletion.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import {
  closeCommunityDrivers,
  communityFixtureRuntime,
  createCommunityDriver,
  restartWorker,
  worker,
} from '../community/community-driver.ts';
import { productWiki } from './support/product-wiki.ts';
import { productContent } from './support/product-content.ts';
import { captureProductBooks, seedProductBooks } from './support/product-books.ts';
import { settleJourneyEffects } from './support/settle-journey-effects.ts';

type Summary = { issued: number; correct: number; timely: number; published: boolean; continued: boolean };

// Explicit performance run only. One isolated database and Search prefix per offered block.
test.skipIf(!process.env.REZICS_PRODUCT_RATE)(
  'seven product journeys and the same cursor across publication',
  async () => {
    const rate = Number(process.env.REZICS_PRODUCT_RATE);
    if (!Number.isInteger(rate) || rate < 1 || rate > 1000) throw new Error('Invalid product rate');
    const url = process.env.OPENSEARCH_URL;
    if (!url) throw new Error('The product block needs native OpenSearch');
    const prefix = 'product-' + crypto.randomUUID().replaceAll('-', '').slice(0, 20) + '-';
    const search = createOpenSearch(url);
    const driver = await createCommunityDriver({ sharedSubject: true });
    let server: Awaited<ReturnType<typeof startServer>> | undefined;
    try {
      const fixture = await driver.provision();
      const { system } = communityFixtureRuntime();
      const pool = system.database.pool;
      const databaseUrl = pool.options.connectionString;
      if (!databaseUrl) throw new Error('Missing isolated Kernel database');
      await bootstrapProfile(pool, platformProfile());
      for (const feature of ['search', 'search_advanced']) {
        const response = await driver.request({
          method: 'POST',
          actor: fixture.subjectOwner,
          key: JSON.stringify(crypto.randomUUID()),
          path: '/v1/platform/exposure/' + feature + ':open',
        });
        expect(response.status, 'Open ' + feature).toBe(200);
      }
      console.info('Product setup: Wiki');
      const wiki = await productWiki(driver, fixture);
      console.info('Product setup: books');
      const expected = await seedProductBooks(driver, fixture);
      console.info('Product setup: discussion and chapter');
      const content = await productContent(driver, fixture);
      await settleJourneyEffects();
      // Begin native indexing with the complete setup population. No fixture write limits enter the listener.
      await worker.stop();
      await restartWorker({ url, prefix });
      const host = accountDeletionRuntime(system).auth.host;
      const { issuer, audience } = host.service.verifier;
      const env = workerTestEnv({
        DATABASE_URL: databaseUrl,
        KERNEL_PORT: '0',
        KERNEL_HOSTNAME: '127.0.0.1',
        KERNEL_SESSION_KEYS: [...system.tokenKeys.keys]
          .map(([id, key]) => id + ':' + Buffer.from(key).toString('base64url'))
          .join(','),
        KERNEL_ROUTE_KEY: Buffer.from(system.routeKey).toString('base64url'),
        KERNEL_WRITE_RATE_SECRET: crypto.randomUUID() + crypto.randomUUID(),
        AUTH_ISSUER: issuer,
        AUTH_AUDIENCE: audience,
        AUTH_JWKS_URL: issuer + '/.well-known/jwks.json',
        OPENSEARCH_URL: url,
        KERNEL_SEARCH_PREFIX: prefix,
        KERNEL_SEARCH_PRIMARY_SHARDS: '1',
        ...(process.env.REZICS_PRODUCT_SEARCH_PERMITS && {
          KERNEL_HTTP_SEARCH_PERMITS: process.env.REZICS_PRODUCT_SEARCH_PERMITS,
        }),
      });
      const config = readConfig(env);
      server = await startServer({
        ...config,
        auth: {
          issuer,
          audience,
          jwksUrl: issuer + '/.well-known/jwks.json',
          fetch: (input, init) => host.handler(new Request(input, init)),
        },
      });
      const origin = server.url.origin;
      console.info('Product setup: reference pages', { rate, searchPermits: config.httpSearchPermits ?? 'shared' });
      const books = await captureProductBooks(origin, expected);
      const input = { ...content, wiki, books, blockId: crypto.randomUUID() };
      const module = new URL('../../../../scripts/performance/product-native.mjs', import.meta.url);
      const { nativeProductBlock } = await import(module.href);
      const observed: Summary = await nativeProductBlock(pool, prefix, origin, input, rate);
      console.info('Product block', JSON.stringify(observed));
      expect(observed).toEqual({ issued: 100, correct: 100, timely: 100, published: true, continued: true });
    } finally {
      try {
        await server?.stop();
      } finally {
        try {
          await closeCommunityDrivers();
        } finally {
          const owned = await search.request<{ indices: { name: string }[] }>(
            'GET',
            '/_resolve/index/' + prefix + '*',
            undefined,
            { query: { expand_wildcards: 'all' } },
          );
          for (const { name } of owned.body.indices) {
            if (!name.startsWith(prefix)) throw new Error('Product cleanup escaped its owned prefix');
            await search.request('DELETE', '/' + name);
          }
        }
      }
    }
  },
  480_000,
);
