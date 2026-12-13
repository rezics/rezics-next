import { createHash, randomUUID } from 'node:crypto';
import { afterAll, expect, test } from 'bun:test';
import { documentText, fromPlainText, parseDocument, serializeDocument } from '@rezics/document';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { applyBoardCandidate } from '../../src/content/board-projection.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import {
  discussionThreadsPath,
  recordDiscussionPost,
  seedDiscussionPlace,
  seedDiscussionPlaces,
} from './support/discussion-place-seed.ts';
import {
  assertGrowthAccessPaths,
  capture,
  checkGrowth,
  costOf,
  openGrowthDatabase,
  seed,
  type Population,
} from '../support/growth.ts';
import { testKernel } from '../support/test-kernel.ts';

const db = await openGrowthDatabase();
afterAll(() => db.close());
const app = testKernel({ pool: db.pool });
const boardRoute = 0x4321;
const threadRoute = 0x1234;
const authorId = newId(threadRoute);
const candidateLimit = 200;
const scales = [256, 1024, 4096] as const;
const baseline = { from: 1_000_000, to: 1_004_096 };
const text = 'A fixed board page growth body';
const document = fromPlainText(text);
const body = Buffer.from(serializeDocument(document));
const bodyHash = createHash('sha256').update(body).digest();
// seed() spreads the threads across all sixteen routes in their anchor partition. Access also
// reads the board route and the fixed Global Context, so populate every one of those routes.
const accessRoutes = [
  0,
  boardRoute,
  ...Array.from({ length: 16 }, (_, index) => partitionOf(threadRoute) * 16 + index),
];

const accessPopulation: Population = {
  name: 'discussion-sort-access',
  hotPartition: partitionOf(threadRoute),
  hotShare: 1,
  rows() {
    const resources = accessRoutes.map((route) => ({
      route,
      resource_id: newId(route),
      subject_id: newId(threadRoute),
      valid: '(,)',
      transaction_id: randomUUID(),
    }));
    return {
      'access.resource_grant': resources.map((row) => ({ ...row, action: 'thread:read' })),
      'access.resource_role_grant': resources.map((row) => ({ ...row, grant_role: 'content.thread.owner' })),
      'access.resource_denial': resources.map((row) => ({ ...row, action: 'thread:read', reason: 'resource' })),
    };
  },
};

// The same four survivors distinguish every sort, including active versus hot.
const orders = {
  newest: [0, 1, 2, 3],
  oldest: [3, 2, 1, 0],
  active: [1, 3, 0, 2],
  hot: [2, 0, 3, 1],
};

test('board pages under newest, oldest, active and hot, with their disclosure passes, stay within the written bound as threads, boards and hidden candidates grow', async () => {
  // The 4096 baseline places never enter a measured candidate window.
  const baselineIds = Array.from({ length: baseline.to - baseline.from }, () => newId(boardRoute));
  const baselineRealms = await seedDiscussionPlaces(db.admin, authorId, baselineIds);
  for (const scenario of ['newest', 'oldest', 'active', 'hot', 'query'] as const) {
    const sort = scenario === 'query' ? 'newest' : scenario;
    const pageSize = scenario === 'query' ? 100 : 3;
    const firstVisible = candidateLimit - pageSize - 1;
    const place = await seedDiscussionPlace(db.admin, boardRoute, authorId);
    const policies = [place.policyId];
    const visible: string[] = [];
    const path = discussionThreadsPath(place, {
      sort,
      limit: String(pageSize),
      ...(scenario === 'query' ? { query: 'fixed' } : {}),
    });

    // The first 200 candidates contain 196 hidden rows (99 for the text query), then
    // a full page plus one visible survivor for the cursor and final disclosure pass.
    async function grow(target: Parameters<typeof seed>[0], from: number, to: number) {
      const initial = from === baseline.from;
      const ids = initial ? baselineIds : Array.from({ length: to - from }, () => newId(boardRoute));
      const realms = initial ? baselineRealms : await seedDiscussionPlaces(target.admin, authorId, ids);
      if (!initial) policies.push(...ids);
      const population: Population = {
        name: `discussion-sorts-${scenario}`,
        hotPartition: partitionOf(threadRoute),
        hotShare: 1,
        rows({ ordinal, route: seededRoute }) {
          const route = initial ? threadRoute : seededRoute;
          const inWindow = ordinal < candidateLimit;
          const onBoard = inWindow || (scenario !== 'query' && !initial && ordinal % 2 === 0);
          const targetBoard = onBoard ? place.policyId : ids[ordinal - from]!;
          const placeId = onBoard ? place.realmId : realms[ordinal - from]!;
          const threadId = newId(route);
          const postId = newId(route);
          const revisionId = newId(route);
          const transactionId = randomUUID();
          const survivor = inWindow && ordinal >= firstVisible;
          const hidden = ordinal < firstVisible || (scenario !== 'query' && !inWindow && ordinal % 4 < 2);
          const visibility = hidden ? (ordinal % 2 === 0 ? 'protected' : 'taken_down') : 'published';
          const index = ordinal - firstVisible;
          if (survivor) visible[index] = threadId;
          // For oldest, hidden rows precede the reversed survivors and later distractors follow them.
          const offset = sort !== 'oldest' ? -ordinal : survivor ? candidateLimit - 1 - index : ordinal;
          const at = new Date(Date.UTC(2099, 0, 1) + offset * 1000).toISOString();
          const rank = (order: number[]) =>
            Math.max(0, 8192 - (survivor && scenario !== 'query' ? firstVisible + order.indexOf(index) : ordinal));
          return {
            'content.thread': [
              {
                route,
                thread_id: threadId,
                author_account_id: authorId,
                board_id: targetBoard,
                publication_place_id: placeId,
                published_at: at,
                title: 'Growth thread',
                visibility,
                security_revision: 1,
                recorded_transaction_id: transactionId,
                first_post_id: postId,
                created_at: at,
              },
            ],
            'content.post': [
              {
                route,
                thread_id: threadId,
                post_id: postId,
                author_account_id: authorId,
                head_revision_id: revisionId,
                visibility: 'published',
                security_revision: 1,
                recorded_transaction_id: transactionId,
                created_at: at,
              },
            ],
            'content.revision': [
              {
                route,
                thread_id: threadId,
                post_id: postId,
                revision_id: revisionId,
                body,
                body_sha256: bodyHash,
                search_text: text,
                licence: 'MIT',
                subject_ids: [],
                board_id: targetBoard,
                availability: 'available',
                recorded_transaction_id: transactionId,
                recorded_at: at,
                media_ids: [],
              },
            ],
            'content.publication_policy_thread': [
              {
                route: boardRoute,
                board_id: targetBoard,
                thread_id: threadId,
                created_at: at,
                published_at: at,
                last_activity_at: at,
                active_rank: rank(orders.active),
                hot_rank: rank(orders.hot),
                rank_refreshed_at: at,
                source_epoch: 1,
                source_position: ordinal + 1,
                source_revision_id: revisionId,
              },
            ],
          };
        },
      };
      await seed(target, population, { from, to }, { maintenance: false });
      await seed(target, accessPopulation, { from, to }, { maintenance: false });
    }

    await grow(db, baseline.from, baseline.to);
    const report = await checkGrowth(db, {
      name:
        scenario === 'query'
          ? 'Board page s=100 with text query and 101 visible survivors'
          : `Board page ${sort}, including candidate and final disclosure`,
      scales,
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
      repetitions: 1,
      grow: (database, scale, previous) => grow(database, previous, scale),
      operation: async () => {
        const response = await app.handle(new Request('http://kernel.test' + path));
        const page = (await response.json()) as {
          placeId: string;
          threads: { id: string; boardId: string; placeId: string; visibility: string; firstPost: { body: unknown } }[];
          next: string | null;
          rankRefreshedAt: string | null;
        };
        expect(response.status).toBe(200);
        expect(page.placeId).toBe(place.realmId);
        expect(visible).toHaveLength(pageSize + 1);
        const ordered =
          scenario === 'query'
            ? visible
            : orders[sort].map((index) => {
                const id = visible[index];
                if (id === undefined) throw new Error(`Missing visible thread at index ${index} for ${sort}`);
                return id;
              });
        expect(page.threads.map(({ id }) => id)).toEqual(ordered.slice(0, pageSize));
        for (const thread of page.threads) {
          expect(thread.boardId).toBe(place.policyId);
          expect(thread.placeId).toBe(place.realmId);
          expect(thread.visibility).toBe('published');
          expect(thread.firstPost.body).toEqual(document);
        }
        expect(page.next).toEqual(expect.any(String));
        if (sort === 'newest' || sort === 'oldest') expect(page.rankRefreshedAt).toBeNull();
        else expect(Number.isFinite(Date.parse(page.rankRefreshedAt!))).toBe(true);
        return page;
      },
    });
    expect(report.samples.map(({ scale }) => scale)).toEqual([...scales]);
    const statementCounts = report.samples.map(({ cost }) => cost.statements);
    expect(statementCounts.every((count) => count <= 43)).toBe(true);
    expect(new Set(statementCounts).size).toBe(1);
    expect(new Set(report.samples.map(({ cost }) => cost.controlStatements)).size).toBe(1);
    expect(new Set(report.samples.map(({ cost }) => cost.catalogStatements)).size).toBe(1);
    const assertedRelations = [
      ...new Set(
        report.samples.flatMap(({ cost }) => Object.keys(cost.relations).filter((name) => !name.startsWith('index:'))),
      ),
    ];
    for (const { scale, cost } of report.samples) {
      for (const relation of assertedRelations) {
        expect(cost.relations[relation]?.sequentialScans, `${scenario} scale ${scale} ${relation}`).toEqual(
          expect.any(Number),
        );
      }
    }
    assertGrowthAccessPaths(report.name, report.samples, assertedRelations);
    for (const { scale, cost } of report.samples) {
      expect(cost.rows).toBeGreaterThan(0);
      expect(cost.blocks).toBeGreaterThan(0);
      expect(cost.statements).toBeGreaterThan(0);
      expect(cost.controlStatements).toBeGreaterThan(0);
      expect(cost.requestBytes).toBeGreaterThan(0);
      expect(cost.responseBytes).toBeGreaterThan(0);
      const candidates = cost.relations['content.publication_policy_thread']!;
      const measurement = JSON.stringify({ scenario, scale, ...candidates });
      // A small board can use a bitmap heap scan and sort; larger boards seek the ordered index.
      // Both must examine at most 2Q rows, even when the former reads more than the LIMIT.
      expect(candidates.rows, measurement).toBeGreaterThan(0);
      expect(candidates.rows, measurement).toBeLessThanOrEqual(2 * candidateLimit);
      // Charge bitmap index blocks too: the candidate row budget plus two conservative
      // binary-tree descents over the complete seeded candidate relation.
      const candidateBlocks =
        candidates.blocks +
        Object.entries(cost.relations)
          .filter(([name]) => name.startsWith('index:board_thread_'))
          .reduce((blocks, [, relation]) => blocks + relation.blocks, 0);
      const candidateBlockBound =
        2 * candidateLimit + 2 * Math.ceil(Math.log2(2 + baseline.to - baseline.from + scale));
      expect(candidateBlocks, measurement).toBeLessThanOrEqual(candidateBlockBound);
    }
    // Restore the candidate and permission baselines without touching Global policies.
    await db.admin.query(
      `TRUNCATE content.publication_policy_thread, content.thread, content.post, content.revision,
        access.resource_grant, access.resource_role_grant, access.resource_denial CASCADE`,
    );
    await db.admin.query('DELETE FROM content.publication_policy WHERE route=$1 AND board_id=ANY($2::uuid[])', [
      boardRoute,
      policies,
    ]);
  }

  const signing = await generateKeyPair('ES256', { extractable: true });
  const issuer = 'https://board-sorts.auth.test';
  const audience = 'https://board-sorts.api.test';
  const kid = 'board-sorts';
  const jwk = { ...(await exportJWK(signing.publicKey)), kid, alg: 'ES256' };
  const realmApp = testKernel({
    pool: db.pool,
    auth: {
      issuer,
      audience,
      jwksUrl: `${issuer}/jwks`,
      fetch: async () => Response.json({ keys: [jwk] }),
    },
  });
  const grantedReader = newId(0x3456);
  const bannedReader = newId(0x3456);
  const place = await seedDiscussionPlace(db.admin, boardRoute, authorId, 'protected');
  const at = '2026-10-01T00:00:00.000Z';
  const opening = await recordDiscussionPost(db.pool, place, { route: threadRoute, author: authorId, text, at });
  // The protected post has its own paragraph IDs, independent of the growth population.
  const seeded = await db.admin.query<{ body: Buffer }>(
    'SELECT body FROM content.revision WHERE route=$1 AND thread_id=$2 AND post_id=$3 AND revision_id=$4',
    [threadRoute, opening.id, opening.post, opening.revision],
  );
  const openingDocument = parseDocument(JSON.parse(seeded.rows[0]!.body.toString('utf8')));
  expect(documentText(openingDocument)).toBe(text);
  await applyBoardCandidate(db.pool, {
    id: opening.id,
    boardId: place.policyId,
    createdAt: at,
    publishedAt: at,
    epoch: 1,
    position: 1n,
  });
  await db.admin.query(
    `INSERT INTO access.account(route, account_id, kind, state, membership_inverse_complete, transaction_id)
       VALUES ($1, $2, 'actor', 'active', true, $2), ($1, $3, 'actor', 'active', true, $3)`,
    [0x3456, grantedReader, bannedReader],
  );
  for (const reader of [grantedReader, bannedReader]) {
    for (const [resourceId, action] of [
      [place.policyId, 'board:read'],
      [place.realmId, 'realm:read'],
      [opening.id, 'thread:read'],
      [opening.post, 'post:read'],
    ] as const) {
      await db.admin.query(
        `INSERT INTO access.resource_grant(route, resource_id, subject_id, subject_role, action, valid, transaction_id)
           VALUES ($1, $2, $3, '', $4, '(,)', $5)`,
        [routeOf(resourceId), resourceId, reader, action, randomUUID()],
      );
    }
  }
  await db.admin.query(
    `INSERT INTO community.realm_ban(route, realm_id, account_id, valid, reason, actor, transaction_id)
       VALUES ($1, $2, $3, tstzrange(clock_timestamp(), NULL, '[)'), 'Growth fixture ban', $4, $4)`,
    [boardRoute, place.realmId, bannedReader, grantedReader],
  );
  const tokenFor = async (subject: string) =>
    new SignJWT({
      client_id: 'web',
      scope: 'board:read realm:read thread:read post:read',
      authn_epoch: 1,
      auth_time: Math.floor(Date.now() / 1000),
      amr: ['pwd'],
    })
      .setProtectedHeader({ alg: 'ES256', kid, typ: 'at+jwt' })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject(subject)
      .setIssuedAt()
      .setExpirationTime('3m')
      .sign(signing.privateKey);
  const grantedToken = await tokenFor(grantedReader);
  const bannedToken = await tokenFor(bannedReader);
  const path = 'http://kernel.test' + discussionThreadsPath(place, { sort: 'newest', limit: '1' });
  const bannedResponse = await realmApp.handle(
    new Request(path, { headers: { authorization: `Bearer ${bannedToken}` } }),
  );
  expect(bannedResponse.status).toBe(404);
  const measured = await capture(db, async () =>
    realmApp.handle(new Request(path, { headers: { authorization: `Bearer ${grantedToken}` } })),
  );
  expect(measured.value.status).toBe(200);
  const grantedPage = (await measured.value.json()) as {
    threads: { id: string; firstPost: { body: unknown } }[];
  };
  expect(grantedPage.threads.map(({ id }) => id)).toEqual([opening.id]);
  expect(grantedPage.threads[0]!.firstPost.body).toEqual(openingDocument);
  expect(costOf(measured.capture).statements).toBeLessThanOrEqual(38);
}, 600_000);
