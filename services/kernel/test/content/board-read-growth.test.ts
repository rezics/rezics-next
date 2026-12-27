import { afterAll, beforeAll, expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { fromPlainText, serializeDocument } from '@rezics/document';
import {
  discussionThreadsPath,
  recordDiscussionPost,
  seedDiscussionPlace,
  seedDiscussionPlaces,
} from './support/discussion-place-seed.ts';
import { readPublicationPolicy } from '../../src/content/publication-policy.ts';
import { createWriteRateLimiter } from '../../src/access/write-rate.ts';
import { installResourceRoleCatalogue, resolveResourceRoles } from '../../src/access/resource-roles.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { IDEMPOTENCY_HEADER } from '../../src/http/request.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { standingFixture } from '../access/standing-fixture.ts';
import { productionActions } from '../support/production-actions.ts';
import {
  applyBoardCandidate,
  createBoardEffect,
  pageBoardCandidates,
  readBoardCandidates,
  type BoardCandidate,
} from '../../src/content/board-projection.ts';
import { readBatch, type CloudEvent } from '../../src/events/log.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import {
  capture,
  checkGrowth,
  GrowthBoundError,
  openGrowthDatabase,
  seed,
  type GrowthCheck,
  type Population,
} from '../support/growth.ts';

const db = await openGrowthDatabase();
const fixture = await standingFixture(['realm:create', 'context:read', 'realm:read', 'realm:participate'], db.pool);

const checkScales = [1, 4, 16] as const;
const checkPopulationSize = 500;
const checkRouteKey = new Uint8Array(32).fill(37);
const checkTokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(38)]]) };
const homeRoute = 0x1357;
const bodyBytes = Buffer.from(serializeDocument(fromPlainText('A fixed growth board opening post.')));
const bodyHash = createHash('sha256').update(bodyBytes).digest();

type AccountActor = Extract<Awaited<ReturnType<typeof fixture.context>>['actor'], { kind: 'account' }>;
type KernelCallOptions = { bearer?: string; key?: string; body?: unknown };
type KernelResult = { response: Response; value: Record<string, any> };

let actor: AccountActor;
let bearer = '';
const readBoards = Array.from({ length: 6 }, () => newId(homeRoute));
const candidateBoards = Array.from({ length: 6 }, () => newId(homeRoute));
const deepBoard = newId(homeRoute);
const places = new Map<string, string>();

function listing(boardId: string, query: Record<string, string> = {}) {
  return discussionThreadsPath({ realmId: places.get(boardId)! }, query);
}

const kernel = createKernel({
  requestDeadlineMs: 30_000,
  pool: db.pool,
  routeKey: checkRouteKey,
  tokens: checkTokens,
  access: fixture.access,
  writeRate: createWriteRateLimiter({
    secret: 'growth-boards-private-write-rate-secret-32bytes',
    overrides: JSON.stringify({
      anonymous: { write: { maximum: 100000, seconds: 86400 } },
      'new-account': { write: { maximum: 100000, seconds: 86400 } },
    }),
  }),
  content: { cursorNow: () => Date.UTC(2026, 9, 28) },
});

beforeAll(async () => {
  installResourceRoleCatalogue(fixture.access, resolveResourceRoles(productionActions()));
  await fixture.reset();
  ({ actor, bearer } = await fixture.context());
  await fixture.grant(fixture.actor, 'realm:create', { route: 0, id: GLOBAL_CONTEXT });
  await fixture.grant(fixture.actor, 'context:read', { route: 0, id: GLOBAL_CONTEXT });
  const policies = [...readBoards, ...candidateBoards, deepBoard];
  const realms = await seedDiscussionPlaces(db.admin, actor.accountId, policies);
  for (const [index, policyId] of policies.entries()) {
    const realmId = realms[index]!;
    places.set(policyId, realmId);
    await fixture.grant(fixture.actor, 'realm:read', { route: homeRoute, id: realmId });
    await fixture.grant(fixture.actor, 'board:read', { route: homeRoute, id: policyId });
  }
}, 90_000);

afterAll(async () => {
  await fixture.close();
  await db.close();
});

async function request(method: string, path: string, options: KernelCallOptions = {}): Promise<KernelResult> {
  const headers = new Headers();
  if (options.bearer) headers.set('authorization', `Bearer ${options.bearer}`);
  if (options.body !== undefined) headers.set('content-type', 'application/json');
  if (options.key !== undefined) headers.set(IDEMPOTENCY_HEADER, JSON.stringify(options.key));
  const response = await kernel.handle(
    new Request(`http://kernel.test${path}`, {
      method,
      headers,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    }),
  );
  const text = await response.text();
  return { response, value: text ? (JSON.parse(text) as Record<string, any>) : {} };
}

function placeRows(route: number, realmId: string, boardId: string, transactionId: string, at: Date) {
  const realmRevisionId = newId(route);
  return {
    'community.realm': [
      {
        route,
        realm_id: realmId,
        state: 'active',
        visibility: 'public',
        context_id: GLOBAL_CONTEXT,
        head_revision_id: realmRevisionId,
        created_at: at,
        creator: actor.accountId,
        votes: { upvote: 1, downvote: -1 },
      },
    ],
    'community.realm_revision': [
      {
        route,
        realm_id: realmId,
        revision_id: realmRevisionId,
        predecessor: null,
        title: 'Unrelated growth Realm',
        summary: '',
        visibility: 'public',
        context_id: GLOBAL_CONTEXT,
        created_at: at,
        author: actor.accountId,
        votes: { upvote: 1, downvote: -1 },
      },
    ],
    'content.publication_policy': [
      {
        route,
        board_id: boardId,
        realm_id: realmId,
        title: 'Unrelated growth board',
        visibility: 'published',
        security_revision: 1,
        recorded_transaction_id: transactionId,
        created_at: at,
        purpose: 'discussion',
      },
    ],
  };
}

function boardHistory(name: string, grantAction = 'realm:read', additionalActions: readonly string[] = []): Population {
  return {
    name,
    hotPartition: partitionOf(homeRoute),
    hotShare: 0.5,
    rows: ({ ordinal, route: placedRoute, hot }) => {
      const route = hot ? homeRoute : placedRoute;
      const realmId = newId(route);
      const transactionId = randomUUID();
      const accountId = newId(route);
      const at = new Date(Date.UTC(2020, 0, 1) + ordinal * 1000);
      return {
        ...placeRows(route, realmId, newId(route), transactionId, at),
        'access.account': [
          {
            route,
            account_id: accountId,
            kind: 'actor',
            state: 'active',
            transaction_id: transactionId,
          },
        ],
        'access.resource_initialization': [
          {
            route,
            resource_id: realmId,
            resource_type: 'community.realm',
            creator_id: actor.accountId,
            initialized_at: at,
          },
        ],
        'access.resource_grant': [grantAction, ...additionalActions].map((action) => ({
          route,
          resource_id: realmId,
          subject_id: accountId,
          subject_role: '',
          action,
          valid: '(,)',
          transaction_id: transactionId,
          subject_kind: 'identity',
        })),
        'access.resource_role_grant': [
          {
            route,
            resource_id: realmId,
            subject_kind: 'identity',
            subject_id: accountId,
            subject_role: '',
            grant_role: 'community.realm.moderator',
            valid: '(,)',
            transaction_id: transactionId,
          },
        ],
      };
    },
  };
}

async function checkWithDiagnostics(
  check: GrowthCheck,
  diagnostic: () => Promise<unknown>,
): Promise<Awaited<ReturnType<typeof checkGrowth>>> {
  try {
    return await checkGrowth(db, check);
  } catch (error) {
    if (error instanceof GrowthBoundError) {
      const measured = await capture(db, diagnostic);
      console.info(
        JSON.stringify({
          check: check.name,
          violations: error.violations,
          samples: error.samples,
          sql: measured.capture.statements,
          backgroundSql: measured.capture.backgroundStatements,
          plans: measured.capture.plans,
          backgroundPlans: measured.capture.backgroundPlans,
        }),
      );
    }
    throw error;
  }
}

const sourceRoute = 0x1234;
const boardRoute = 0x5678;
const authorId = newId(0x9abc);
const createdAt = '2026-10-25T00:00:00.000Z';
const populationSize = 500;
const scales = [1, 8, 64] as const;

test('Board projection stays within its bound as T grows', async () => {
  const place = await seedDiscussionPlace(db.admin, boardRoute, authorId);
  const { policyId: boardId, realmId } = place;
  const thread = await recordDiscussionPost(db.pool, place, {
    route: sourceRoute,
    author: authorId,
    text: 'Anchor',
    at: createdAt,
  });
  const events: CloudEvent[] = [];
  const batch = await readBatch(db.pool, {
    partition: partitionOf(sourceRoute),
    consumer: 'growth_board_projection',
    async apply(envelopes) {
      events.push(...envelopes.flatMap((envelope) => envelope.events));
    },
  });
  expect(batch.status).toBe('read');
  const event = events.find(
    (item) => item.subject === thread.id && item.type === 'com.rezics.content.thread.created.v1',
  );
  if (!event) throw new Error('Missing projection source event');

  // This population matches production content.thread rows and grows the source anchor partition.
  const threads: Population = {
    name: `growth-board-projection-threads-${randomUUID()}`,
    hotPartition: partitionOf(sourceRoute),
    hotShare: 1,
    rows: ({ route }) => ({
      'content.thread': [
        {
          route,
          thread_id: newId(route),
          author_account_id: authorId,
          board_id: boardId,
          publication_place_id: realmId,
          title: 'Growth neighbour',
          visibility: 'published',
          security_revision: 1,
          recorded_transaction_id: randomUUID(),
          created_at: createdAt,
        },
      ],
    }),
  };
  // This population matches projected content.publication_policy_thread rows and grows the destination anchor partition.
  const candidates: Population = {
    name: `growth-board-projection-candidates-${randomUUID()}`,
    hotPartition: partitionOf(boardRoute),
    hotShare: 1,
    rows: ({ route }) => {
      const threadId = newId(route);
      return {
        'content.thread': [
          {
            route,
            thread_id: threadId,
            author_account_id: authorId,
            board_id: boardId,
            publication_place_id: realmId,
            title: 'Projected neighbour',
            visibility: 'published',
            security_revision: 1,
            recorded_transaction_id: randomUUID(),
            created_at: createdAt,
          },
        ],
        'content.publication_policy_thread': [
          {
            route: boardRoute,
            board_id: boardId,
            thread_id: threadId,
            created_at: createdAt,
            source_epoch: 1,
            source_position: 1,
            source_revision_id: null,
          },
        ],
      };
    },
  };

  const report = await checkGrowth(db, {
    name: 'Board projection',
    bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
    byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
    grow: async (growthDb, scale, previous) => {
      await seed({ pool: growthDb.pool, admin: growthDb.admin }, threads, {
        from: previous * populationSize,
        to: scale * populationSize,
      });
      await seed({ pool: growthDb.pool, admin: growthDb.admin }, candidates, {
        from: previous * populationSize,
        to: scale * populationSize,
      });
    },
    operation: async (growthDb) => createBoardEffect(growthDb.pool).run(event),
  });
  expect(report.samples.map(({ scale }) => scale)).toEqual([...scales]);
  for (const { cost } of report.samples) {
    expect(cost.rows).toBeGreaterThan(0);
    expect(cost.statements).toBeGreaterThan(0);
    expect(cost.controlStatements).toBeGreaterThan(0);
    expect(cost.requestBytes).toBeGreaterThan(0);
    expect(cost.responseBytes).toBeGreaterThan(0);
  }
}, 90_000);

test('Board candidate page stays within its bound as d grows', async () => {
  const { policyId: boardId, realmId } = await seedDiscussionPlace(db.admin, boardRoute, authorId);
  const cursorAt = '2026-10-25T00:00:00.000Z';
  const older = Array.from({ length: 8 }, (_, index): BoardCandidate => ({
    id: newId(sourceRoute),
    boardId,
    createdAt: `2026-10-24T23:59:${String(59 - index).padStart(2, '0')}.000Z`,
    epoch: 1,
    position: BigInt(index + 1),
  }));
  const cursor: BoardCandidate = {
    id: newId(sourceRoute),
    boardId,
    createdAt: cursorAt,
    epoch: 1,
    position: 20n,
  };
  for (const candidate of [...older, cursor]) await applyBoardCandidate(db.pool, candidate);
  const expected = older.map(({ id }) => id);

  // This population matches projected rows, growing the measured board and its keyset depth.
  const onBoard: Population = {
    name: `growth-board-page-anchor-${randomUUID()}`,
    hotPartition: partitionOf(boardRoute),
    hotShare: 1,
    rows: ({ route, ordinal }) => {
      const threadId = newId(route);
      const time = `2026-10-25T00:01:${String(ordinal % 60).padStart(2, '0')}.000Z`;
      return {
        'content.thread': [
          {
            route,
            thread_id: threadId,
            author_account_id: authorId,
            board_id: boardId,
            publication_place_id: realmId,
            title: 'Measured board thread',
            visibility: 'published',
            security_revision: 1,
            recorded_transaction_id: randomUUID(),
            created_at: time,
          },
        ],
        'content.publication_policy_thread': [
          {
            route: boardRoute,
            board_id: boardId,
            thread_id: threadId,
            created_at: time,
            source_epoch: 1,
            source_position: ordinal + 1,
            source_revision_id: null,
          },
        ],
      };
    },
  };
  const otherBoards = otherBoardCandidatePopulation(
    `growth-board-page-other-${randomUUID()}`,
    boardRoute,
    boardRoute,
    1,
  );

  const report = await checkGrowth(db, {
    name: 'Board candidate page',
    bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
    byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
    grow: async (growthDb, scale, previous) => {
      await seed({ pool: growthDb.pool, admin: growthDb.admin }, onBoard, {
        from: previous * populationSize,
        to: scale * populationSize,
      });
      await seed({ pool: growthDb.pool, admin: growthDb.admin }, otherBoards, {
        from: previous * populationSize,
        to: scale * populationSize,
      });
    },
    operation: async (growthDb) => {
      const page = await readBoardCandidates(growthDb.pool, boardId, { createdAt: cursorAt, id: cursor.id }, 8);
      expect(page.candidates.map(({ id }) => id)).toEqual(expected);
      return page;
    },
  });
  expect(report.samples.map(({ scale }) => scale)).toEqual([...scales]);
  for (const { cost } of report.samples) {
    expect(cost.rows).toBeGreaterThan(0);
    expect(cost.statements).toBeGreaterThan(0);
    expect(cost.controlStatements).toBeGreaterThan(0);
    expect(cost.requestBytes).toBeGreaterThan(0);
    expect(cost.responseBytes).toBeGreaterThan(0);
  }
}, 90_000);

test.serial(
  'Realm creation provisions a discussion policy within its bound as policies grow',
  async () => {
    const history = boardHistory(`growth-policy-create-${randomUUID()}`, 'realm:create', ['realm:participate']);
    const creationStatuses: number[] = [];
    const create = () =>
      request('POST', '/v1/realms', {
        bearer,
        key: randomUUID(),
        body: { title: 'Growth Realm', visibility: 'public', contextId: GLOBAL_CONTEXT },
      });
    const operation = async () => {
      const result = await create();
      creationStatuses.push(result.response.status);
      if (result.response.status === 201) {
        expect(result.value.realm).toMatchObject({ title: 'Growth Realm', realmId: expect.any(String) });
        const placeId = result.value.realm.realmId;
        const policy = await readPublicationPolicy(db.pool, { placeId, kind: 'discussion' }, Date.now() + 10_000);
        expect(policy).toEqual(expect.any(String));
        expect(routeOf(policy!)).toBe(routeOf(placeId));
      }
      return result;
    };
    const report = await checkWithDiagnostics(
      {
        name: 'Realm discussion policy creation',
        scales: checkScales,
        repetitions: 1,
        warmups: 1,
        bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
        byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
        grow: async (growthDb, scale, previous) => {
          await seed(growthDb, history, {
            from: checkPopulationSize * previous,
            to: checkPopulationSize * scale,
          });
        },
        operation,
      },
      create,
    );
    expect(report.samples.map(({ scale }) => scale)).toEqual([...checkScales]);
    for (const { cost } of report.samples) {
      expect(cost.rows).toBeGreaterThan(0);
      expect(cost.statements).toBeGreaterThan(0);
      expect(cost.controlStatements).toBeGreaterThan(0);
      expect(cost.requestBytes).toBeGreaterThan(0);
      expect(cost.responseBytes).toBeGreaterThan(0);
    }
    expect(creationStatuses).toEqual(Array.from({ length: 6 }, () => 201));
  },
  240_000,
);

test.serial(
  'Realm discussion policy read stays within its bound as boards grow',
  async () => {
    const history = boardHistory(`growth-realm-board-read-${randomUUID()}`);
    const read = async (boardId: string) => {
      const realmId = places.get(boardId)!;
      const policy = await readPublicationPolicy(
        db.pool,
        { placeId: realmId, kind: 'discussion' },
        Date.now() + 10_000,
      );
      expect(policy).toBe(boardId);
      const result = await request('GET', listing(boardId), { bearer });
      expect(result.response.status).toBe(200);
      expect(result.value).toMatchObject({ placeId: realmId, threads: [] });
      return result;
    };
    const report = await checkWithDiagnostics(
      {
        name: 'Realm discussion policy read',
        scales: checkScales,
        repetitions: 1,
        bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
        byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
        grow: async (growthDb, scale, previous) => {
          await seed(growthDb, history, {
            from: checkPopulationSize * previous,
            to: checkPopulationSize * scale,
          });
        },
        operation: (_db, _scale, repetition) => read(readBoards[repetition]!),
      },
      () => read(readBoards.at(-1)!),
    );
    expect(report.samples.map(({ scale }) => scale)).toEqual([...checkScales]);
    for (const { cost } of report.samples) {
      expect(cost.rows).toBeGreaterThan(0);
      expect(cost.statements).toBeGreaterThan(0);
      expect(cost.controlStatements).toBeGreaterThan(0);
      expect(cost.requestBytes).toBeGreaterThan(0);
      expect(cost.responseBytes).toBeGreaterThan(0);
    }
  },
  240_000,
);

test.serial(
  'Ascending board candidates and the oldest listing stay within their bound as candidates grow',
  async () => {
    const history = boardHistory(`growth-board-oldest-${randomUUID()}`);
    const boardRoute = homeRoute;
    const onBoards = await Promise.all(
      candidateBoards.map((boardId) =>
        boardCandidatePopulation(`growth-board-oldest-anchor-${randomUUID()}`, boardId, boardRoute),
      ),
    );
    const otherBoards = otherBoardCandidatePopulation(`growth-board-oldest-neighbours-${randomUUID()}`, boardRoute);

    const report = await checkWithDiagnostics(
      {
        name: 'Ascending board candidates and the oldest listing',
        scales: checkScales,
        repetitions: 1,
        bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
        byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
        grow: async (growthDb, scale, previous) => {
          const range = {
            from: checkPopulationSize * previous,
            to: checkPopulationSize * scale,
          };
          await seed(growthDb, history, range);
          for (const onBoard of onBoards) {
            await seed(growthDb, onBoard.growth, range);
            await seed(growthDb, onBoard.ascendingTail, range);
          }
          await seed(growthDb, otherBoards, range);
        },
        async operation(growthDb, _scale, repetition) {
          const boardId = candidateBoards[repetition];
          const onBoard = onBoards[repetition];
          const after = onBoard?.cursor;
          if (!boardId || !onBoard || !after)
            throw new Error(`No fresh ascending board page was prepared for run ${repetition}`);
          const ascending = await pageBoardCandidates(growthDb.pool, boardId, after, 20, 'asc');
          expect(ascending.candidates.map(({ id }) => id)).toEqual(onBoard.ascendingPage);
          expect(ascending.next).not.toBeNull();

          const oldest = await request('GET', listing(boardId, { limit: '20', sort: 'oldest' }), { bearer });
          if (oldest.response.status !== 200)
            throw new Error(`Oldest listing failed with ${oldest.response.status}: ${JSON.stringify(oldest.value)}`);
          if (oldest.value.threads.length !== 20)
            throw new Error(
              `Oldest listing returned ${oldest.value.threads.length} threads: ${JSON.stringify(oldest.value)}`,
            );
          expect(oldest.value.next).toEqual(expect.any(String));
          return { ascending, oldest };
        },
      },
      async () => {
        const boardId = candidateBoards.at(-1);
        const onBoard = onBoards.at(-1);
        if (!boardId || !onBoard?.cursor) throw new Error('No spare ascending board page was prepared for diagnostics');
        const ascending = await pageBoardCandidates(db.pool, boardId, onBoard.cursor, 20, 'asc');
        const oldest = await request('GET', listing(boardId, { limit: '20', sort: 'oldest' }), { bearer });
        return { ascending, oldest };
      },
    );
    expect(report.samples.map(({ scale }) => scale)).toEqual([...checkScales]);
    for (const { cost } of report.samples) {
      expect(cost.rows).toBeGreaterThan(0);
      expect(cost.statements).toBeGreaterThan(0);
      expect(cost.controlStatements).toBeGreaterThan(0);
      expect(cost.requestBytes).toBeGreaterThan(0);
      expect(cost.responseBytes).toBeGreaterThan(0);
    }
  },
  240_000,
);

test.serial(
  'Deep Board pages keep empty, withheld, and selected results bounded as unrelated history grows',
  async () => {
    const boardId = deepBoard;
    const boardRoute = homeRoute;
    const hiddenThreads: string[] = [];
    let selectedThread = '';
    const fixedCandidates: Population = {
      name: `growth-board-page-frontier-${randomUUID()}`,
      hotPartition: partitionOf(sourceRoute),
      hotShare: 1,
      rows: ({ ordinal }) => {
        const threadId = newId(sourceRoute);
        const postId = newId(sourceRoute);
        const revisionId = newId(sourceRoute);
        const isTarget = ordinal === 200;
        const isWithheldTarget = ordinal === 198;
        const createdAt = isTarget
          ? '2026-10-01T00:00:00.000Z'
          : new Date(Date.UTC(2026, 9, 20) + ordinal * 1000).toISOString();
        if (isTarget) selectedThread = threadId;
        else if (ordinal % 2 === 0) hiddenThreads.push(threadId);
        const rows = candidateRows(boardId, boardRoute, threadId, postId, revisionId, createdAt, ordinal + 1);
        rows['content.revision']![0]!.search_text = isTarget
          ? 'selected growth needle'
          : isWithheldTarget
            ? 'withheld growth needle'
            : 'unrelated candidate';
        return rows;
      },
    };
    await seed(db, fixedCandidates, { from: 0, to: 201 });
    await db.admin.query(
      `UPDATE content.thread
          SET visibility = 'taken_down', security_revision = security_revision + 1
        WHERE route = $1 AND thread_id = ANY($2::uuid[])`,
      [sourceRoute, hiddenThreads],
    );

    const history = boardHistory(`growth-board-page-disclosure-${randomUUID()}`);
    const otherBoards = otherBoardCandidatePopulation(
      `growth-board-page-unrelated-candidates-${randomUUID()}`,
      boardRoute,
    );
    const queryPath = (query: string, cursor?: string) =>
      listing(boardId, { limit: '1', sort: 'newest', query, ...(cursor === undefined ? {} : { cursor }) });

    const report = await checkWithDiagnostics(
      {
        name: 'Deep Board page with empty and withheld candidates',
        scales: checkScales,
        repetitions: 1,
        bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
        byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
        grow: async (growthDb, scale, previous) => {
          const range = {
            from: checkPopulationSize * previous,
            to: checkPopulationSize * scale,
          };
          await seed(growthDb, history, range);
          await seed(growthDb, otherBoards, range);
        },
        async operation() {
          const deep = await request('GET', queryPath('selected-growth-needle'), { bearer });
          expect(deep.response.status).toBe(200);
          expect(deep.value.threads).toEqual([]);
          expect(deep.value.next).toEqual(expect.any(String));

          const continued = await request('GET', queryPath('selected-growth-needle', deep.value.next), { bearer });
          expect(continued.response.status).toBe(200);
          expect(continued.value.threads.map((thread: { id: string }) => thread.id)).toEqual([selectedThread]);
          expect(continued.value.next).toBeNull();

          const withheld = await request('GET', queryPath('withheld-growth-needle'), { bearer });
          expect(withheld.response.status).toBe(200);
          expect(withheld.value.threads).toEqual([]);
          expect(withheld.value.next).toEqual(expect.any(String));

          const empty = await request('GET', queryPath('no-such-board-query'), { bearer });
          expect(empty.response.status).toBe(200);
          expect(empty.value.threads).toEqual([]);
          expect(empty.value.next).toEqual(expect.any(String));
          return { deep, continued, withheld, empty };
        },
      },
      async () => request('GET', queryPath('selected-growth-needle'), { bearer }),
    );

    expect(report.samples.map(({ scale }) => scale)).toEqual([...checkScales]);
    for (const { cost } of report.samples) {
      expect(cost.rows).toBeGreaterThan(0);
      expect(cost.statements).toBeGreaterThan(0);
      expect(cost.controlStatements).toBeGreaterThan(0);
      expect(cost.requestBytes).toBeGreaterThan(0);
      expect(cost.responseBytes).toBeGreaterThan(0);
      const rawCandidateRows = Object.entries(cost.relations ?? {})
        .filter(([name]) => name.endsWith('publication_policy_thread'))
        .reduce((total, [, relation]) => total + relation.rows, 0);
      expect(rawCandidateRows).toBeGreaterThanOrEqual(601);
    }
  },
  300_000,
);

async function boardCandidatePopulation(name: string, boardId: string, boardRoute: number) {
  let cursor: { createdAt: string; id: string } | null = null;
  const ascendingPage: string[] = [];
  const staticCandidates: Population = {
    name: `${name}-fixed-neighbourhood`,
    hotPartition: partitionOf(sourceRoute),
    hotShare: 1,
    rows: ({ ordinal }) => {
      const threadId = newId(sourceRoute);
      const postId = newId(sourceRoute);
      const revisionId = newId(sourceRoute);
      let createdAt: string;
      if (ordinal < 20) {
        createdAt = new Date(Date.UTC(2010, 0, 1) + ordinal * 1000).toISOString();
      } else if (ordinal === 20) {
        createdAt = '2025-01-01T00:00:00.000Z';
        cursor = { createdAt, id: threadId };
      } else {
        createdAt = new Date(Date.UTC(2025, 0, 1) + (ordinal - 20) * 1000).toISOString();
        ascendingPage.push(threadId);
      }
      return candidateRows(boardId, boardRoute, threadId, postId, revisionId, createdAt, ordinal + 1);
    },
  };
  // Seed a fixed oldest page, cursor, and ascending page; the growth series adds older cursor history and newer candidates.
  await seed(db, staticCandidates, { from: 0, to: 41 });
  const growth: Population = {
    name,
    hotPartition: partitionOf(sourceRoute),
    hotShare: 1,
    rows: ({ ordinal }) => {
      const threadId = newId(sourceRoute);
      const postId = newId(sourceRoute);
      const revisionId = newId(sourceRoute);
      const createdAt = new Date(Date.UTC(2011, 0, 1) + ordinal * 1000).toISOString();
      return candidateRows(boardId, boardRoute, threadId, postId, revisionId, createdAt, ordinal + 1000);
    },
  };
  const ascendingTail: Population = {
    name: `${name}-ascending-tail`,
    hotPartition: partitionOf(sourceRoute),
    hotShare: 1,
    rows: ({ ordinal }) => {
      const threadId = newId(sourceRoute);
      const postId = newId(sourceRoute);
      const revisionId = newId(sourceRoute);
      const createdAt = new Date(Date.UTC(2026, 0, 1) + ordinal * 1000).toISOString();
      return candidateRows(boardId, boardRoute, threadId, postId, revisionId, createdAt, ordinal + 50_000);
    },
  };
  return {
    cursor,
    ascendingPage,
    growth,
    ascendingTail,
  };
}

function candidateRows(
  boardId: string,
  boardRoute: number,
  threadId: string,
  postId: string,
  revisionId: string,
  createdAt: string,
  position: number,
) {
  const route = routeOf(threadId)!;
  const transactionId = randomUUID();
  const at = new Date(createdAt);
  return {
    'access.resource_initialization': [
      {
        route,
        resource_id: threadId,
        resource_type: 'content.thread',
        creator_id: actor.accountId,
        initialized_at: at,
      },
      {
        route,
        resource_id: postId,
        resource_type: 'content.post',
        creator_id: actor.accountId,
        initialized_at: at,
      },
    ],
    'access.resource_grant': [
      {
        route,
        resource_id: threadId,
        subject_id: actor.accountId,
        subject_role: '',
        action: 'thread:read',
        valid: '(,)',
        transaction_id: transactionId,
      },
      {
        route,
        resource_id: postId,
        subject_id: actor.accountId,
        subject_role: '',
        action: 'post:read',
        valid: '(,)',
        transaction_id: transactionId,
      },
    ],
    'content.thread': [
      {
        route,
        thread_id: threadId,
        author_account_id: actor.accountId,
        board_id: boardId,
        publication_place_id: places.get(boardId)!,
        published_at: at,
        first_post_id: postId,
        title: 'Growth listing thread',
        visibility: 'published',
        security_revision: 1,
        recorded_transaction_id: transactionId,
        created_at: at,
      },
    ],
    'content.post': [
      {
        route,
        thread_id: threadId,
        post_id: postId,
        reply_to_post_id: null,
        author_account_id: actor.accountId,
        head_revision_id: revisionId,
        visibility: 'published',
        security_revision: 1,
        recorded_transaction_id: transactionId,
        created_at: at,
        availability: 'available',
      },
    ],
    'content.revision': [
      {
        route,
        thread_id: threadId,
        post_id: postId,
        revision_id: revisionId,
        body: bodyBytes,
        body_sha256: bodyHash,
        search_text: 'A fixed growth board opening post.',
        licence: 'MIT',
        subject_ids: [],
        board_id: boardId,
        availability: 'available',
        recorded_transaction_id: transactionId,
        recorded_at: at,
        media_ids: [],
      },
    ],
    'content.publication_policy_thread': [
      {
        route: boardRoute,
        board_id: boardId,
        thread_id: threadId,
        created_at: at,
        published_at: at,
        source_epoch: 1,
        source_position: position,
        source_revision_id: revisionId,
      },
    ],
  };
}

function otherBoardCandidatePopulation(
  name: string,
  boardRoute: number,
  hotRoute = sourceRoute,
  hotShare = 0.5,
): Population {
  return {
    name,
    hotPartition: partitionOf(hotRoute),
    hotShare,
    rows: ({ ordinal, route: placedRoute }) => {
      const route = placedRoute;
      const realmId = newId(boardRoute);
      const otherBoardId = newId(boardRoute);
      const threadId = newId(route);
      const transactionId = randomUUID();
      const createdAt = new Date(Date.UTC(2011, 0, 1) + ordinal * 1000).toISOString();
      return {
        ...placeRows(boardRoute, realmId, otherBoardId, transactionId, new Date(createdAt)),
        'content.thread': [
          {
            route,
            thread_id: threadId,
            author_account_id: actor.accountId,
            board_id: otherBoardId,
            publication_place_id: realmId,
            published_at: createdAt,
            title: 'Unrelated board thread',
            visibility: 'published',
            security_revision: 1,
            recorded_transaction_id: transactionId,
            created_at: createdAt,
          },
        ],
        'content.publication_policy_thread': [
          {
            route: boardRoute,
            board_id: otherBoardId,
            thread_id: threadId,
            created_at: createdAt,
            published_at: createdAt,
            source_epoch: 1,
            source_position: ordinal + 1,
            source_revision_id: null,
          },
        ],
      };
    },
  };
}
