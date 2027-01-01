import { expect, test } from 'bun:test';
import { readConfig, startServer } from '../../src/server.ts';
import { freezeProductTemplate } from './support/product-restoration.ts';
import { bootstrapProfile } from '../../src/presentation/profiles.ts';
import { platformProfile } from '../../src/presentation/setup.ts';
import { accountDeletionRuntime } from '../support/account-deletion.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import {
  closeCommunityDrivers,
  communityFixtureRuntime,
  createCommunityDriver,
} from '../community/community-driver.ts';
import { productWiki } from './support/product-wiki.ts';
import { productContent, signInReaders } from './support/product-content.ts';
import { captureProductBooks, seedProductBooks } from './support/product-books.ts';
import { settleJourneyEffects } from './support/settle-journey-effects.ts';
import { observeProductReads } from './support/product-reads.ts';

type Summary = { scheduleComplete: boolean; issued: number; correct: number; timely: number; published: boolean; continued: boolean };

// Explicit performance run only. One isolated database and Search prefix per offered block.
const offer = process.env.REZICS_PRODUCT_RATE;
for (const rate of (offer ?? '0').split(',').map(Number))
  test.skipIf(!offer)(
    'seven product journeys and the same cursor across publication at ' + rate + '/s',
    async () => {
      if (!Number.isInteger(rate) || rate < 1 || rate > 1000) throw new Error('Invalid product rate');
      const url = process.env.OPENSEARCH_URL;
      if (!url) throw new Error('The product block needs native OpenSearch');
      const permits = process.env.REZICS_PRODUCT_SEARCH_PERMITS;
      const arms = permits === 'paired' ? [undefined, '8', '8', undefined] : [permits];
      const driver = await createCommunityDriver({ sharedSubject: true });
      try {
        const fixture = await driver.provision();
        const { system } = communityFixtureRuntime();
        const pool = system.database.pool;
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
        const template = await freezeProductTemplate();
        const blockId = crypto.randomUUID();
        const writeSecret = crypto.randomUUID() + crypto.randomUUID();
        const scores: Summary[] = [];
        let reference: Awaited<ReturnType<typeof captureProductBooks>> | undefined;
        for (const searchPermits of arms) {
          console.info('Product restore', { rate, arm: scores.length + 1, searchPermits: searchPermits ?? 'shared' });
          const arm = await template.restore(url);
          const { databaseUrl, prefix } = arm;
          let server: Awaited<ReturnType<typeof startServer>> | undefined;
          try {
            const host = accountDeletionRuntime(system).auth.host;
            const { issuer, audience } = host.service.verifier;
            const env = workerTestEnv({
              DATABASE_URL: databaseUrl,
              KERNEL_PORT: '0',
              KERNEL_HTTP_PERMITS: '32',
              KERNEL_HTTP_POOL_SIZE: '40',
              KERNEL_HOSTNAME: '127.0.0.1',
              KERNEL_SESSION_KEYS: [...system.tokenKeys.keys]
                .map(([id, key]) => id + ':' + Buffer.from(key).toString('base64url'))
                .join(','),
              KERNEL_ROUTE_KEY: Buffer.from(system.routeKey).toString('base64url'),
              KERNEL_WRITE_RATE_SECRET: writeSecret,
              AUTH_ISSUER: issuer,
              AUTH_AUDIENCE: audience,
              AUTH_JWKS_URL: issuer + '/.well-known/jwks.json',
              OPENSEARCH_URL: url,
              KERNEL_SEARCH_PREFIX: prefix,
              KERNEL_SEARCH_PRIMARY_SHARDS: '1',
              ...(searchPermits && { KERNEL_HTTP_SEARCH_PERMITS: searchPermits }),
            });
            const config = readConfig(env);
            const reads = process.env.REZICS_PRODUCT_READS === '1' ? observeProductReads() : undefined;
            server = await startServer({
              ...config,
              ...(reads && { observeHttp: reads.attach }),
              auth: {
                issuer,
                audience,
                jwksUrl: issuer + '/.well-known/jwks.json',
                fetch: (input, init) => host.handler(new Request(input, init)),
              },
            });
            const origin = server.url.origin;
            console.info('Product setup: reference pages', {
              rate,
              permits: config.httpPermits,
              connections: config.httpPoolSize,
              searchPermits: config.httpSearchPermits ?? 'shared',
            });
            const books = await captureProductBooks(origin, reference ?? expected);
            reference ??= books;
            const input = { ...content, accounts: await signInReaders(content.accounts), wiki, books, blockId };
            const before = await settleJourneyEffects(arm.pool);
            const started = performance.now();
            const module = new URL('../../../../scripts/performance/product-native.mjs', import.meta.url);
            const { nativeProductBlock } = await import(module.href);
            const observed: Summary = await nativeProductBlock(
              databaseUrl,
              prefix,
              origin,
              input,
              rate,
              server.load,
              reads,
            );
            const completed = performance.now();
            const after = await settleJourneyEffects(arm.pool);
            console.info(
              'Product block',
              JSON.stringify({
                rate,
                arm: scores.length + 1,
                searchPermits: searchPermits ?? 'shared',
                ...observed,
                before,
                after,
                observationMs: completed - started,
                drainMs: performance.now() - completed,
              }),
            );
            scores.push(observed);
          } finally {
            try {
              await server?.stop();
            } finally {
              await arm.close();
            }
          }
        }
        // Score both orders even when the first arm loses an arrival or a publication.
        expect(scores).toEqual(
          arms.map(() => ({ scheduleComplete: true, issued: 100, correct: 100, timely: 100, published: true, continued: true })),
        );
      } finally {
        await closeCommunityDrivers();
      }
    },
    process.env.REZICS_PRODUCT_SEARCH_PERMITS === 'paired' ? 2_400_000 : 720_000,
  );
