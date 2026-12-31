import { expect, expectTypeOf, test } from 'bun:test';
import { createFeedApplication } from '../../src/content/application/index.ts';
import { createFollowingCollectionCurators } from '../../src/content/adapters/feed-collection-curators.ts';
import { decodeFeedCursor, encodeFeedCursor, feedBinding, fingerprint } from '../../src/content/feed-cursor.ts';
import { routeOf } from '../../src/route/route.ts';
import type { PublicCollectionDiscoverySummary as CollectionCard } from '../../src/library/index.ts';
import type { ViewerPersonalActionsPage } from '../../src/library/index.ts';
import type { PublicCollectionDiscoverySummary as CollectionSummary } from '../../src/search/index.ts';
import { Value } from 'typebox/value';
import {
  FEED_CANDIDATE_LIMIT,
  FeedBoundExceededError,
  FeedRefusedError,
  type FeedApplicationPorts,
  type FeedContinuationSubject,
  type FeedItem,
  type FeedLaneCandidate,
  type FeedPage,
  type FeedPosition,
  type FeedPublicSummary,
} from '../../src/content/contract/index.ts';
import { canonicalFeedObject, feedCandidateBound, mergeFeedLanes } from '../../src/content/core/index.ts';

type CollectionFeedItem = Extract<FeedItem, { key: { owner: 'commerce'; kind: 'collection' } }>;
expectTypeOf<CollectionFeedItem['summary']['card']>().toEqualTypeOf<CollectionCard>();
expectTypeOf<CollectionFeedItem['summary']>().toEqualTypeOf<CollectionSummary>();
type PublishedSubject = Extract<
  FeedPage['feedItems'][number],
  { source: 'discovery'; destination: { kind: 'subject' } }
>;
expectTypeOf<PublishedSubject['summary']['about']['revision']>().toEqualTypeOf<
  Readonly<{ postId: string; revisionId: string }>
>();
expectTypeOf<FeedPage['viewerPersonalActions']>().toEqualTypeOf<ViewerPersonalActionsPage | undefined>();
type PreparedPersonalActions = Awaited<ReturnType<FeedApplicationPorts['finish']['preparePersonalActions']>>;
expectTypeOf<PreparedPersonalActions>().toEqualTypeOf<
  ((admitted: readonly FeedItem[]) => Promise<ViewerPersonalActionsPage>) | undefined
>();

const summary = (id: string, type = 'schema:Book'): FeedPublicSummary => ({
  id,
  type,
  types: [type],
  label: { value: id, language: 'en' },
  creativeWork: true,
  cover: null,
});

const continueRow = (id: string, at: string): FeedContinuationSubject => ({
  subjectId: id,
  state: 'active',
  lastActivityAt: at,
  activeProgressSession: null,
  subject: summary(id),
});

function item(source: 'discovery' | 'continue' | 'following', id: string, kind = 'schema:Book'): FeedItem {
  const key = { owner: 'semantic' as const, kind, route: 1, id };
  const destination = { kind: 'subject' as const, id, title: id };
  const row = { id: `${source}:${id}`, key, occurredAt: null, summary: summary(id, kind), destination };
  if (source === 'continue') return { ...row, source, continue: continueRow(id, '2026-01-01T00:00:00.000Z') };
  if (source === 'discovery')
    return {
      ...row,
      source,
      summary: { ...row.summary, about: { language: 'en', revision: { postId: id, revisionId: id } } },
    };
  return { ...row, source };
}

function ports(overrides: Partial<FeedApplicationPorts> = {}): FeedApplicationPorts {
  return {
    admission: {
      following: async () => undefined,
      personalLibrary: async () => undefined,
      readingProgress: async () => undefined,
      discovery: async () => undefined,
    },
    cursor: {
      fingerprint: (value) => JSON.stringify(value),
      encode: async () => 'cursor',
      decode: async () => {
        throw new FeedRefusedError('invalid_cursor');
      },
    },
    realm: {
      open: async () => {
        throw new FeedRefusedError('not_found');
      },
      openPopulation: async () => undefined,
    },
    question: {
      open: async () => {
        throw new FeedRefusedError('dependency_unavailable');
      },
    },
    finish: {
      beginConversation: async () => ({}),
      confirmConversation: async (items) => ({ items }),
      contentContext: async (items) => ({ items }),
      reactions: async (items) => ({ items }),
      reactionAdvice: async (items) => ({ items }),
      subjectReactions: async (items) => ({ items }),
      prepareRecommendations: async () => undefined,
      followSupport: async (items) => ({ items }),
      preparePersonalActions: async () => undefined,
      reopenSelected: async (items) => items,
    },
    classifyFailure: () => 'unavailable',
    refuse: (code) => {
      throw new FeedRefusedError(code);
    },
    now: () => new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  };
}

test('Following carries only a delivered inbox event past its page boundary', async () => {
  const actor = {
    kind: 'account' as const,
    accountId: '00000000-0000-7000-8000-000000000001',
    clientId: 'reader',
    authnEpoch: 1,
    requestedBy: null,
    scopes: ['follow:list'],
  };
  const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(9)]]) };
  const binding = feedBinding(actor, 'following', 20, ['en']);
  const reason = (id: string, event: number, index: number): FeedLaneCandidate => ({
    followingEvent: `0.1.${event}.0`,
    item: { ...item('following', id), id: `reason-${index}` },
  });
  for (const firstVisible of [true, false]) {
    const leading = Array.from({ length: 19 }, (_, i) => reason('other-' + i, 30 - i, i));
    const candidates = [
      ...leading,
      firstVisible ? reason('mixed', 2, 19) : { item: null, followingEvent: '0.1.2.0' },
      reason('mixed', 2, 20),
      reason('mixed', 2, 21),
      ...Array.from({ length: 18 }, (_, i) => reason('sibling-' + i, 50 + i, 22 + i)),
      reason('mixed', 1, 40),
    ];
    const reads = createFeedApplication(
      ports({
        cursor: {
          fingerprint,
          encode: (_, __, ___, position, now) => encodeFeedCursor(tokens, binding, position, now),
          decode: (_, __, ___, cursor, now) => decodeFeedCursor(tokens, binding, cursor, now),
        },
        following: {
          async page({ cursor, limit }) {
            const start = Number(cursor ?? 0);
            const end = start + limit;
            return { candidates: candidates.slice(start, end), next: end < candidates.length ? String(end) : false };
          },
        },
      }),
    );
    const seen: string[] = [];
    let cursor: string | null = null;
    for (let turn = 0; turn < 3; turn++) {
      const page: FeedPage = await reads.list(
        actor,
        { stream: 'following', limit: 20, ...(cursor ? { cursor } : {}) },
        1,
        ['en'],
      );
      seen.push(...page.feedItems.filter(({ key }) => key.id === 'mixed').map(({ id }) => id));
      cursor = page.next;
      if (!cursor) break;
    }
    expect(cursor).toBeNull();
    expect(seen).toEqual([firstVisible ? 'reason-19' : 'reason-20', 'reason-40']);
  }
});

test('Following reopens exact owner custody after the selected public curator lookup', async () => {
  const uuid = (end: string) => `00000000-0000-7000-8000-00000000000${end}`;
  const owner = uuid('1');
  const withheld = uuid('2');
  const changed = uuid('3');
  const reads: (readonly string[])[] = [];
  const curators = createFollowingCollectionCurators(async (ids) => {
    reads.push(ids);
    return new Map([
      [
        owner,
        {
          id: owner,
          accountKind: 'actor',
          handle: 'curator',
          displayName: 'Curator',
          automated: false,
          operatorId: null,
          avatar: null,
          verifiedAgent: null,
        },
      ],
    ]);
  });
  const collection = (end: string, curator: string | null) => {
    const id = uuid(end);
    return curators.retain(
      {
        id: end,
        source: 'following',
        key: { owner: 'library', kind: 'collection', id, route: routeOf(id)! },
        occurredAt: null,
        summary: {
          id,
          title: end,
          description: null,
          curator: { state: 'unavailable', reason: 'native_projection' },
          presentationKind: null,
          presentationKindSource: 'mixed',
          cover: null,
          coverSource: 'none',
        },
        destination: { kind: 'collection', id, title: end },
      },
      curator,
    );
  };
  let reopened = false;
  const app = createFeedApplication(
    ports({
      followingCurators: curators,
      following: {
        async page({ selectedActivityIds }) {
          if (selectedActivityIds !== undefined) {
            reopened = true;
            expect(reads).toEqual([[owner, withheld]]);
            expect(selectedActivityIds).toEqual(['4', '5', '6', '7']);
          }
          return {
            candidates: [
              collection('4', owner),
              collection('5', reopened ? changed : owner),
              collection('6', withheld),
              collection('7', null),
            ].map((item) => ({ item })),
            next: false,
          };
        },
      },
    }),
  );
  const page = await app.list(
    { kind: 'account', accountId: uuid('9'), scopes: ['follow:list'] },
    { stream: 'following', limit: 20 },
    1,
    ['en'],
  );
  expect(reopened).toBe(true);
  expect(page.feedItems.map((item) => item.id)).toEqual(['4', '6', '7']);
  expect(page.feedItems.map(({ summary }) => 'curator' in summary && summary.curator)).toEqual([
    { state: 'available', id: owner, label: 'Curator', destination: '/@curator' },
    { state: 'unavailable', reason: 'withheld' },
    { state: 'unavailable', reason: 'deidentified' },
  ]);
  expect(JSON.stringify(page)).not.toContain(withheld);
  expect(JSON.stringify(page)).not.toContain(changed);
  expect(page.next).toBe('cursor');
});

test('missing continuation, discovery and following producers stay unavailable rather than empty or all-candidate', async () => {
  const page = await createFeedApplication(ports(), { route: () => 1 }).list(
    {
      kind: 'account',
      accountId: '00000000-0000-4000-8000-000000000001',
      scopes: ['follow:list', 'library_entry:list', 'progress_session:list'],
    },
    { stream: 'home', limit: 20 },
    1,
    ['en'],
  );
  expect(page.feedItems).toEqual([]);
  expect(page.sources).toEqual({ discovery: 'unavailable', following: 'unavailable', continue: 'unavailable' });
  expect(page.viewerPersonalActions).toBeUndefined();
  expect(page.next).toBeNull();
});

test('Home prepares viewer actions during enrichment and publishes only survivors of the retained final', async () => {
  const selected = item('discovery', '00000000-0000-4000-8000-000000000001');
  const following = item('following', '00000000-0000-4000-8000-000000000002');
  const calls: string[] = [];
  const selectionOpened = Promise.withResolvers<void>();
  const releaseEnrichment = Promise.withResolvers<void>();
  const releaseViewer = Promise.withResolvers<void>();
  const discoveryFinished = Promise.withResolvers<void>();
  let followingReads = 0;
  const defaults = ports();
  const app = createFeedApplication({
    ...defaults,
    discovery: {
      async page() {
        calls.push('search');
        return {
          candidates: [{ item: selected }],
          next: 'discovery-next',
          retainedDiscovery: {
            async current(ids) {
              expect(ids).toEqual([selected.id]);
              calls.push('current');
              selectionOpened.resolve();
              return [{ item: selected }];
            },
            async finish() {
              calls.push('final');
              discoveryFinished.resolve();
              throw new FeedRefusedError('dependency_unavailable');
            },
            async close() {
              calls.push('close');
            },
          },
        };
      },
    },
    continuation: { page: async () => ({ subjects: [], next: null }) },
    following: {
      async page({ selectedActivityIds }) {
        if (++followingReads === 2) {
          expect(selectedActivityIds).toEqual([following.id]);
          await discoveryFinished.promise;
        } else expect(selectedActivityIds).toBeUndefined();
        return { candidates: [{ item: following }], next: false };
      },
    },
    finish: {
      ...defaults.finish,
      async contentContext(items) {
        calls.push('context');
        return { items };
      },
      async preparePersonalActions(items) {
        calls.push('viewer');
        expect(items.map(({ id }) => id)).toContain(selected.id);
        await releaseViewer.promise;
        calls.push('viewer ready');
        return async (admitted) => {
          expect(admitted.map(({ id }) => id)).toEqual([following.id]);
          calls.push('publish');
          return { state: 'current', question: null, rows: [] };
        };
      },
      async subjectReactions(items) {
        calls.push('subject reactions');
        await releaseEnrichment.promise;
        return { items };
      },
    },
  });
  const reading = app.list(
    {
      kind: 'account',
      accountId: '00000000-0000-4000-8000-000000000003',
      scopes: ['follow:list', 'library_entry:list', 'progress_session:list'],
    },
    { stream: 'home', limit: 20 },
    Date.now() + 2_000,
    ['en'],
  );
  await selectionOpened.promise;
  // Selected Search hydration overlaps enrichment. Private lanes and Search FINAL
  // still wait for enrichment and viewer preparation.
  await new Promise<void>((resolve) => setImmediate(resolve));
  const beforeRelease = [...calls];
  const followingBeforeRelease = followingReads;
  releaseEnrichment.resolve();
  releaseViewer.resolve();
  const page = await reading;
  expect(beforeRelease).toEqual(['search', 'context', 'viewer', 'current', 'subject reactions']);
  expect(followingBeforeRelease).toBe(1);
  expect(calls).toEqual([
    'search',
    'context',
    'viewer',
    'current',
    'subject reactions',
    'viewer ready',
    'final',
    'publish',
    'close',
  ]);
  expect(page.sources.discovery).toBe('unavailable');
  expect(page.feedItems).toEqual([following]);
});

test('current Collection cards and viewer actions keep their installed types and serialize through the FeedPage schema', async () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const card: CollectionCard = {
    kind: 'collection',
    id,
    destination: `/collections/${id}`,
    title: 'A public collection',
    description: null,
    visibility: 'public',
    revision: 1,
    sourceGeneration: '1',
    presentationKind: null,
    presentationKindSource: 'mixed',
    cover: null,
    coverSource: 'none',
    curator: { state: 'unavailable', reason: 'withheld' },
    preview: { state: 'empty' },
    membershipKind: 'curated',
    memberCount: 0,
    orderEpoch: 0,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
  const summary: CollectionSummary = { id, title: card.title, description: null, card };
  const collection: CollectionFeedItem = {
    id: `discovery:${id}`,
    source: 'discovery',
    key: { owner: 'commerce', kind: 'collection', route: 1, id },
    occurredAt: null,
    summary,
    destination: { kind: 'collection', id, title: card.title },
  };
  const viewerPersonalActions: ViewerPersonalActionsPage = { state: 'current', question: null, rows: [] };
  const defaults = ports();
  const page = await createFeedApplication(
    {
      ...defaults,
      discovery: {
        page: async () => ({ candidates: [{ item: collection }], next: false, asOf: '2026-01-01T00:00:00.000Z' }),
      },
      finish: {
        ...defaults.finish,
        preparePersonalActions: async () => async () => viewerPersonalActions,
      },
    },
    { route: () => 1 },
  ).list(
    {
      kind: 'account',
      accountId: '00000000-0000-4000-8000-000000000002',
      scopes: ['follow:list', 'library_entry:list', 'progress_session:list'],
    },
    { stream: 'home', limit: 20 },
    Date.now() + 30_000,
    ['en'],
  );

  expect(page.feedItems).toEqual([collection]);
  expect(page.viewerPersonalActions).toEqual(viewerPersonalActions);
  const { FeedPageSchema } = await import('../../src/content/feed-contract.ts');
  expect(Value.Check(FeedPageSchema(), page)).toBe(true);
  expect(JSON.parse(JSON.stringify(page))).toEqual(page);
});

test('exact kind conjunction drops other kinds without refill and keeps Continue examined positions', async () => {
  const continueRows = [
    continueRow('00000000-0000-4000-8000-0000000000aa', '2026-01-01T00:00:01.000Z'),
    {
      ...continueRow('00000000-0000-4000-8000-0000000000bb', '2026-01-01T00:00:02.000Z'),
      subject: summary('00000000-0000-4000-8000-0000000000bb', 'schema:Movie'),
    },
  ];
  const page = await createFeedApplication(
    ports({
      continuation: {
        page: async () => ({ subjects: continueRows, next: 'more' }),
      },
      discovery: {
        page: async () => ({
          candidates: [
            { item: item('discovery', '00000000-0000-4000-8000-0000000000cc', 'schema:Book') },
            { item: item('discovery', '00000000-0000-4000-8000-0000000000dd', 'schema:Movie') },
          ],
          next: false,
        }),
      },
      following: {
        page: async () => ({ candidates: [], next: false }),
      },
    }),
    { route: () => 1 },
  ).list(
    {
      kind: 'account',
      accountId: '00000000-0000-4000-8000-000000000001',
      scopes: ['follow:list', 'library_entry:list', 'progress_session:list'],
    },
    { stream: 'home', limit: 20, kind: 'schema:Book' },
    1,
    ['en'],
  );
  expect(page.feedItems.map((entry) => entry.key.id)).toEqual([
    '00000000-0000-4000-8000-0000000000aa',
    '00000000-0000-4000-8000-0000000000cc',
  ]);
  expect(page.sources.continue).toBe('ready');
});

test('sparse Continue resume skips the examined key and refuses a changed fingerprint', async () => {
  const rows = [
    continueRow('00000000-0000-4000-8000-0000000000aa', '2026-01-01T00:00:01.000Z'),
    continueRow('00000000-0000-4000-8000-0000000000bb', '2026-01-01T00:00:02.000Z'),
  ];
  const fingerprint = (value: unknown) => JSON.stringify(value);
  const reads = createFeedApplication(
    ports({
      cursor: {
        fingerprint,
        encode: async (_actor, _query, _languages, position) => JSON.stringify(position),
        decode: async () => ({
          boundary: '2026-01-01T00:00:00.000Z',
          turn: 0,
          discovery: false,
          following: false,
          continue: 'head',
          resume: {
            fingerprint: fingerprint(rows.map((row) => [row.subjectId, row.lastActivityAt])),
            after: fingerprint([rows[0]!.subjectId, rows[0]!.lastActivityAt]),
          },
        }),
      },
      continuation: { page: async () => ({ subjects: rows, next: null }) },
      following: { page: async () => ({ candidates: [], next: false }) },
    }),
    { route: () => 1 },
  );
  const actor = {
    kind: 'account' as const,
    accountId: '00000000-0000-4000-8000-000000000001',
    scopes: ['follow:list', 'library_entry:list', 'progress_session:list'],
  };
  const page = await reads.list(actor, { stream: 'home', limit: 20, cursor: 'opaque' }, 1, ['en']);
  expect(page.feedItems.map((entry) => entry.key.id)).toEqual(['00000000-0000-4000-8000-0000000000bb']);
  await expect(
    createFeedApplication(
      ports({
        cursor: {
          fingerprint,
          encode: async () => 'x',
          decode: async () => ({
            boundary: '2026-01-01T00:00:00.000Z',
            turn: 0,
            discovery: false,
            following: false,
            continue: 'head',
            resume: { fingerprint: 'other', after: 'gone' },
          }),
        },
        continuation: { page: async () => ({ subjects: rows, next: null }) },
      }),
      { route: () => 1 },
    ).list(actor, { stream: 'home', cursor: 'opaque' }, 1, ['en']),
  ).rejects.toMatchObject({ name: 'FeedRefusedError', code: 'stale_cursor' });
});

test('current question, kind and Realm intersect the three bounded Home lanes and retain sparse frontiers', async () => {
  const questionId = '00000000-0000-4000-8000-0000000000f1';
  const realmId = '00000000-0000-4000-8000-0000000000f2';
  const [continueMatch, continueAbsent, followingMatch, followingAbsent, discoveryMatch, discoveryAbsent] = [
    '00000000-0000-4000-8000-000000000051',
    '00000000-0000-4000-8000-000000000052',
    '00000000-0000-4000-8000-000000000053',
    '00000000-0000-4000-8000-000000000054',
    '00000000-0000-4000-8000-000000000055',
    '00000000-0000-4000-8000-000000000056',
  ];
  const [continueNext, followingNext, discoveryNext] = [
    '00000000-0000-4000-8000-000000000057',
    '00000000-0000-4000-8000-000000000058',
    '00000000-0000-4000-8000-000000000059',
  ];
  const admitted = new Set([continueMatch, followingMatch, discoveryMatch, continueNext, followingNext, discoveryNext]);
  const seen: { discovery?: unknown; following?: unknown; continuation?: unknown } = {};
  let encodedPosition: FeedPosition | undefined;
  const defaults = ports();
  const page = await createFeedApplication(
    {
      ...defaults,
      question: {
        open: async (_actor, id) => {
          expect(id).toBe(questionId);
          return {
            id,
            revision: 7,
            qualify: async (candidates) =>
              candidates.map(({ item }) =>
                item?.destination.kind === 'subject' && admitted.has(item.destination.id) ? 'current' : 'absent',
              ),
            finish: async () => undefined,
          };
        },
      },
      cursor: {
        fingerprint: (value) => JSON.stringify(value),
        encode: async (_actor, _query, _languages, position) => {
          encodedPosition = position;
          return 'selected-question-next';
        },
        decode: async () => encodedPosition!,
      },
      realm: {
        open: async (_actor, id) => {
          expect(id).toBe(realmId);
          return { realmId, finish: async () => undefined };
        },
        openPopulation: async (_actor, selected) => ({ realmId: selected.realmId, finish: async () => undefined }),
      },
      continuation: {
        page: async (_actor, query) => {
          seen.continuation = query;
          if (query.cursor) return { subjects: [continueRow(continueNext, '2026-01-01T00:00:03.000Z')], next: null };
          return {
            subjects: [
              continueRow(continueMatch, '2026-01-01T00:00:02.000Z'),
              continueRow(continueAbsent, '2026-01-01T00:00:01.000Z'),
            ],
            next: 'continue-next',
          };
        },
      },
      following: {
        page: async (input) => {
          seen.following = input;
          if (input.cursor) return { candidates: [{ item: item('following', followingNext) }], next: false };
          return {
            candidates: [{ item: item('following', followingMatch) }, { item: item('following', followingAbsent) }],
            next: 'following-next',
          };
        },
      },
      discovery: {
        page: async (input) => {
          seen.discovery = input;
          if (input.cursor) return { candidates: [{ item: item('discovery', discoveryNext) }], next: false };
          return {
            candidates: [{ item: item('discovery', discoveryMatch) }, { item: item('discovery', discoveryAbsent) }],
            next: 'discovery-next',
          };
        },
      },
    },
    { route: () => 1 },
  ).list(
    {
      kind: 'account',
      accountId: '00000000-0000-4000-8000-000000000001',
      scopes: ['follow:list', 'library_entry:list', 'progress_session:list'],
    },
    { stream: 'home', limit: 20, kind: 'schema:Book', realmId, ratingQuestionId: questionId },
    1,
    ['en'],
  );

  expect(page.feedItems.map((row) => [row.source, row.key.id])).toEqual([
    ['continue', continueMatch],
    ['following', followingMatch],
    ['discovery', discoveryMatch],
  ]);
  expect(page.sources).toEqual({ discovery: 'ready', following: 'ready', continue: 'ready' });
  expect(page.next).toBe('selected-question-next');
  expect(encodedPosition?.ratingQuestionRevision).toBe(7);
  expect(seen.continuation).toMatchObject({ kind: 'schema:Book', realmId });
  expect(seen.following).toMatchObject({ kind: 'schema:Book', realm: { realmId } });
  expect(seen.discovery).toMatchObject({ kind: 'schema:Book', realmId });
  expect(encodedPosition?.ratingQuestionRevision).toBe(7);

  const nextPage = await createFeedApplication(
    {
      ...defaults,
      question: {
        open: async (_actor, id) => ({
          id,
          revision: 7,
          qualify: async (candidates) =>
            candidates.map(({ item }) =>
              item?.destination.kind === 'subject' && admitted.has(item.destination.id) ? 'current' : 'absent',
            ),
          finish: async () => undefined,
        }),
      },
      cursor: {
        fingerprint: (value) => JSON.stringify(value),
        encode: async () => 'selected-question-end',
        decode: async () => encodedPosition!,
      },
      realm: {
        open: async () => ({ realmId, finish: async () => undefined }),
        openPopulation: async () => ({ realmId, finish: async () => undefined }),
      },
      continuation: {
        page: async (_actor, query) => {
          expect(query.cursor).toBe('continue-next');
          return { subjects: [continueRow(continueNext, '2026-01-01T00:00:03.000Z')], next: null };
        },
      },
      following: {
        page: async (input) => {
          expect(input.cursor).toBe('following-next');
          return { candidates: [{ item: item('following', followingNext) }], next: false };
        },
      },
      discovery: {
        page: async (input) => {
          expect(input.cursor).toBe('discovery-next');
          return { candidates: [{ item: item('discovery', discoveryNext) }], next: false };
        },
      },
    },
    { route: () => 1 },
  ).list(
    {
      kind: 'account',
      accountId: '00000000-0000-4000-8000-000000000001',
      scopes: ['follow:list', 'library_entry:list', 'progress_session:list'],
    },
    {
      stream: 'home',
      limit: 20,
      kind: 'schema:Book',
      realmId,
      ratingQuestionId: questionId,
      cursor: 'selected-question-next',
    },
    1,
    ['en'],
  );
  expect(nextPage.feedItems.map((row) => row.key.id)).toEqual([continueNext, followingNext, discoveryNext]);
  expect(nextPage.sources).toEqual({ discovery: 'ready', following: 'ready', continue: 'ready' });

  let sourceReads = 0;
  await expect(
    createFeedApplication(
      {
        ...defaults,
        question: {
          open: async (_actor, id) => ({
            id,
            revision: 7,
            qualify: async () => [],
            finish: async () => undefined,
          }),
        },
        cursor: {
          fingerprint: (value) => JSON.stringify(value),
          encode: async () => 'unused',
          decode: async () => ({
            boundary: '2026-01-01T00:00:00.000Z',
            turn: 0,
            discovery: null,
            following: null,
            continue: null,
            resume: null,
            ratingQuestionRevision: 6,
          }),
        },
        discovery: {
          page: async () => {
            sourceReads++;
            return { candidates: [], next: false };
          },
        },
      },
      { route: () => 1 },
    ).list(
      {
        kind: 'account',
        accountId: '00000000-0000-4000-8000-000000000001',
        scopes: ['follow:list', 'library_entry:list', 'progress_session:list'],
      },
      { stream: 'home', cursor: 'old-question-cursor', ratingQuestionId: questionId },
      1,
      ['en'],
    ),
  ).rejects.toMatchObject({ name: 'FeedRefusedError', code: 'invalid_cursor' });
  expect(sourceReads).toBe(0);
});

test('guest Home advances two review searches without consuming the terminal Discovery window', async () => {
  const guest = { kind: 'anonymous' } as const;
  const uuid = (end: number) => `00000000-0000-7000-8000-00000000000${end}`;
  const query = { ratingQuestionId: uuid(1) };
  const first = uuid(2);
  const second = uuid(3);
  const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(9)]]) };
  const binding = feedBinding(guest, 'home', 20, ['en'], undefined, query);
  const sourceReads: (string | undefined)[] = [];
  const defaults = ports();
  const app = createFeedApplication({
    ...defaults,
    cursor: {
      fingerprint,
      encode: (_, __, ___, position, now) => encodeFeedCursor(tokens, binding, position, now),
      decode: (_, __, ___, cursor, now) => decodeFeedCursor(tokens, binding, cursor, now),
    },
    discovery: {
      async page({ cursor }) {
        sourceReads.push(cursor);
        return {
          candidates: [first, second].map((id) => ({ item: item('discovery', id) })),
          replay: 'opening',
          next: false,
        };
      },
    },
    question: {
      open: async (_, id) => ({
        id,
        revision: 1,
        qualify: async (candidates, after) =>
          candidates.map(({ item }) => {
            const key = item!.key.id;
            if (key === first) return after?.[key] === uuid(4) ? 'current' : { after: uuid(4) };
            if (!after?.[key]) return { after: uuid(5) };
            return after[key] === uuid(6) ? 'current' : { after: uuid(6) };
          }),
        finish: async () => undefined,
      }),
    },
    finish: {
      ...defaults.finish,
      reactionAdvice: async (items) => ({ items, hasTargets: items.length > 0 }),
    },
  });
  const head = await app.list(guest, query, 1, ['en']);
  expect(head).toMatchObject({ feedItems: [], next: expect.any(String), sources: { discovery: 'ready' } });
  const middle = await app.list(guest, { ...query, cursor: head.next! }, 1, ['en']);
  expect(middle).toMatchObject({ feedItems: [], next: expect.any(String), sources: { discovery: 'ready' } });
  expect(middle.next).not.toBe(head.next);
  const end = await app.list(guest, { ...query, cursor: middle.next! }, 1, ['en']);
  expect(end.feedItems.map((entry) => entry.key.id)).toEqual([first, second]);
  expect(end.next).toBeNull();
  expect(sourceReads).toEqual([undefined, 'opening', 'opening', 'opening']);
});

test('one renderer keeps page 20, candidate 160, Continue 6 and no all-candidate fallback', () => {
  expect(feedCandidateBound(20, 7, true) + 3 * 7 + 11).toBe(FEED_CANDIDATE_LIMIT);
  const lanes: Record<'continue' | 'following' | 'discovery', FeedLaneCandidate[]> = {
    continue: [{ item: item('continue', 'a') }, { item: null, after: 'skip' }],
    following: [{ item: item('following', 'a') }],
    discovery: [{ item: item('discovery', 'b') }],
  };
  const merged = mergeFeedLanes({ lanes, turn: 0, limit: 20 });
  expect(merged.items.map((entry) => `${entry.source}:${canonicalFeedObject(entry)}`)).toEqual([
    'continue:semantic:a',
    'discovery:semantic:b',
  ]);
  expect(() => {
    throw new FeedBoundExceededError();
  }).toThrow('Feed native candidate bound exceeded');
});

test('Explore stays within the total read allowance on sparse selections and reopens both original windows', async () => {
  const user = {
    kind: 'account' as const,
    accountId: '00000000-0000-4000-8000-000000000001',
    scopes: ['follow:list', 'library_entry:list', 'progress_session:list', 'subject:search'],
  };
  const inputs: Array<[string | undefined, number, string | undefined]> = [];
  const positions = new Map<string, FeedPosition>();
  const defaults = ports();
  const app = createFeedApplication(
    ports({
      admission: { ...defaults.admission, discovery: async () => 'global' as const },
      cursor: {
        ...defaults.cursor,
        async encode(_, binding, __, position) {
          expect(binding.global).toBeTrue();
          const cursor = 'address-' + positions.size;
          positions.set(cursor, position);
          return cursor;
        },
        async decode(_, __, ___, cursor) {
          return positions.get(cursor)!;
        },
      },
      following: {
        async page() {
          return { candidates: [], next: false };
        },
      },
      discovery: {
        async page({ limit, candidateLimit, focus, outsideFocus, cursor, global }) {
          expect(candidateLimit).toBe(63);
          expect(outsideFocus).toBe(focus ? undefined : 'architecture');
          expect(global).toBeTrue();
          inputs.push([focus, limit, cursor]);
          const row = item(
            'discovery',
            focus ? '00000000-0000-4000-8000-000000000002' : '00000000-0000-4000-8000-000000000003',
          );
          const candidates = [{ item: row }];
          return {
            candidates,
            next: focus ? 'topic-next' : 'broad-next',
            ...(!cursor && { replay: focus ? 'topic-start' : 'broad-start' }),
            retainedDiscovery: {
              async current(ids) {
                expect(ids).toEqual([row.id]);
                return candidates;
              },
              async finish() {},
              async close() {},
            },
          };
        },
      },
    }),
    { route: () => 1 },
  );
  const query = { stream: 'home' as const, mix: 'explore' as const, focus: 'architecture', limit: 20 };
  const head = await app.list(user, query, 1, ['en']);
  expect(head.sources.continue).toBe('not_requested');
  expect(head.feedItems).toHaveLength(2);
  await app.list(user, { ...query, cursor: head.next! }, 1, ['en']);
  const replayed = await app.list(user, { ...query, cursor: head.replay! }, 1, ['en']);
  expect(replayed.feedItems).toEqual(head.feedItems);
  expect(inputs).toEqual([
    ['architecture', 20, undefined],
    [undefined, 20, undefined],
    ['architecture', 20, 'topic-next'],
    [undefined, 20, 'broad-next'],
    ['architecture', 20, 'topic-start'],
    [undefined, 20, 'broad-start'],
  ]);
  await expect(app.list({ kind: 'anonymous' }, query, 1, ['en'])).rejects.toMatchObject({
    code: 'authentication_required',
  });
  await expect(app.list(user, { ...query, stream: 'following' }, 1, ['en'])).rejects.toMatchObject({
    code: 'invalid_request',
  });
});

test('signed Home fills unused places and resumes Discovery at the exact consumed key', async () => {
  const user = {
    kind: 'account' as const,
    accountId: '00000000-0000-4000-8000-000000000001',
    scopes: ['follow:list', 'library_entry:list', 'progress_session:list'],
  };
  const base = ports();
  const app = createFeedApplication(
    ports({
      cursor: {
        ...base.cursor,
        encode: async (_, __, ___, position) => JSON.stringify(position),
        decode: async (_, __, ___, cursor) => JSON.parse(cursor),
      },
      continuation: { page: async () => ({ subjects: [], next: null }) },
      following: {
        page: async () => ({
          candidates: ['a', 'b', 'c', 'd'].map((id) => ({ item: item('following', id) })),
          next: false,
        }),
      },
      discovery: {
        async page({ limit, candidateLimit, cursor }) {
          expect(limit).toBe(20);
          expect(candidateLimit).toBe(82);
          const start = Number(cursor ?? 0);
          return {
            candidates: Array.from({ length: limit }, (_, index) => ({
              item: item('discovery', 'd' + (start + index)),
              after: String(start + index + 1),
            })),
            next: String(start + limit),
          };
        },
      },
    }),
  );
  const head = await app.list(user, {}, 1, ['en']);
  expect(head.feedItems).toHaveLength(20);
  expect(head.feedItems.filter((row) => row.source === 'following')).toHaveLength(4);
  expect(JSON.parse(head.next!).recentPrivate).toEqual(['semantic:a', 'semantic:b', 'semantic:c', 'semantic:d']);
  const next = await app.list(user, { cursor: head.next! }, 1, ['en']);
  expect(next.feedItems.map((row) => row.id)).toEqual(
    Array.from({ length: 20 }, (_, index) => 'discovery:d' + (16 + index)),
  );
});
