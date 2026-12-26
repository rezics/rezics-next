import { createKernelWithRetainedReactionSets } from '../support/retained-reaction-policy.ts';
import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { bundledRelease } from '@rezics/definitions/bundled';
import { ABOUT_POST } from '@rezics/definitions/about-post';
import { BOOK_CATALOGUE_TYPES } from '@rezics/definitions/contract';
import { fromPlainText } from '@rezics/document';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { installIdentityEpochBootstrap } from '../../src/semantic/identity-epoch-bootstrap-install.ts';
import { PLATFORM_RESOURCE } from '../../src/access/bootstrap-governance.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/votes.ts';
import { readConfig, startServer } from '../../src/server.ts';
import { createWorkClient } from '../../src/work/client.ts';
import { builtinCollectionId } from '../../src/library/builtin-identity.ts';
import { CANONICAL_SOURCE_WORKFLOW } from '../../src/library/canonical-source-store.ts';
import { OWNER_INDEX_WORKFLOW } from '../../src/library/owner-index-work.ts';
import type { DiscoveryServingObservation } from '../../src/search/default-discovery.ts';
import { discoveryConsumer } from '../../src/search/consumer-name.ts';
import { discoveryGenerations } from '../../src/search/generations.ts';
import { createOpenSearch, type OpenSearch } from '../../src/search/opensearch.ts';
import type { FeedItem, FeedPage } from '../../src/content/feed-contract.ts';
import { createSemanticDriver, type SemanticOutcomeDriver } from '../semantic/outcome-driver.ts';
import { workerTestEnv } from '../support/worker-env.ts';
import { readOutcomeDiscoveryFinalization, startOutcomeWorkerProcess } from '../search/support/outcome-rpc.ts';
import { createKernel, type KernelDependencies } from '../../src/http/kernel.ts';
import { ProblemError } from '../../src/http/problem.ts';
import { createFeedActivityStore } from '../../src/content/feed-activity.ts';
import { decodeFeedCursor, feedBinding, fingerprint } from '../../src/content/feed-cursor.ts';
import { withBoundedReadOnlyTransaction } from '../../src/database/pool.ts';
import { isHomeViewCursor } from '../../src/search/home-ordered-view.ts';
import { lockHomeOrderRead } from '../../src/search/home-order-lock.ts';
import { decode } from '../../src/search/public-filter-codec.ts';
import type { PublicFilterQueriedObservation } from '../../src/search/public-filter-consumer-contract.ts';
import { stepRetainedObservationErasure } from '../../src/search/public-filter-custody.ts';

const normalFixtureWaitMs = 150_000;
const mixedHomeSetupWaitMs = process.env.REZICS_MIXED_HOME_EXTENDED_SETUP === '1' ? 600_000 : normalFixtureWaitMs;

async function eventually<T>(
  read: () => Promise<T | undefined>,
  onTimeout?: () => void,
  waitMs = normalFixtureWaitMs,
  intervalMs = 100,
): Promise<T> {
  const end = Date.now() + waitMs;
  while (Date.now() < end) {
    const result = await read();
    if (result !== undefined) return result;
    await Bun.sleep(intervalMs);
  }
  onTimeout?.();
  throw new Error('Default feed native sources did not become ready');
}

function subjectReactions(item: FeedItem | undefined) {
  return item?.key.owner === 'semantic' && 'subjectReactions' in item.summary
    ? item.summary.subjectReactions
    : undefined;
}

function reportMixedHomeFinalization(output: string, prefix: string) {
  let latest: Record<string, unknown> | undefined;
  let lastOutcome: Record<string, unknown> | undefined;
  let maintenanceFailure: string | undefined;
  for (const line of output.split(/\r?\n/)) {
    if (line.includes('Discovery maintenance failed')) maintenanceFailure = line.slice(0, 300);
    const event = readOutcomeDiscoveryFinalization(line, prefix);
    if (!event) continue;
    latest = event;
    if (event.outcome) lastOutcome = event;
  }
  console.info('Mixed Home worker finalization', JSON.stringify({ latest, lastOutcome, maintenanceFailure }));
}

async function readMixedDiscoveryProgress(databaseUrl: string, prefix: string) {
  const pool = new Pool({ connectionString: databaseUrl, max: 1, connectionTimeoutMillis: 1_500 });
  try {
    return await withBoundedReadOnlyTransaction(pool, Date.now() + 1_500, async (client) => {
      const result = await client.query<{ generation: string }>(
        `SELECT g.generation::text, g.state, g.index_uuid IS NOT NULL AS index_assigned,
                p.owner, count(p.partition_no)::int AS homes,
                count(*) FILTER (WHERE p.complete)::int AS scanned,
                count(*) FILTER (WHERE p.native_complete)::int AS native_complete,
                count(*) FILTER (WHERE p.certified)::int AS certified,
                count(*) FILTER (WHERE p.continuation IS NOT NULL)::int AS with_continuation,
                coalesce(sum(p.indexed), 0)::text AS indexed_rows
         FROM search.discovery_generation g
         LEFT JOIN search.discovery_population p ON p.prefix=g.prefix AND p.generation=g.generation
         WHERE g.partition_no=0 AND g.prefix=$1 AND g.state<>'retired'
         GROUP BY g.generation, g.state, g.index_uuid, p.owner
         ORDER BY g.generation, p.owner`,
        [prefix],
      );
      const generations = [...new Set(result.rows.map((row) => row.generation))];
      if (!generations.length) return result.rows;
      // Read the exact native replay checkpoints for the same generations as the population snapshot.
      const replay = await client.query<{ generation: string; behind: number; oldest: Date | null }>(
        `SELECT wanted.generation, count(*) FILTER (WHERE p.position > coalesce(c.position, 0))::int AS behind,
                min((SELECT o.recorded_at FROM core.outbox o WHERE o.partition_no=p.partition_no
                    AND o.position=coalesce(c.position, 0)+1 AND o.event_seq=0))
                  FILTER (WHERE p.position > coalesce(c.position, 0)) AS oldest
         FROM unnest($1::text[], $2::text[]) AS wanted(generation, consumer)
         CROSS JOIN core.partition p LEFT JOIN core.consumer_checkpoint c
           ON c.partition_no=p.partition_no AND c.consumer=wanted.consumer
         GROUP BY wanted.generation`,
        [generations, generations.map((generation) => discoveryConsumer(prefix, Number(generation)))],
      );
      const byGeneration = new Map(replay.rows.map((row) => [row.generation, row]));
      return result.rows.map((row) => ({
        ...row,
        replay_behind: byGeneration.get(row.generation)?.behind,
        replay_oldest: byGeneration.get(row.generation)?.oldest,
      }));
    });
  } finally {
    await pool.end();
  }
}

async function introduce(
  driver: SemanticOutcomeDriver,
  author: Awaited<ReturnType<SemanticOutcomeDriver['fixtures']['person']>>,
  subjectId: string,
  text: string,
) {
  const key = () => ({ 'Idempotency-Key': `"${randomUUID()}"` });
  const created = await driver.fixtures.send(
    author,
    'POST',
    '/v1/threads',
    {
      title: 'Visiting the harbour',
      body: fromPlainText(text),
      licence: 'CC-BY-4.0',
      placeId: GLOBAL_CONTEXT,
      subjectIds: [subjectId],
      visibility: 'published',
    },
    key(),
  );
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const { firstPost: post } = created.body.thread as { firstPost: { id: string; revisionId: string } };
  const path = `/v1/subjects/${subjectId}`;
  const target = `/posts/${post.id}/revisions/${post.revisionId}`;
  const proposal = await driver.request(
    'editor',
    'POST',
    path + '/candidates',
    {
      statement: {
        property: { id: ABOUT_POST },
        value: { type: 'value', content: { language: 'en', text: target } },
        references: [
          {
            parts: [
              { property: { id: 'schema:url' }, value: { type: 'value', content: 'https://content.test/en' + target } },
            ],
          },
        ],
      },
    },
    key(),
  );
  expect(proposal.status, JSON.stringify(proposal.body)).toBe(201);
  const candidate = proposal.body.candidate as string;
  const intent = { context: GLOBAL_CONTEXT, expected_head: null };
  const accepted = await driver.request('acceptor', 'POST', `${path}/candidates/${candidate}:accept`, intent, key());
  expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
  const adopted = await driver.request(
    'acceptor',
    'POST',
    path + ':adopt',
    {
      ...intent,
      property: ABOUT_POST,
      mode: 'replace',
      selection: [{ candidate, rank: 'normal' }],
    },
    key(),
  );
  expect(adopted.status, JSON.stringify(adopted.body)).toBe(200);
  return { text, language: 'en', revision: { postId: post.id, revisionId: post.revisionId } };
}

async function runMixedHomeJourney() {
  const startedAt = Date.now();
  const endpoint = process.env.OPENSEARCH_URL;
  if (!endpoint) throw new Error('OPENSEARCH_URL must name the native test service');
  const driver = await createSemanticDriver(createKernelWithRetainedReactionSets, { isolatedAuth: true });
  if (process.env.REZICS_MIXED_HOME_TIMING === '1')
    console.info(
      'Mixed Home setup timing',
      JSON.stringify({ phase: 'driver ready', elapsedMs: Date.now() - startedAt }),
    );
  const { runtime } = driver.fixtures;
  const prefix = `feed-${randomUUID().replaceAll('-', '').slice(0, 20)}-`;
  const search = createOpenSearch(endpoint);
  const observations = new Set<string>();
  function observe(phase: string, readiness: Record<string, boolean | string | DiscoveryServingObservation> = {}) {
    const message = JSON.stringify({ phase, ...readiness });
    if (observations.has(message)) return;
    observations.add(message);
    console.info('Mixed Home readiness', JSON.stringify({ phase, ...readiness, elapsedMs: Date.now() - startedAt }));
  }
  let server: Awaited<ReturnType<typeof startServer>> | undefined;
  let worker: ReturnType<typeof startOutcomeWorkerProcess> | undefined;
  let work: Awaited<ReturnType<typeof createWorkClient>> | undefined;
  try {
    await driver.fixtures.openFeatures(['search', 'search_advanced', 'personal_library', 'reading_progress']);
    const viewer = await driver.fixtures.person('feed-reader');
    const curator = await driver.fixtures.person('feed-curator');
    const key = () => ({ 'Idempotency-Key': `"${randomUUID()}"` });
    const created = await driver.request(
      'editor',
      'POST',
      '/v1/subjects',
      {
        type: 'schema:Book',
        labels: { en: '000 Native mixed feed book' },
      },
      key(),
    );
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const book = (created.body.subject as { id: string }).id;
    const series = await driver.request(
      'editor',
      'POST',
      '/v1/subjects',
      { type: 'schema:BookSeries', labels: { en: 'Native mixed feed series' } },
      key(),
    );
    expect(series.status, JSON.stringify(series.body)).toBe(201);
    const seriesId = (series.body.subject as { id: string }).id;
    await introduce(driver, curator, book, 'The map on the endpaper shows a hidden footpath.');
    await introduce(driver, curator, seriesId, 'Each volume begins at a different harbour.');
    const followedSubject = await driver.fixtures.send(viewer, 'PUT', `/v1/follows/${book}`, undefined, key());
    expect(followedSubject.status, JSON.stringify(followedSubject.body)).toBe(200);
    const nativeReaction = await driver.fixtures.send(
      viewer,
      'PUT',
      `/v1/subjects/${book}/reaction`,
      { kind: 'love' },
      key(),
    );
    expect(nativeReaction.status, JSON.stringify(nativeReaction.body)).toBe(200);
    const metadata = bundledRelease.types['schema:Book']!.library!;
    const active = bundledRelease.libraryProfiles![metadata.profileId]!.entryStateSet!.states.find(
      (state) => state.role === 'active',
    )!.id;
    const entry = await driver.fixtures.send(viewer, 'PUT', `/v1/libraryEntries/${book}`, { state: active }, key());
    expect(entry.status, JSON.stringify(entry.body)).toBe(201);
    const everything = builtinCollectionId(viewer.accountId, { kind: 'everything' });
    const savedEverything = await driver.fixtures.send(
      viewer,
      'PATCH',
      `/v1/collections/${everything}`,
      { revision: 0, title: 'Everything I read' },
      key(),
    );
    expect(savedEverything.status, JSON.stringify(savedEverything.body)).toBe(200);
    // A Realm adoption publishes the Book itself to followers of the native Realm.
    await driver.grant('editor', ['realm:create'], PLATFORM_RESOURCE.id);
    const realm = await driver.request(
      'editor',
      'POST',
      '/v1/realms',
      { title: 'Native mixed feed Realm', visibility: 'public', contextId: GLOBAL_CONTEXT },
      key(),
    );
    expect(realm.status, JSON.stringify(realm.body)).toBe(201);
    const realmId = (realm.body.realm as { realmId: string }).realmId;
    const publication = await driver.request(
      'editor',
      'POST',
      `/v1/realms/${realmId}/publications`,
      { subjectId: book },
      key(),
    );
    expect(publication.status, JSON.stringify(publication.body)).toBe(201);
    const collection = await driver.fixtures.send(
      curator,
      'POST',
      '/v1/collections',
      {
        title: 'Native followed collection',
        visibility: 'public',
      },
      key(),
    );
    expect(collection.status, JSON.stringify(collection.body)).toBe(201);
    const collectionId = (collection.body.collection as { id: string }).id;
    const follow = await driver.fixtures.send(viewer, 'PUT', `/v1/follows/${collectionId}`, undefined, key());
    expect(follow.status, JSON.stringify(follow.body)).toBe(200);
    const env = workerTestEnv({
      DATABASE_URL: runtime.databaseUrl,
      KERNEL_ROUTE_KEY: runtime.routeKey,
      KERNEL_SESSION_KEYS: runtime.sessionKeys,
      AUTH_ISSUER: runtime.authIssuer,
      AUTH_AUDIENCE: runtime.authAudience,
      AUTH_JWKS_URL: runtime.authJwksUrl,
      OPENSEARCH_URL: endpoint,
      KERNEL_SEARCH_PREFIX: prefix,
      KERNEL_PORT: '0',
      ...(process.env.REZICS_MIXED_HOME_TIMING === '1' ? { REZICS_MIXED_HOME_TIMING: '1' } : {}),
    });
    if (process.env.REZICS_MIXED_HOME_TIMING === '1')
      console.info(
        'Mixed Home setup timing',
        JSON.stringify({ phase: 'before worker start', elapsedMs: Date.now() - startedAt }),
      );
    worker = startOutcomeWorkerProcess(env);
    await worker.ready;
    observe('worker ready');
    const config = readConfig(env);
    // Following a Realm with an already indexed adoption uses the native follow backfill.
    const activityPool = new Pool({ connectionString: runtime.databaseUrl, max: 1 });
    try {
      const inventory = createFeedActivityStore({ pool: activityPool, clock: () => new Date(), tokens: config.tokens });
      await eventually(async () => {
        const page = await inventory.pageTargetActivity({ type: 'realm', id: realmId }, {}, Date.now() + 5_000);
        return page.activities.some((activity) => activity.object.id === book) || undefined;
      });
    } finally {
      await activityPool.end();
    }
    const followedRealm = await driver.fixtures.send(viewer, 'PUT', `/v1/follows/${realmId}`, undefined, key());
    expect(followedRealm.status, JSON.stringify(followedRealm.body)).toBe(200);
    observe('Book activity available and Realm followed');
    // Start the existing canonical and owner index workflows before the read-only feed calls.
    work = await createWorkClient(runtime.databaseUrl);
    await work.enqueue(
      {
        workflowName: CANONICAL_SOURCE_WORKFLOW,
        queueName: 'maintenance',
        workflowID: `feed-native-source:${randomUUID()}`,
      },
      { accounts: [viewer.accountId], collectionId: everything },
    );
    for (const metadata of [false, true]) {
      await work.enqueue(
        {
          workflowName: OWNER_INDEX_WORKFLOW,
          queueName: 'maintenance',
          workflowID: `feed-native-owner-index:${randomUUID()}`,
        },
        { accounts: [viewer.accountId], frontier: null, metadata },
      );
    }
    let serving: DiscoveryServingObservation | undefined;
    server = await startServer({
      ...config,
      ...(process.env.REZICS_MIXED_HOME_TIMING === '1'
        ? {
            observeDiscoveryServing(value: DiscoveryServingObservation) {
              serving = value;
            },
          }
        : {}),
    });
    observe('feed server ready');
    async function page(account: typeof viewer | null, stream = 'home', cursor?: string) {
      const query = new URLSearchParams({ stream, limit: '20' });
      if (cursor) query.set('cursor', cursor);
      serving = undefined;
      const response = await fetch(new URL(`/v1/feedItems?${query}`, server!.url), {
        headers: { ...(account ? { authorization: `Bearer ${account.bearer}` } : {}), 'accept-language': 'en' },
      });
      const body = await response.json();
      if (response.status !== 200 && process.env.REZICS_MIXED_HOME_TIMING === '1')
        observe('request failed', { stream, signedIn: account !== null, ...(serving ? { serving } : {}) });
      expect(response.status, JSON.stringify(body)).toBe(200);
      if (account) expect(response.headers.get('cache-control')).toBe('private, no-store');
      return body as FeedPage;
    }
    // Wait for native publication separately from the requests under the live deadline.
    const publicationWaitStarted = Date.now();
    const publicationPool = new Pool({ connectionString: runtime.databaseUrl, max: 1, connectionTimeoutMillis: 1_500 });
    try {
      await eventually(
        async () => {
          const generations = await discoveryGenerations(publicationPool, prefix, { deadline: Date.now() + 1_500 });
          return generations.find(({ state }) => state === 'active');
        },
        undefined,
        mixedHomeSetupWaitMs,
        1_000,
      );
    } finally {
      await publicationPool.end();
    }
    observe('Discovery generation active');
    const pollStarted = Date.now();
    let requestStarted = pollStarted;
    let responseReceived = pollStarted;
    const anonymous = await eventually(
      async () => {
        requestStarted = Date.now();
        const result = await page(null);
        responseReceived = Date.now();
        const row = result.feedItems.find((item) => item.source === 'discovery' && item.key.id === book);
        const projection = subjectReactions(row);
        const expectedReaction = projection?.counts.state === 'available' && projection.counts.values.love === 1;
        observe('anonymous Discovery', {
          discovery: result.sources.discovery,
          ...(serving ? { serving } : {}),
          bookPresent: row !== undefined,
          expectedReaction,
        });
        return result.sources.discovery === 'ready' && expectedReaction ? result : undefined;
      },
      () => {
        if (process.env.REZICS_MIXED_HOME_TIMING === '1')
          console.info(
            'Mixed Home last anonymous response',
            JSON.stringify({
              serving,
              requestStartedMs: requestStarted - pollStarted,
              responseReceivedMs: responseReceived - pollStarted,
            }),
          );
      },
      Math.max(1_000, mixedHomeSetupWaitMs - (Date.now() - publicationWaitStarted)),
    );
    if (process.env.REZICS_MIXED_HOME_TIMING === '1')
      expect(serving).toMatchObject({ generation: expect.any(Number), stage: 'final', result: 'finished' });
    expect(anonymous.sources).toEqual({ discovery: 'ready', following: 'not_requested', continue: 'not_requested' });
    expect(anonymous.feedItems.every((item) => item.source === 'discovery' && !('continue' in item))).toBe(true);
    const anonymousSubject = anonymous.feedItems.find((item) => item.key.id === book)!;
    expect(subjectReactions(anonymousSubject)).toMatchObject({ action: 'sign_in', counts: { state: 'available' } });
    expect(subjectReactions(anonymousSubject)).not.toHaveProperty('viewer');
    const mixed = await eventually(async () => {
      const result = await page(viewer);
      const continuedBook = result.feedItems.some((item) => item.source === 'continue' && item.key.id === book);
      const followedCollection = result.feedItems.some(
        (item) => item.source === 'following' && item.key.id === collectionId,
      );
      const discovery = result.feedItems.some((item) => item.source === 'discovery' && item.key.id === seriesId);
      observe('signed-in Home', {
        ...result.sources,
        continuedBook,
        followedCollection,
        hasDiscoveryItem: discovery,
      });
      return result.sources.continue === 'ready' &&
        result.sources.following === 'ready' &&
        continuedBook &&
        followedCollection &&
        discovery
        ? result
        : undefined;
    });
    expect(mixed.feedItems.filter((item) => item.key.id === book)).toHaveLength(1);
    expect(mixed.feedItems.slice(0, 3).map((item) => item.source)).toEqual(['continue', 'following', 'discovery']);
    expect(mixed.feedItems.find((item) => item.source === 'continue')!.continue).toMatchObject({
      subjectId: book,
      state: active,
      activeProgressSession: null,
    });
    const continuedSubject = mixed.feedItems.find((item) => item.source === 'continue')!;
    expect(subjectReactions(continuedSubject)).toMatchObject({
      counts: { state: 'available', values: { love: 1 } },
      viewer: { state: 'available', kind: 'love' },
      action: 'allowed',
    });
    const following = await eventually(async () => {
      const result = await page(viewer, 'following');
      const row = result.feedItems.find((item) => item.source === 'following' && item.key.id === book);
      const expectedAction = subjectReactions(row)?.action === 'allowed';
      observe('Following', {
        following: result.sources.following,
        bookPresent: row !== undefined,
        expectedAction,
      });
      return expectedAction ? result : undefined;
    });
    expect(subjectReactions(following.feedItems.find((item) => item.key.id === book))).toMatchObject({
      counts: { state: 'available', values: { love: 1 } },
      viewer: { state: 'available', kind: 'love' },
      action: 'allowed',
    });
    observe('current disclosure checks');
    const unfollow = await driver.fixtures.send(viewer, 'DELETE', `/v1/follows/${collectionId}`, undefined, key());
    expect(unfollow.status).toBe(200);
    // No cleanup/projection wait: the native current negative immediately overrides retained refs.
    expect((await page(viewer, 'following')).feedItems.some((item) => item.key.id === collectionId)).toBe(false);
    await driver.grant('editor', ['moderation:hide'], book);
    const hidden = await driver.request(
      'editor',
      'POST',
      `/v1/subjects/${book}:hide`,
      { reason: 'Current feed disclosure' },
      key(),
    );
    expect(hidden.status, JSON.stringify(hidden.body)).toBe(200);
    expect((await page(null)).feedItems.some((item) => item.key.id === book)).toBe(false);
    expect((await page(viewer)).feedItems.some((item) => item.key.id === book)).toBe(false);
    if (mixed.next)
      expect((await page(viewer, 'home', mixed.next)).feedItems.some((item) => item.key.id === book)).toBe(false);
  } catch (error) {
    if (process.env.REZICS_MIXED_HOME_TIMING === '1' && worker) {
      reportMixedHomeFinalization(worker.recentOutput, prefix);
      try {
        const elapsedMs = Date.now() - startedAt;
        const generations = await readMixedDiscoveryProgress(runtime.databaseUrl, prefix);
        console.info('Mixed Home discovery generation', JSON.stringify({ elapsedMs, generations }));
      } catch (observationError) {
        console.info('Mixed Home discovery generation observation failed', String(observationError));
      }
    }
    throw error;
  } finally {
    try {
      await server?.stop();
    } finally {
      try {
        await worker?.close();
      } finally {
        try {
          await work?.close();
        } finally {
          try {
            const owned = await search.request<{ indices: { name: string }[] }>(
              'GET',
              `/_resolve/index/${prefix}*`,
              undefined,
              { query: { expand_wildcards: 'all' } },
            );
            for (const { name } of owned.body.indices) {
              if (!name.startsWith(prefix)) throw new Error('Feed cleanup escaped its owned prefix');
              await search.request('DELETE', `/${name}`);
            }
          } finally {
            await driver.close();
          }
        }
      }
    }
  }
}

test(
  'Default mixed feed composes real discovery, current Following and Continue while keeping private activity out of anonymous responses and withholding revoked references',
  runMixedHomeJourney,
  240_000 + mixedHomeSetupWaitMs - normalFixtureWaitMs,
);

async function runFirstPublicHomeCase(orderedView: boolean) {
  const endpoint = process.env.OPENSEARCH_URL;
  if (!endpoint) throw new Error('OPENSEARCH_URL must name the native test service');
  let mounted!: KernelDependencies;
  const driver = await createSemanticDriver(
    (deps) => {
      mounted = deps;
      return createKernel(deps);
    },
    { isolatedAuth: true },
  );
  const { runtime } = driver.fixtures;
  const prefix = `feed-kind-${randomUUID().replaceAll('-', '').slice(0, 20)}-`;
  const search = createOpenSearch(endpoint);
  let server: Awaited<ReturnType<typeof startServer>> | undefined;
  let worker: ReturnType<typeof startOutcomeWorkerProcess> | undefined;
  let work: Awaited<ReturnType<typeof createWorkClient>> | undefined;
  try {
    const viewer = await driver.fixtures.person('kind-reader');
    const curator = await driver.fixtures.person('kind-curator');
    expect((await installIdentityEpochBootstrap(driver.fixtures.pool)).mode).toBe('absence');
    for (const groups of [[], ['personal_library']] as const) {
      await driver.fixtures.openFeatures(groups);
      const refused = await driver.fixtures.send(viewer, 'GET', '/v1/feedItems');
      expect(refused.status).toBe(403);
      expect(refused.body.code).toBe('platform_closed');
      expect(refused.headers.get('cache-control')).toBe('private, no-store');
    }
    await driver.fixtures.openFeatures(['reading_progress']);
    const limited = await driver.fixtures.scopeVariant(viewer, ['feed_item:list', 'follow:list', 'library_entry:list']);
    const refused = await driver.fixtures.send(limited, 'GET', '/v1/feedItems');
    expect(refused.status).toBe(403);
    expect(refused.body.code).toBe('forbidden');
    const key = () => ({ 'Idempotency-Key': `"${randomUUID()}"` });
    const subjects: Record<string, string> = {};
    const unplaced = await driver.request(
      'editor',
      'POST',
      '/v1/subjects',
      {
        type: 'schema:Book',
        labels: { en: '000 A catalogue entry before the introductions' },
        descriptions: { en: 'This catalogue description has no selected Post.' },
      },
      key(),
    );
    expect(unplaced.status, JSON.stringify(unplaced.body)).toBe(201);
    const unplacedId = (unplaced.body.subject as { id: string }).id;
    const openings = new Map<string, Awaited<ReturnType<typeof introduce>>>();
    for (const type of [...BOOK_CATALOGUE_TYPES, 'schema:Movie', 'schema:Organization']) {
      const created = await driver.request(
        'editor',
        'POST',
        '/v1/subjects',
        {
          type,
          labels: { en: `000 Native selected ${type}` },
        },
        key(),
      );
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      const id = (created.body.subject as { id: string }).id;
      subjects[type] = id;
      openings.set(id, await introduce(driver, curator, id, 'On the quay the first boat leaves at dawn.'));
      if (type !== 'schema:Book' && type !== 'schema:Movie') continue;
      const metadata = bundledRelease.types[type]!.library!;
      const active = bundledRelease.libraryProfiles![metadata.profileId]!.entryStateSet!.states.find(
        (state) => state.role === 'active',
      )!.id;
      const entry = await driver.fixtures.send(viewer, 'PUT', `/v1/libraryEntries/${id}`, { state: active }, key());
      expect(entry.status, JSON.stringify(entry.body)).toBe(201);
    }
    const book = subjects['schema:Book']!;
    const movie = subjects['schema:Movie']!;
    expect((await driver.fixtures.send(viewer, 'PUT', `/v1/follows/${book}`, undefined, key())).status).toBe(200);
    const created = await driver.fixtures.send(
      curator,
      'POST',
      '/v1/collections',
      {
        title: 'Selected-kind followed collection',
        visibility: 'public',
      },
      key(),
    );
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const collection = (created.body.collection as { id: string }).id;
    expect((await driver.fixtures.send(viewer, 'PUT', `/v1/follows/${collection}`, undefined, key())).status).toBe(200);
    const env = workerTestEnv({
      DATABASE_URL: runtime.databaseUrl,
      KERNEL_ROUTE_KEY: runtime.routeKey,
      KERNEL_SESSION_KEYS: runtime.sessionKeys,
      AUTH_ISSUER: runtime.authIssuer,
      AUTH_AUDIENCE: runtime.authAudience,
      AUTH_JWKS_URL: runtime.authJwksUrl,
      OPENSEARCH_URL: endpoint,
      KERNEL_SEARCH_PREFIX: prefix,
      ...(orderedView && { KERNEL_SEARCH_HOME_ORDERED_VIEW: '1' }),
      KERNEL_PORT: '0',
    });
    worker = startOutcomeWorkerProcess(env);
    await worker.ready;
    work = await createWorkClient(runtime.databaseUrl);
    await (
      await work.enqueue(
        {
          workflowName: CANONICAL_SOURCE_WORKFLOW,
          queueName: 'maintenance',
          workflowID: `feed-kind-native-source:${randomUUID()}`,
        },
        {
          accounts: [viewer.accountId],
          collectionId: builtinCollectionId(viewer.accountId, { kind: 'everything' }),
        },
      )
    ).getResult();
    let serving: DiscoveryServingObservation | undefined;
    server = await startServer({ ...readConfig(env), observeDiscoveryServing: (value) => (serving = value) });
    const headers = { authorization: `Bearer ${viewer.bearer}`, 'accept-language': 'en' };
    async function response(query: URLSearchParams, personal = true) {
      const result = await fetch(new URL(`/v1/feedItems?${query}`, server!.url), {
        headers: personal ? headers : { 'accept-language': 'en' },
      });
      return { status: result.status, headers: result.headers, body: await result.json() };
    }
    async function page(
      kind?: string,
      stream = 'home',
      limit = 20,
      cursor?: string,
      personal = true,
      realmId?: string,
      ratingQuestionId?: string,
    ) {
      const query = new URLSearchParams({ stream, limit: String(limit) });
      if (kind !== undefined) query.set('kind', kind);
      if (cursor) query.set('cursor', cursor);
      if (realmId) query.set('realmId', realmId);
      if (ratingQuestionId) query.set('ratingQuestionId', ratingQuestionId);
      const result = await response(query, personal);
      expect(result.status, JSON.stringify(result.body)).toBe(200);
      if (personal) expect(result.headers.get('cache-control')).toBe('private, no-store');
      return result.body as FeedPage;
    }
    const gated = await response(new URLSearchParams({ kind: 'schema:Movie' }), false);
    const closed = [
      gated,
      await driver.request('anonymous', 'POST', '/v1/subjects:search', { text: 'Native selected' }),
      await driver.request('anonymous', 'POST', '/v1/subjects:search', {
        representation: 'discovery-v1',
        kindPage: { limit: 8 },
      }),
      await driver.request('anonymous', 'POST', '/v1/subjects:facets', { facets: [{ property: 'type' }] }),
      await driver.request('anonymous', 'GET', '/v1/entitlements'),
    ];
    for (const result of closed) {
      expect(result.status).toBe(403);
      expect(result.body.code).toBe('platform_closed');
    }
    for (const kind of [undefined, ...BOOK_CATALOGUE_TYPES]) {
      const admitted = await page(kind, 'home', 1, undefined, false);
      expect(admitted.sources).toMatchObject({ following: 'not_requested', continue: 'not_requested' });
      if (kind === undefined) continue;
      const type = await driver.request(
        'anonymous',
        'GET',
        `/v1/definitionTypes/${encodeURIComponent(kind)}?locale=en`,
      );
      expect(type.status).toBe(200);
      expect(type.body).toMatchObject({ typeId: kind, label: expect.any(String) });
    }

    const anonymous = await eventually(
      async () => {
        const result = await page('schema:Book', 'home', 20, undefined, false);
        return result.sources.discovery === 'ready' && result.feedItems.some((item) => item.key.id === book)
          ? result
          : undefined;
      },
      () => console.info('First-public Home Discovery readiness', serving),
    );
    expect(anonymous.feedItems.every((item) => item.source === 'discovery' && item.key.kind === 'schema:Book')).toBe(
      true,
    );
    expect(anonymous.sources).toEqual({ discovery: 'ready', following: 'not_requested', continue: 'not_requested' });

    const introductions = await page(undefined, 'home', 20, undefined, false);
    const publisher = subjects['schema:Organization']!;
    expect(introductions.feedItems.find((item) => item.key.id === publisher)).toMatchObject({
      source: 'discovery',
      summary: { about: openings.get(publisher) },
    });
    expect(introductions.feedItems.some((item) => item.key.id === unplacedId)).toBe(false);
    for (const kind of BOOK_CATALOGUE_TYPES) {
      const selected = await page(kind, 'home', 1, undefined, false);
      expect(selected.feedItems.map(({ key }) => key.id)).toEqual([subjects[kind]!]);
    }
    if (orderedView) {
      let sourceState: FeedPage['sources']['discovery'] | undefined;
      let orderedFailure: DiscoveryServingObservation | undefined;
      const publicFirst = await eventually(
        async () => {
          const first = await page(undefined, 'home', 1, undefined, false);
          sourceState = first.sources.discovery;
          if (serving?.homeCost) orderedFailure = serving;
          if (!first.next) return;
          const position = await decodeFeedCursor(
            mounted.tokens!,
            feedBinding({ kind: 'anonymous' }, 'home', 1, ['en']),
            first.next,
            new Date(),
          );
          return typeof position.discovery === 'string' && isHomeViewCursor(position.discovery) ? first : undefined;
        },
        () => console.info('Published ordered Home readiness', { sourceState, orderedFailure, serving }),
      );
      const [publicSecond, duplicate] = await Promise.all([
        page(undefined, 'home', 1, publicFirst.next!, false),
        page(undefined, 'home', 1, publicFirst.next!, false),
      ]);
      expect(duplicate.feedItems).toEqual(publicSecond.feedItems);
      expect(duplicate.asOf).toBe(publicFirst.asOf);
      expect(publicFirst.feedItems[0]!.key.id > publicSecond.feedItems[0]!.key.id).toBe(true);
      expect(new Set([...publicFirst.feedItems, ...publicSecond.feedItems].map(({ key }) => key.id)).size).toBe(2);
      for (const item of [...publicFirst.feedItems, ...publicSecond.feedItems]) {
        expect(item.source).toBe('discovery');
        expect(item.key.id).toBe(subjects[item.key.kind]);
        expect(item.summary).toMatchObject({ about: openings.get(item.key.id) });
      }
      const {
        rows: [publication],
      } = await driver.fixtures.pool.query<{ registration: string; observation: string; queried: string }>(
        `SELECT c.registration,o.observation,o.queried FROM search.public_filter_pit_claim c
         JOIN search.public_filter_observation o ON (o.partition_no,o.registration,o.observation)=
           (c.partition_no,c.registration,'0:'||c.bootstrap::text)
         WHERE c.target_prefix=$1 AND c.home_published_at=$2`,
        [prefix, Date.parse(publicFirst.asOf)],
      );
      expect(publication).toBeDefined();
      const queried = decode<PublicFilterQueriedObservation>(publication!.queried);
      if (queried.snapshot.kind !== 'pit') throw new Error('Expected a published native PIT');
      const pit = queried.snapshot.pit;
      const retire = (engine = search) =>
        stepRetainedObservationErasure(
          driver.fixtures.pool,
          {
            partition: 0,
            registration: publication!.registration,
            observation: publication!.observation,
            incarnation: queried.consumer.incarnation,
          },
          engine,
          { deadline: Date.now() + 5_000 },
        );
      const present = () => search.request('POST', '/_search', { pit: { id: pit }, size: 0 });
      const holder = await driver.fixtures.pool.connect();
      try {
        await holder.query('BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY');
        expect((await holder.query(lockHomeOrderRead, [publication!.observation])).rows[0]?.locked).toBe(true);
        await driver.fixtures.pool.query(
          `UPDATE search.public_filter_pit_claim SET deadline=home_published_at+1,retry_after=home_published_at+60000
           WHERE (partition_no,registration,bootstrap)=(0,$1,substring($2 from 3)::uuid)`,
          [publication!.registration, publication!.observation],
        );
        const expired = await response(new URLSearchParams({ limit: '1', cursor: publicFirst.next! }), false);
        expect(expired.status).toBe(409);
        expect(expired.body.code).toBe('search_restart_required');
        expect(await retire()).toMatchObject({ state: 'pending', reason: 'in-use' });
        expect((await present()).status).toBe(200);
      } finally {
        await holder.query('ROLLBACK').finally(() => holder.release());
      }
      const malformed = {
        ...search,
        async request<T>(...args: Parameters<OpenSearch['request']>) {
          return args[1] === '/_tasks'
            ? { status: 200, body: { error: 'malformed', tasks: [] } as T }
            : search.request<T>(...args);
        },
      };
      expect(await retire(malformed)).toMatchObject({ state: 'pending', reason: 'in-use' });
      const retained = await driver.fixtures.pool.query(
        `SELECT state FROM search.public_filter_pit WHERE (partition_no,observation)=(0,$1) AND state='owned'`,
        [publication!.observation],
      );
      expect(retained.rowCount).toBe(1);
      await expect(present()).rejects.toMatchObject({ status: 404 });
      await eventually(async () => ((await retire()).state === 'removed' ? true : undefined), undefined, 10_000);
      await expect(present()).rejects.toMatchObject({ status: 404 });
      return;
    }
    const publicFirst = await page(undefined, 'home', 1, undefined, false);
    expect(publicFirst.next).toBeString();
    const publicSecond = await page(undefined, 'home', 1, publicFirst.next!, false);
    expect(publicFirst.feedItems[0]!.key.id > publicSecond.feedItems[0]!.key.id).toBe(true);
    expect(new Set([...publicFirst.feedItems, ...publicSecond.feedItems].map(({ key }) => key.id)).size).toBe(2);
    for (const item of [...publicFirst.feedItems, ...publicSecond.feedItems]) {
      expect(item.source).toBe('discovery');
      expect(item.key.id).toBe(subjects[item.key.kind]);
      expect(item.summary).toMatchObject({ about: openings.get(item.key.id) });
    }
    let mixedSources: FeedPage['sources'] | undefined;
    const mixed = await eventually(
      async () => {
        const result = await page();
        mixedSources = result.sources;
        return result.feedItems.some((item) => item.source === 'continue' && item.key.id === movie) &&
          result.feedItems.some((item) => item.source === 'following' && item.key.id === collection) &&
          result.feedItems.some((item) => item.source === 'discovery')
          ? result
          : undefined;
      },
      () => console.info('First-public mixed Home readiness', { sources: mixedSources, serving }),
    );
    expect(mixed.sources).toEqual({ discovery: 'ready', following: 'ready', continue: 'ready' });
    const selected = await eventually(async () => {
      const result = await page('schema:Book');
      return result.sources.discovery === 'ready' && result.feedItems.some((item) => item.key.id === book)
        ? result
        : undefined;
    });
    expect(selected.feedItems.length).toBeGreaterThan(0);
    expect(selected.feedItems.every((item) => item.key.kind === 'schema:Book')).toBe(true);
    expect(selected.feedItems.find((item) => item.key.id === book)?.source).toBe('continue');
    const actor = await driver.fixtures.authenticatedAccount(viewer);
    const tokens = mounted.tokens!;
    const position = (cursor: string, stream: string, kind?: string) =>
      decodeFeedCursor(tokens, feedBinding(actor, stream, 1, ['en'], kind), cursor, new Date());
    const nativeContinue = await fetch(new URL('/v1/libraryContinue?limit=6&view=FULL', server.url), { headers });
    expect(nativeContinue.status).toBe(200);
    const continued = (await nativeContinue.json()) as { subjects: { subjectId: string; lastActivityAt: string }[] };
    expect(continued.subjects[0]!.subjectId).toBe(movie);
    // P=1: reject the first Continue row, consume the Following row, then emit Discovery.
    const first = await eventually(async () => {
      const result = await page('schema:Book', 'home', 1);
      return result.sources.discovery === 'ready' && result.feedItems.length === 1 ? result : undefined;
    });
    expect(first.feedItems[0]!.source).toBe('discovery');
    expect(first.next).toBeString();
    const frontier = await position(first.next!, 'home', 'schema:Book');
    expect(frontier.resume).toEqual({
      fingerprint: fingerprint(continued.subjects.map((row) => [row.subjectId, row.lastActivityAt])),
      after: fingerprint([movie, continued.subjects[0]!.lastActivityAt]),
    });
    const second = await page('schema:Book', 'home', 1, first.next!);
    expect(second.feedItems[0]).toMatchObject({ source: 'continue', key: { id: book, kind: 'schema:Book' } });

    const vote = await driver.fixtures.send(
      curator,
      'PUT',
      `/v1/subjects/${book}/ratings/${STANDARD_QUESTION_ID}/vote`,
      { units: 14 },
      key(),
    );
    expect(vote.status, JSON.stringify(vote.body)).toBe(200);
    const recordedVote = vote.body as { units: number; revision: number };
    const selectedReview = await driver.fixtures.send(
      curator,
      'POST',
      '/v1/threads',
      {
        kind: 'review',
        title: 'Selected Home question review',
        body: fromPlainText('A current review witness for Home.'),
        licence: 'CC-BY-4.0',
        placeId: GLOBAL_CONTEXT,
        subjectId: book,
        visibility: 'published',
        voteCitation: {
          questionId: STANDARD_QUESTION_ID,
          units: recordedVote.units,
          revision: recordedVote.revision,
        },
      },
      key(),
    );
    expect(selectedReview.status, JSON.stringify(selectedReview.body)).toBe(201);
    expect(selectedReview.body.thread).toMatchObject({ placeId: GLOBAL_CONTEXT, kind: 'review', subjectIds: [book] });

    const selectedQuestionFirst = await eventually(async () => {
      const result = await page('schema:Book', 'home', 20, undefined, true, undefined, STANDARD_QUESTION_ID);
      return result.sources.continue === 'ready' &&
        result.sources.following === 'ready' &&
        result.sources.discovery === 'ready' &&
        result.feedItems.some((item) => item.key.id === book)
        ? result
        : undefined;
    });
    expect(selectedQuestionFirst.feedItems.every((item) => item.key.id === book)).toBe(true);

    const raw = await createFeedActivityStore({
      clock: () => new Date(),
      pool: driver.fixtures.pool,
      tokens,
    }).pageFollowingActivity(viewer.accountId, { limit: 1 }, Date.now() + 30_000);
    expect(raw.activities[0]!.object.id).toBe(collection);
    const empty = await page('schema:Book', 'following', 1);
    expect(empty.feedItems).toEqual([]);
    expect(empty.sources.following).toBe('ready');
    expect(empty.next).toBeString();
    // Rejected rows advance the native source cursor, even when the output is empty.
    const examined = await position(empty.next!, 'following', 'schema:Book');
    const nativeAfter = await createFeedActivityStore({
      clock: () => new Date(),
      pool: driver.fixtures.pool,
      tokens,
    }).pageFollowingActivity(viewer.accountId, { limit: 1, cursor: examined.following as string }, Date.now() + 30_000);
    expect(nativeAfter.activities.some((activity) => activity.id === raw.activities[0]!.id)).toBe(false);
    expect((await page('collection', 'following', 1)).feedItems[0]!.key.id).toBe(collection);
    for (const kind of [undefined, 'schema:BookSeries']) {
      const query = new URLSearchParams({ stream: 'home', limit: '1', cursor: first.next! });
      if (kind !== undefined) query.set('kind', kind);
      const refused = await response(query);
      expect(refused.status).toBe(400);
      expect(refused.body.code).toBe('invalid_cursor');
    }
    const all = await page(undefined, 'following', 1);
    const changed = await response(
      new URLSearchParams({ stream: 'following', limit: '1', cursor: all.next!, kind: 'collection' }),
    );
    expect(changed.status).toBe(400);
    expect(changed.body.code).toBe('invalid_cursor');
    for (const kind of ['', 'x'.repeat(257), '\u0000', 'é'.repeat(129)]) {
      const invalid = await response(new URLSearchParams({ kind }));
      expect(invalid.status).toBe(400);
      expect(invalid.body.code).toBe('invalid_request');
      expect(invalid.headers.get('content-type')).toContain('application/problem+json');
    }
    const repeated = await response(
      new URLSearchParams([
        ['kind', 'schema:Book'],
        ['kind', 'schema:Movie'],
      ]),
    );
    expect(repeated.status).toBe(400);
    expect(repeated.body.code).toBe('invalid_request');
    // Inject only a dependency fault at the existing ABI; the mounted default reader still
    // composes real Following/Continue instead of broadening or returning a successful empty lane.
    const degraded = createKernel({
      ...mounted,
      workClient: work,
      discovery: async () => {
        throw new ProblemError('dependency_unavailable');
      },
    });
    const failure = await degraded.handle(
      new Request('http://kernel.test/v1/feedItems?kind=schema%3ABook', { headers }),
    );
    expect(failure.status).toBe(200);
    const partial = (await failure.json()) as FeedPage;
    expect(partial.sources).toEqual({ discovery: 'unavailable', following: 'ready', continue: 'ready' });
    expect(partial.feedItems.some((item) => item.source === 'continue' && item.key.id === book)).toBe(true);
    expect(partial.feedItems.every((item) => item.key.kind === 'schema:Book')).toBe(true);
    const anonymousFailure = await degraded.handle(new Request('http://kernel.test/v1/feedItems'));
    expect(anonymousFailure.status).toBe(200);
    expect(await anonymousFailure.json()).toMatchObject({
      feedItems: [],
      next: null,
      sources: { discovery: 'unavailable', following: 'not_requested', continue: 'not_requested' },
    });
    // Metadata cannot stand in for the missing native candidate-membership producers.
    // All three selections remain conjunctive, including under the Following-only mode.
    for (const stream of ['home', 'following']) {
      const unavailable = await response(
        new URLSearchParams({
          stream,
          kind: 'schema:Book',
          realmId: book,
          ratingQuestionId: movie,
        }),
      );
      expect(unavailable.status).toBe(404);
      expect(unavailable.body.code).toBe('not_found');
    }
    for (const name of ['realmId', 'ratingQuestionId']) {
      expect((await response(new URLSearchParams({ [name]: 'invalid' }))).status).toBe(400);
      expect(
        (
          await response(
            new URLSearchParams([
              [name, book],
              [name, movie],
            ]),
          )
        ).status,
      ).toBe(400);
      const rebound = await response(
        new URLSearchParams({ stream: 'home', limit: '1', kind: 'schema:Book', cursor: first.next!, [name]: book }),
      );
      expect(rebound.status).toBe(400);
      expect(rebound.body.code).toBe('invalid_cursor');
    }

    await driver.grant('editor', ['realm:create'], PLATFORM_RESOURCE.id);
    const realmResult = await driver.request(
      'editor',
      'POST',
      '/v1/realms',
      {
        title: 'Selected Home Realm',
        summary: 'Native selected publication population',
        visibility: 'public',
        contextId: GLOBAL_CONTEXT,
      },
      key(),
    );
    expect(realmResult.status, JSON.stringify(realmResult.body)).toBe(201);
    const realmId = (realmResult.body.realm as { realmId: string }).realmId;
    const metadata = bundledRelease.types['schema:Book']!.library!;
    const activeBook = bundledRelease.libraryProfiles![metadata.profileId]!.entryStateSet!.states.find(
      (state) => state.role === 'active',
    )!.id;
    const addBook = async (label: string) => {
      const result = await driver.request(
        'editor',
        'POST',
        '/v1/subjects',
        { type: 'schema:Book', labels: { en: label } },
        key(),
      );
      expect(result.status, JSON.stringify(result.body)).toBe(201);
      const id = (result.body.subject as { id: string }).id;
      await introduce(driver, curator, id, 'The next boat sails with the tide.');
      expect(
        (await driver.fixtures.send(viewer, 'PUT', `/v1/libraryEntries/${id}`, { state: activeBook }, key())).status,
      ).toBe(201);
      return id;
    };
    const secondBook = await addBook('000 Native selected continuation book');
    const outOfRealm: string[] = [];
    for (let index = 0; index < 7; index++) outOfRealm.push(await addBook(`000 A out-of-realm ${index}`));
    const publish = async (subjectId: string) => {
      const result = await driver.request('editor', 'POST', `/v1/realms/${realmId}/publications`, { subjectId }, key());
      expect(result.status, JSON.stringify(result.body)).toBe(201);
      return (result.body.publication as { publicationId: string }).publicationId;
    };
    const publications = new Map([
      [book, await publish(book)],
      [secondBook, await publish(secondBook)],
      [movie, await publish(movie)],
    ]);
    const canonicalRealm = await work.enqueue(
      {
        workflowName: CANONICAL_SOURCE_WORKFLOW,
        queueName: 'maintenance',
        workflowID: `feed-native-realm-source:${randomUUID()}`,
      },
      { accounts: [viewer.accountId], collectionId: builtinCollectionId(viewer.accountId, { kind: 'everything' }) },
    );
    await canonicalRealm.getResult();

    const selectedContinueResponse = await fetch(
      new URL(`/v1/libraryContinue?limit=6&view=FULL&realmId=${realmId}`, server.url),
      { headers },
    );
    expect(selectedContinueResponse.status).toBe(200);
    const selectedContinue = (await selectedContinueResponse.json()) as { subjects: { subjectId: string }[] };
    expect(selectedContinue.subjects.map((row) => row.subjectId).sort()).toEqual([book, movie, secondBook].sort());
    expect((await fetch(new URL('/v1/libraryContinue?realmId=invalid', server.url), { headers })).status).toBe(400);
    expect(
      (await fetch(new URL(`/v1/libraryContinue?realmId=${realmId}&realmId=${realmId}`, server.url), { headers }))
        .status,
    ).toBe(400);

    const anonymousRealmPage = (cursor?: string) => page('schema:Book', 'home', 1, cursor, false, realmId);
    const firstRealmPage = await eventually(async () => {
      const result = await anonymousRealmPage();
      return result.sources.discovery === 'ready' && result.feedItems.length === 1 ? result : undefined;
    });
    expect(firstRealmPage.feedItems[0]).toMatchObject({ source: 'discovery', key: { kind: 'schema:Book' } });
    expect([book, secondBook]).toContain(firstRealmPage.feedItems[0]!.key.id);
    expect(firstRealmPage.next).toBeString();
    const secondRealmPage = await anonymousRealmPage(firstRealmPage.next!);
    expect(secondRealmPage.feedItems).toHaveLength(1);
    expect([book, secondBook]).toContain(secondRealmPage.feedItems[0]!.key.id);
    expect(secondRealmPage.feedItems[0]!.key.id).not.toBe(firstRealmPage.feedItems[0]!.key.id);
    expect(secondRealmPage.feedItems.some((item) => outOfRealm.includes(item.key.id))).toBe(false);

    const firstMixedRealmPage = await page('schema:Book', 'home', 1, undefined, true, realmId);
    expect(firstMixedRealmPage.feedItems[0]).toMatchObject({ source: 'continue', key: { kind: 'schema:Book' } });
    expect(firstMixedRealmPage.next).toBeString();
    const secondMixedRealmPage = await page('schema:Book', 'home', 1, firstMixedRealmPage.next!, true, realmId);
    expect(secondMixedRealmPage.feedItems[0]).toMatchObject({ source: 'continue', key: { kind: 'schema:Book' } });
    expect(secondMixedRealmPage.feedItems[0]!.key.id).not.toBe(firstMixedRealmPage.feedItems[0]!.key.id);

    const withdrawn = secondRealmPage.feedItems[0]!.key.id;
    const withdrawal = await driver.request(
      'editor',
      'POST',
      `/v1/realms/${realmId}/publications/${withdrawn}:withdraw`,
      undefined,
      { ...key(), 'if-match': JSON.stringify(publications.get(withdrawn)) },
    );
    expect(withdrawal.status, JSON.stringify(withdrawal.body)).toBe(200);
    const afterWithdrawal = await anonymousRealmPage();
    expect(afterWithdrawal.feedItems.some((item) => item.key.id === withdrawn)).toBe(false);
    expect(afterWithdrawal.feedItems.every((item) => !outOfRealm.includes(item.key.id))).toBe(true);

    await driver.fixtures.openFeatures(['search']);
    // Book sorts before Movie, so the selected hit must come from the native predicate at P=1.
    const movieDiscovery = await page('schema:Movie', 'home', 1, undefined, false);
    expect(movieDiscovery.feedItems.map(({ key }) => key.id)).toEqual([movie]);
    const unsupported = await response(new URLSearchParams({ kind: 'unregistered-kind' }));
    expect(unsupported.status).toBe(422);
    expect(unsupported.body.code).toBe('unsupported_query');
    expect(unsupported.headers.get('content-type')).toContain('application/problem+json');
  } finally {
    try {
      await server?.stop();
    } finally {
      try {
        await worker?.close();
      } finally {
        try {
          await work?.close();
        } finally {
          try {
            const owned = await search.request<{ indices: { name: string }[] }>(
              'GET',
              `/_resolve/index/${prefix}*`,
              undefined,
              { query: { expand_wildcards: 'all' } },
            );
            for (const { name } of owned.body.indices) {
              if (!name.startsWith(prefix)) throw new Error('Feed cleanup escaped its owned prefix');
              await search.request('DELETE', `/${name}`);
            }
          } finally {
            await driver.close();
          }
        }
      }
    }
  }
}

test(
  'First-public Home serves bibliographic Discovery with Search closed and binds the mixed stream to its selected native kind',
  () => runFirstPublicHomeCase(false),
  240_000,
);

test(
  'Anonymous default Home continues a published native order and drains it before erasure',
  () => runFirstPublicHomeCase(true),
  240_000,
);
