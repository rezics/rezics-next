import { expect, test } from 'bun:test';
import type { PoolClient } from 'pg';
import type { RealmRankOrderObservation, RealmRankOrderSource } from '../../src/rating/realm-rank.ts';
import {
  copyScoredCanonicalRequest,
  readScoredCanonicalPartition,
  type RealmRankScoredCanonicalRequest,
} from '../../src/rating/realm-rank-canonical-order.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/votes.ts';
import { decodeRatingCursor } from '../../src/search/rating-cursor.ts';
import { createRealmRatingScoredReader, readRealmRatingCanonical } from '../../src/search/realm-rating-native-read.ts';
import {
  readRealmRatingOrder,
  type RealmRatingContext,
  type RealmRatingHit,
  type RealmRatingQuery,
  type RealmRatingSource,
} from '../../src/search/realm-rating-order.ts';
import { createFakeSource } from './support/fake-source.ts';

const id = (n: number) => `018f0000-0000-7000-8000-00a0${String(n).padStart(8, '0')}`;
const populationId = id(900);
const context: RealmRatingContext = {
  questionId: STANDARD_QUESTION_ID,
  populationId,
  priorEpoch: 17,
  realm: { authority: 'realm-read-1', revision: 'figures-1' },
  generation: 1,
  asOf: '2026-11-01T00:00:00.000Z',
  questionIdentity: 'standard-question-1',
  questionRevision: 1,
  questionProvenance: 'provenance-1',
  observation: 'observation-1',
  priorGeneration: '17',
  canonicalGeneration: 'canonical-1',
  publicationGeneration: 'publication-1',
  meaningDigest: null,
  searchGeneration: 1,
  priorActive: true,
  priorUpdating: false,
};
const ring = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(19)]]) };
const binding = {
  operation: 'subjects.search.realm_rating',
  principal: 'anonymous',
  request: { sort: 'rating' },
};

function fixture() {
  const source = createFakeSource();
  const zeta = id(2);
  const alpha = id(1);
  source.put({
    id: zeta,
    type: 'schema:Book',
    visibility: 'visible',
    redirect: null,
    securityRevision: 1,
    labels: [{ language: 'en', value: 'Zeta' }],
    aliases: [],
    descriptions: [],
    statements: [],
  });
  source.put({
    id: alpha,
    type: 'schema:Book',
    visibility: 'visible',
    redirect: null,
    securityRevision: 1,
    labels: [{ language: 'en', value: 'Alpha' }],
    aliases: [],
    descriptions: [],
    statements: [],
  });

  const query: RealmRatingQuery = {
    principal: 'anonymous',
    populationId,
    release: undefined,
    meaningDigest: undefined,
    text: undefined,
    filter: undefined,
    deadline: Date.now() + 60_000,
  };
  const hits: RealmRatingHit[] = [
    {
      id: alpha,
      index: 'native-realm',
      partition: 10,
      securityRevision: 1,
      matched: [],
      ratingPhase: 'scored',
      position: 0n,
      threshold: 5,
      figure: {
        questionId: STANDARD_QUESTION_ID,
        populationId,
        subjectId: alpha,
        count: 5,
        mean: 5,
        score: 8,
        priorEpoch: 17,
        revision: '3',
        asOf: context.asOf,
      },
      sort: [8, 'Alpha', alpha],
    },
    {
      id: zeta,
      index: 'native-realm',
      partition: 10,
      securityRevision: 1,
      matched: [],
      ratingPhase: 'scored',
      position: 0n,
      threshold: 5,
      figure: {
        questionId: STANDARD_QUESTION_ID,
        populationId,
        subjectId: zeta,
        count: 5,
        mean: 5,
        score: 8,
        priorEpoch: 17,
        revision: '3',
        asOf: context.asOf,
      },
      sort: [8, 'Zeta', zeta],
    },
  ];
  const ratings: RealmRatingSource = {
    async observe() {
      return structuredClone(context);
    },
    async readScoredFrontiers(_input, _observed, request) {
      const start = request.after ? hits.findIndex((hit) => hit.id === request.after!.at(-1)) + 1 : 0;
      const snapshot = await source.read(10, []);
      return {
        context: structuredClone(context),
        partitions: [
          {
            partition: 10,
            hits: hits.slice(start, start + request.size).map((hit) => ({ ...hit, position: snapshot.position })),
          },
        ],
      };
    },
    async readUnscored() {
      return { context: structuredClone(context), hits: [] };
    },
  };

  const run = (cursor?: string) =>
    readRealmRatingOrder({
      ratings,
      source,
      query,
      cursors: ring,
      binding,
      limit: 1,
      now: 1000,
      ...(cursor ? { cursor } : {}),
    });
  return { run, ratings, hits, alpha, zeta, source };
}

test('canonical name ties oppose legacy descending UUID order across first, next and final pages', async () => {
  const f = fixture();
  expect(f.alpha.localeCompare(f.zeta)).toBeLessThan(0);
  const first = await f.run();
  expect(first.subjects.map(({ id }) => id)).toEqual([f.alpha]);
  expect(first.next).toBeString();
  await first.finalize();
  const next = await f.run(first.next!);
  expect(next.subjects.map(({ id }) => id)).toEqual([f.zeta]);
  expect(next.next).toBeString();
  await next.finalize();
  const final = await f.run(next.next!);
  expect(final.subjects).toEqual([]);
  expect(final.next).toBeNull();
  await final.finalize();
});

test('a global scored boundary reaches tied and empty homes but returned subjects must be local', async () => {
  const first = id(1);
  const second = '018f0000-0000-7000-8000-00b000000002';
  const after = { score: '0.0000', name: 'The Tempest', subjectId: first };
  const home = { epoch: 1, position: 7n };
  const homes = [10, 11, 12].map((partition) => ({ partition, epoch: 1, position: '7', generation: '2' }));
  const observation: Pick<
    RealmRankOrderObservation,
    'questionIdentity' | 'priorEpoch' | 'priorGeneration' | 'canonicalPopulation' | 'scoredHomes'
  > = {
    questionIdentity: context.questionIdentity,
    priorEpoch: context.priorEpoch,
    priorGeneration: context.priorGeneration,
    canonicalPopulation: { generation: context.canonicalGeneration, homes },
    scoredHomes: homes.slice(0, 2).map((entry) => ({ ...entry, canonicalGeneration: '2', canonicalRevision: '1' })),
  };
  const observed = observation as RealmRankOrderObservation;
  const seeks = new Map<number, RealmRankScoredCanonicalRequest['after']>();
  function seek(input: RealmRankScoredCanonicalRequest, subjectId?: string) {
    const request = copyScoredCanonicalRequest(input);
    const publication = observed.scoredHomes.find((entry) => entry.partition === request.partition);
    const state = publication ?? { generation: '0', canonicalGeneration: '2' };
    const row = {
      ...after,
      subjectId,
      mean: '0.0000',
      count: '5',
      priorEpoch: context.priorEpoch,
      revision: '1',
      securityRevision: '1',
      asOf: new Date(context.asOf),
      current: true,
    };
    // Supply only the two database results. Rating validates both the request and the returned row.
    const results = [[state], subjectId ? [row] : []];
    const client = { query: async () => ({ rows: results.shift() }) } as unknown as PoolClient;
    seeks.set(request.partition, request.after);
    return readScoredCanonicalPartition(client, request, observed, home);
  }
  const native = {
    readScoredCanonicalPartition: (_actor, input) => seek(input, input.partition === 11 ? second : undefined),
  } as RealmRankOrderSource;
  const read = createRealmRatingScoredReader({
    native,
    observed,
    query: { populationId, authority: { actor: { kind: 'anonymous' } } } as RealmRatingQuery,
    context,
    after,
    size: 1,
    prefix: 'realm-',
    reserve: () => {},
  });
  expect((await read(1)).map((hit) => hit.sort)).toEqual([[0, after.name, second]]);
  expect(seeks.size).toBe(3);
  for (const { partition } of homes) expect(seeks.get(partition)).toEqual(after);

  const request = { realmId: populationId, questionId: context.questionId, partition: 10, after, limit: 1 };
  await expect(seek(request, second)).rejects.toMatchObject({ code: 'index_not_ready' });
});

test('an unscored seek cannot disclose a scored tuple from a different partition of the order', async () => {
  const f = fixture();
  f.ratings.readScoredFrontiers = async () => ({ context: structuredClone(context), partitions: [] });
  f.ratings.readUnscored = async () => ({ context: structuredClone(context), hits: f.hits });
  await expect(f.run()).rejects.toMatchObject({ code: 'index_not_ready' });
});

test('the last scored page retires consecutive zero-score repeats so the tied unscored work fits on Next', async () => {
  const { source, ratings, hits, run } = fixture();
  const name = 'The Tempest';
  const unscored = '018f0000-0000-7000-8000-00b000000012';
  const scored = Array.from({ length: 11 }, (_, index) => id(index + 1));
  const template = hits[0]!;
  const figure = (subjectId: string) => ({
    subjectId,
    count: 5,
    mean: 0,
    score: 0,
    priorEpoch: 17,
    revision: '1',
    asOf: context.asOf,
  });
  hits.length = 0;
  for (const subjectId of [...scored, unscored]) {
    source.put({
      id: subjectId,
      type: 'schema:Book',
      visibility: 'visible',
      redirect: null,
      securityRevision: 1,
      labels: [{ language: 'en', value: name }],
      aliases: [],
      descriptions: [],
      statements: [],
    });
    if (subjectId !== unscored)
      hits.push({
        ...template,
        id: subjectId,
        sort: [0, name, subjectId],
        figure: { ...figure(subjectId), questionId: context.questionId, populationId },
      });
  }
  const homes = await Promise.all(
    [10, 11, 12].map(async (partition) => ({
      partition,
      epoch: 1,
      generation: '1',
      position: String((await source.read(partition, [])).position),
    })),
  );
  const canonicalPopulation: RealmRankOrderObservation['canonicalPopulation'] = { homes, generation: '1' };
  const native: Pick<RealmRankOrderSource, 'readCanonicalPartition'> = {
    async readCanonicalPartition(_actor, { partition, after, limit }) {
      const ids = partition === 10 ? scored : partition === 11 ? [unscored] : [];
      const candidates = ids
        .filter((id) => !after || id > after.id)
        .slice(0, limit)
        .map((id) => ({
          id,
          name,
          securityRevision: 1,
          proof: {
            subjectId: id,
            scored: id !== unscored,
            figure: id === unscored ? null : figure(id),
            updating: false as const,
          },
        }));
      return { partition, epoch: 1, position: (await source.read(partition, [])).position, candidates };
    },
  };
  let withholdThird = false;
  const windows: number[] = [];
  ratings.readUnscored = async (query, context, request) => {
    const page = await readRealmRatingCanonical(
      {
        native: native as RealmRankOrderSource,
        observed: { canonicalPopulation } as RealmRankOrderObservation,
        query: { ...query, authority: { actor: { kind: 'anonymous' } } as NonNullable<RealmRatingQuery['authority']> },
        context,
        prefix: 'realm-',
        budget: { reserve() {}, window: (size) => size, consume: (size) => windows.push(size), canProbe: () => true },
        disclose: async (rows) => rows.filter((hit) => !withholdThird || hit.id !== id(3)),
      },
      request,
    );
    return { context, ...page };
  };

  let cursor: string | undefined;
  for (const expected of scored.slice(0, 10)) {
    const page = await run(cursor);
    expect(page.subjects.map((subject) => subject.id)).toEqual([expected]);
    cursor = page.next!;
  }
  // The first extra head is denied. Do not refill past it to a later scored row.
  withholdThird = true;
  const blocked = await run(cursor);
  expect(await decodeRatingCursor(ring, binding, context, blocked.next!, 1000)).toMatchObject({
    ok: true,
    phase: 'unscored',
    after: [name, id(2)],
  });

  withholdThird = false;
  windows.length = 0;
  const last = await run(cursor);
  expect(last.subjects.map((subject) => subject.id)).toEqual([id(11)]);
  expect(windows).toEqual([2, 1, 1]);
  await last.finalize();
  windows.length = 0;
  const end = await run(last.next!);
  expect(end.subjects.map((subject) => subject.id)).toEqual([unscored]);
  expect(end.next).toBeNull();
  expect(windows).toEqual([3, 3, 2]);
  await end.finalize();
});
