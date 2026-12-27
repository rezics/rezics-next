import { expect, test } from 'bun:test';
import type { PoolClient } from 'pg';
import { ProblemError } from '../../src/http/problem-error.ts';
import type { RealmRankOrderObservation, RealmRankOrderSource } from '../../src/rating/realm-rank.ts';
import { createRankTailSource, readRankTail } from '../../src/rating/realm-rank-tail.ts';
import { createRankCatalogue, withLocalRankPage, type LocalRankPage } from '../../src/rating/realm-rank-local.ts';
import { createRankObservations } from '../../src/rating/realm-rank-observation.ts';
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
const member = Object.freeze({
  kind: 'account' as const,
  accountId: id(800),
  clientId: id(801),
  authnEpoch: 3,
  requestedBy: null,
  scopes: Object.freeze(['realm:read', 'definitions:read']),
});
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

const after = { score: '0.0000', name: 'The Tempest', subjectId: id(1) };
const second = '018f0000-0000-7000-8000-00b000000002';

function rankObservation(
  homes: RealmRankOrderObservation['canonicalPopulation']['homes'],
  scoredHomes: RealmRankOrderObservation['scoredHomes'],
): RealmRankOrderObservation {
  return {
    populationId,
    questionPublication: 'published',
    questionProvenance: context.questionProvenance,
    populationHome: { partition: 10, epoch: 1, position: '7' },
    question: {
      id: context.questionId,
      revision: 1,
      label: 'Standard',
      grain: 'work',
      scale: { min: 0, max: 10, displayStep: 0.5 },
    },
    questionIdentity: context.questionIdentity,
    questionRevision: context.questionRevision,
    priorEpoch: context.priorEpoch,
    priorGeneration: context.priorGeneration,
    priorIdentity: context.questionIdentity,
    priorActive: true,
    priorUpdating: false,
    realmAuthority: context.realm.authority,
    realmRevision: context.realm.revision,
    canonicalPopulation: { generation: context.canonicalGeneration, homes },
    publicationGeneration: context.publicationGeneration,
    scoredHomes,
  };
}

function scoredOpening(
  count: number,
  options: {
    firstPage?: boolean;
    retained?: boolean;
    orphan?: boolean;
    stale?: boolean;
    misrouted?: boolean;
    changeAtClose?: 'position' | 'publication';
    denyAt?: number;
    allowance?: number;
  } = {},
) {
  const homes = Array.from({ length: count }, (_, i) => ({
    partition: 10 + i,
    epoch: 1,
    position: '7',
    generation: '2',
  }));
  const scoredHomes = homes
    .slice(0, 2)
    .map((entry) => ({ ...entry, canonicalGeneration: '2', canonicalRevision: '1' }));
  if (options.retained) scoredHomes.push({ ...scoredHomes[0]!, partition: 4095 });
  const observed = rankObservation(homes, scoredHomes);
  const costs = { selections: 0, captures: 0, entries: 0, reservations: 0, rows: 0 };
  const seeks: { partition: number; args: unknown[] }[] = [];
  // Fake the fixed authority, both inventories and the database results. Keep the
  // real capture boundary, home proof, row validation, merge and reservation calls.
  const native = createRankObservations({
    async selection(reader) {
      if (reader !== member || ++costs.selections === options.denyAt) throw new ProblemError('not_found');
      return observed;
    },
    async inventories() {
      costs.captures++;
      const canonical = structuredClone(homes);
      const publications = structuredClone(scoredHomes);
      if (costs.captures === 2) {
        if (options.changeAtClose === 'position') canonical.at(-1)!.position = '8';
        if (options.changeAtClose === 'publication') publications.push({ ...publications[0]!, partition: 12 });
      }
      costs.entries += canonical.length + publications.length;
      return {
        canonicalPopulation: { generation: context.canonicalGeneration, homes: canonical },
        publicationGeneration: context.publicationGeneration,
        scoredHomes: publications,
      };
    },
    async withHome(partition, _deadline, read) {
      const state = scoredHomes.find((entry) => entry.partition === partition) ?? {
        generation: '0',
        canonicalGeneration: options.stale ? '1' : '2',
      };
      const client = {
        async query(_sql: string, values: unknown[]) {
          if (values.length === 3) return { rows: [state] };
          seeks.push({ partition, args: values.slice(6) });
          if (partition === 4095) return { rows: options.orphan ? [{}] : [] };
          let subjectId: string;
          if (partition === 10 && values.length === 7) subjectId = after.subjectId;
          else if (partition === (options.misrouted ? 10 : 11) && values.at(-1) !== second) subjectId = second;
          else return { rows: [] };
          return {
            rows: [
              {
                ...after,
                subjectId,
                mean: '0.0000',
                count: '5',
                priorEpoch: context.priorEpoch,
                revision: '1',
                securityRevision: '1',
                asOf: new Date(context.asOf),
                current: true,
              },
            ],
          };
        },
      } as unknown as PoolClient;
      return read(client, { epoch: 1, position: 7n });
    },
  });
  const read = createRealmRatingScoredReader({
    native,
    observed,
    query: {
      populationId,
      authority: { actor: member },
      deadline: Date.now() + 60_000,
    } as RealmRatingQuery,
    context,
    after: options.firstPage ? null : after,
    size: 1,
    prefix: 'realm-',
    reserve(rows) {
      costs.reservations++;
      costs.rows += rows;
      if (costs.rows > (options.allowance ?? Infinity)) throw new ProblemError('index_not_ready');
    },
  });
  return { read, costs, seeks, native };
}

for (const count of [16, 64, 256]) {
  test(`scored opening across ${count} homes reads ${2 * (count + 2)} inventory entries before the namesake tie`, async () => {
    const { read, costs, seeks } = scoredOpening(count);
    expect((await read(1)).map((hit) => hit.sort)).toEqual([[0, after.name, second]]);
    expect(costs).toEqual({
      selections: 2 * count,
      captures: 2,
      entries: 2 * (count + 2),
      reservations: count,
      rows: count,
    });
    expect(seeks).toEqual(
      Array.from({ length: count }, (_, i) => ({
        partition: 10 + i,
        args: [1, after.score, false, after.name, after.subjectId],
      })),
    );
  });
}

test('scored opening keeps a tied head through a checked first-page refill', async () => {
  const { read, costs, seeks } = scoredOpening(3, { firstPage: true });
  expect((await read(1)).map((hit) => hit.id)).toEqual([after.subjectId]);
  expect((await read(1)).map((hit) => hit.id)).toEqual([second]);
  expect(seeks.map(({ partition }) => partition)).toEqual([10, 11, 12, 10]);
  expect(costs).toEqual({ selections: 8, captures: 4, entries: 20, reservations: 4, rows: 4 });
});

test('scored opening proves retained homes empty without a cursor and only refills the consumed home', async () => {
  const { read, costs, seeks } = scoredOpening(3, { retained: true });
  expect((await read(1)).map((hit) => hit.id)).toEqual([second]);
  expect(seeks.at(-1)).toEqual({ partition: 4095, args: [] });
  expect(await read(1)).toEqual([]);
  expect(seeks.at(-1)).toEqual({ partition: 11, args: [1, after.score, false, after.name, second] });
  expect(costs).toEqual({ selections: 10, captures: 4, entries: 24, reservations: 5, rows: 5 });
});

test('scored opening brackets even an empty union and refuses changed evidence after a winner', async () => {
  const empty = scoredOpening(0);
  expect(await empty.read(1)).toEqual([]);
  expect(empty.costs).toEqual({ selections: 2, captures: 2, entries: 0, reservations: 0, rows: 0 });
  for (const changeAtClose of ['position', 'publication'] as const) {
    const changed = scoredOpening(3, { changeAtClose });
    await expect(changed.read(1)).rejects.toMatchObject({ code: 'search_restart_required' });
    expect(changed.seeks).toHaveLength(3);
  }
});

test('scored opening checks current authority on both sides of each home and charges before reading', async () => {
  for (const denyAt of [2, 3]) {
    const denied = scoredOpening(3, { denyAt });
    await expect(denied.read(1)).rejects.toMatchObject({ code: 'not_found' });
    expect(denied.seeks).toHaveLength(1);
    expect(denied.costs.rows).toBe(3);
  }
  const capped = scoredOpening(3, { allowance: 2 });
  await expect(capped.read(1)).rejects.toMatchObject({ code: 'index_not_ready' });
  expect(capped.costs.selections).toBe(0);
});

test('scored opening refuses misrouted rows, stale canonical-only homes, retained orphans and missing empty pages', async () => {
  for (const options of [{ misrouted: true }, { stale: true }, { retained: true, orphan: true }])
    await expect(scoredOpening(3, options).read(1)).rejects.toMatchObject({ code: 'index_not_ready' });
  const missing = scoredOpening(3);
  const open = missing.native.readScoredCanonicalHeads;
  missing.native.readScoredCanonicalHeads = async (...args) => (await open(...args)).slice(0, -1);
  await expect(missing.read(1)).rejects.toMatchObject({ code: 'index_not_ready' });
});

test('an unscored seek cannot disclose a scored tuple from a different partition of the order', async () => {
  const f = fixture();
  f.ratings.readScoredFrontiers = async () => ({ context: structuredClone(context), partitions: [] });
  f.ratings.readUnscored = async () => ({ context: structuredClone(context), hits: f.hits });
  await expect(f.run()).rejects.toMatchObject({ code: 'index_not_ready' });
});

for (const count of [14, 64])
  test(`unscored tail after ${count} zero scores reaches the four-vote namesake`, async () => {
    const { source, ratings, hits, run } = fixture();
    const name = 'The Tempest';
    const unscored = id(count + 1);
    const other = '018f0000-0000-7000-8000-00b000000012';
    const scored = Array.from({ length: count }, (_, index) => id(index + 1));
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
    for (const subjectId of [...scored, unscored, other]) {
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
      if (scored.includes(subjectId))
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
    const observed = rankObservation(homes, [{ ...homes[0]!, canonicalGeneration: '1', canonicalRevision: '1' }]);
    let failure: 'pending' | 'stale' | 'short' | 'withdrawn' | 'moved' | 'denied' | undefined;
    const windows: number[] = [];
    const batches: string[][] = [];
    // Model the bounded database result, not the implementation of its indexes.
    // A whole run is one step. A short packet must carry a real empty seek.
    const native: Pick<RealmRankOrderSource, 'readUnscoredCanonicalPartition'> = {
      readUnscoredCanonicalPartition: createRankTailSource(
        async (reader, request, expected) => {
          if (reader !== member) throw new ProblemError('not_found');
          const { partition, after, limit } = request;
          const home = homes[partition - 10]!;
          const position = BigInt(home.position);
          const client = {
            async query(text: string) {
              if (!text.includes('WITH RECURSIVE'))
                return {
                  rows: [
                    {
                      coverage: failure === 'stale' ? '2' : '1',
                      publication: partition === 10 ? '1' : '0',
                      revision: '1',
                      pending: failure === 'pending',
                    },
                  ],
                };
              const local = partition === 10 ? [...scored, unscored] : partition === 11 ? [other] : [];
              const next = local.filter((key) => !after || key > after.id);
              const rows = [];
              const step = (id: string | null, ranked = false, lastId = id) => ({
                id,
                name: id ? name : null,
                securityRevision: id ? '1' : null,
                ranked,
                lastId,
                lastName: lastId ? name : null,
                valid: true,
              });
              if (next.length && scored.includes(next[0]!)) rows.push(step(next[0]!, true, scored.at(-1)!));
              const available = next.filter((key) => !scored.includes(key));
              for (const key of available.slice(0, limit)) rows.push(step(key));
              if (available.length < limit && failure !== 'short') rows.push(step(null));
              return { rows };
            },
          } as unknown as PoolClient;
          return readRankTail(client, request, expected, { epoch: 1, position });
        },
        async (reader, { partition, subjectIds }) => {
          if (reader !== member) throw new ProblemError('not_found');
          batches.push([...subjectIds]);
          return {
            partition,
            epoch: 1,
            position: BigInt(homes[partition - 10]!.position) + (failure === 'moved' ? 1n : 0n),
            figures: subjectIds.map((subjectId) => {
              const active = scored.includes(subjectId) && !(failure === 'withdrawn' && subjectId === id(count));
              return { subjectId, scored: active, figure: active ? figure(subjectId) : null, updating: false };
            }),
          };
        },
      ),
    };
    ratings.readUnscored = async (query, context, request) => {
      const page = await readRealmRatingCanonical(
        {
          native: native as RealmRankOrderSource,
          observed,
          query: {
            ...query,
            authority: { actor: member } as NonNullable<RealmRatingQuery['authority']>,
          },
          context,
          prefix: 'realm-',
          budget: { reserve() {}, window: (size) => size, consume: (size) => windows.push(size), canProbe: () => true },
          disclose: async (rows) => rows.filter((hit) => failure !== 'denied' || hit.id !== unscored),
        },
        request,
      );
      return { context, ...page };
    };
    let cursor: string | undefined;
    const seen = [];
    for (const key of scored) {
      const page = await run(cursor);
      seen.push(...page.subjects.map((subject) => subject.id));
      await page.finalize();
      cursor = page.next!;
      if (seen.at(-1) !== key) break;
    }
    expect(seen).toEqual(scored);
    expect(await decodeRatingCursor(ring, binding, context, cursor!, 1000)).toMatchObject({
      ok: true,
      phase: 'scored',
      after: [0, name, id(count)],
    });
    if (count === 64) {
      for (failure of ['pending', 'stale', 'short', 'withdrawn'] as const)
        await expect(run(cursor)).rejects.toMatchObject({ code: 'index_not_ready' });
      failure = 'moved';
      await expect(run(cursor)).rejects.toMatchObject({ code: 'search_restart_required' });
      failure = 'denied';
      expect((await run(cursor)).subjects.map((subject) => subject.id)).toEqual([other]);
      failure = undefined;
    }
    windows.length = 0;
    batches.length = 0;
    const next = await run(cursor);
    expect(next.subjects.map((subject) => subject.id)).toEqual([unscored]);
    expect(windows).toEqual([2]);
    expect(batches.filter((batch) => batch.length)).toEqual([[unscored, id(1), id(count)], [other]]);
    await next.finalize();
    const final = await run(next.next!);
    expect(final.subjects.map((subject) => subject.id)).toEqual([other]);
    expect(final.next).toBeNull();
    await final.finalize();
  });

test('one local snapshot orders zero across homes and jumps A to C only inside its own home', async () => {
  const {
    canonicalPopulation: _canonical,
    scoredHomes: _scored,
    publicationGeneration: _publication,
    ...scope
  } = rankObservation([], []);
  const selected = { realmId: populationId, questionId: scope.question.id };
  const query = { populationId, authority: { actor: member }, deadline: Date.now() + 60000 } as RealmRatingQuery;
  const a = id(1),
    c = id(64),
    b = second;
  const name = (key: string) => (key === a ? 'A' : key === b ? 'B' : 'C');
  const home = (key: string) => (key === b ? 11 : 10);
  const inventory = [10, 11].map((partition) => ({
    placement: 'one',
    partition,
    epoch: 1,
    position: '7',
    state: 'active',
    generation: '2',
    publication: partition === 10 ? '3' : null,
    covered: '2',
    revision: '1',
    building: false,
    pending: false,
    orphan: false,
  }));
  let selections = 0,
    captures = 0,
    walks = 0,
    proofCount = 0,
    inSnapshot = false;
  let fail: '' | 'deny' | 'prior' | 'move' | 'coverage' | 'pending' | 'missing' = '';
  const client = {
    async query(sql: string, values: unknown[]) {
      if (sql.includes('core.partition_coverage')) {
        captures++;
        const rows = structuredClone(inventory);
        if (fail === 'move' && !inSnapshot) for (const row of rows) row.placement = 'two';
        if (fail === 'coverage') rows[1]!.building = true;
        if (fail === 'pending') rows[0]!.pending = true;
        return { rows };
      }
      expect(inSnapshot).toBe(true);
      if (sql.includes('WITH RECURSIVE walk')) {
        walks++;
        expect(sql).toContain('route/16=requested.home');
        const step = (home: number, step: number, key: string | null, last = key) => ({
          home,
          step,
          id: key,
          name: key && name(key),
          lastId: last,
          lastName: last && name(last),
          securityRevision: key && '1',
          valid: true,
          ranked: key !== last,
        });
        return { rows: [step(10, 1, a, c), step(10, 2, null), ...(fail === 'missing' ? [] : [step(11, 1, b)])] };
      }
      expect(sql).toContain('FROM rating.realm_rank');
      expect(sql).toContain('ORDER BY (-score)');
      expect(values).toContain(scope.priorEpoch);
      const keys = values.includes(a) ? [c] : [a];
      return { rows: keys.map((id) => ({ id, partition: home(id), name: name(id), score: '0.0000' })) };
    },
  } as unknown as PoolClient;
  const catalogue = createRankCatalogue({
    async selection(reader) {
      expect(reader).toBe(member);
      expect(inSnapshot).toBe(false);
      selections++;
      if (selections % 2 === 1 && fail === 'deny') throw new ProblemError('not_found');
      return selections % 2 === 1 && fail === 'prior' ? { ...scope, priorGeneration: '18' } : scope;
    },
    async routed() {
      throw Error('unexpected fallback');
    },
    async connection(_, read) {
      return read(client);
    },
    async snapshot(_, read) {
      inSnapshot = true;
      try {
        return await read(client);
      } finally {
        inSnapshot = false;
      }
    },
    async figures(tx, keys) {
      expect(tx).toBe(client);
      expect(inSnapshot).toBe(true);
      proofCount++;
      return keys.subject_ids.map((subjectId) => {
        const ranked = subjectId !== b;
        const score = ranked ? '0.0000' : null;
        return {
          ...inventory[home(subjectId) - 10]!,
          subjectId,
          node: 'node',
          coverageRevision: '1',
          name: name(subjectId),
          securityRevision: '1',
          rankName: ranked ? name(subjectId) : null,
          rankScore: score,
          score,
          mean: score,
          count: ranked ? '5' : '4',
          priorEpoch: scope.priorEpoch,
          priorGeneration: scope.priorGeneration,
          revision: '1',
          asOf: new Date(context.asOf),
          identity: scope.questionIdentity,
          agrees: true,
        };
      });
    },
  });
  const observed = await catalogue.observe(member, selected, query);
  const native = { catalogue } as RealmRankOrderSource;
  const reservations: number[] = [];
  const reserve = (rows: number) => {
    reservations.push(rows);
  };
  const read = createRealmRatingScoredReader({
    native,
    observed,
    query,
    context,
    after: null,
    size: 1,
    prefix: 'local-',
    reserve,
  });
  expect((await read(1))[0]?.sort).toEqual([0, 'A', a]);
  expect((await read(1))[0]?.sort).toEqual([0, 'C', c]);
  const readTail = () =>
    readRealmRatingCanonical(
      {
        native,
        observed,
        query,
        context,
        prefix: 'local-',
        disclose: async (hits) => hits,
        budget: { reserve, window: () => 1, consume() {}, canProbe: () => true },
      },
      { size: 1, ratingPhase: 'unscored' },
    );
  const page = await readTail();
  expect(page.hits.map((hit) => [hit.sort, hit.figure])).toEqual([[['B', b], null]]);
  expect([selections, captures, walks, proofCount, reservations]).toEqual([7, 7, 1, 3, [1, 1, 1, 1]]);
  for (const [failure, code] of [
    ['deny', 'not_found'],
    ['prior', 'search_restart_required'],
    ['move', 'search_restart_required'],
    ['coverage', 'index_not_ready'],
    ['pending', 'index_not_ready'],
    ['missing', 'index_not_ready'],
  ] as const) {
    selections = 1;
    fail = failure;
    await expect(readTail()).rejects.toMatchObject({ code });
  }
});

test('a private local page drains an abandoned window and withholds its cursor on closing denial', async () => {
  const {
    canonicalPopulation: _canonical,
    scoredHomes: _scored,
    publicationGeneration: _publication,
    ...selection
  } = rankObservation([], []);
  const mask = Buffer.alloc(512);
  const client = {
    async query(sql: string) {
      if (!sql.includes('core.partition_coverage')) return { rows: [] };
      return {
        rows: [
          {
            placement: 'one',
            valid: true,
            available: true,
            size: 0,
            generation: 'f'.repeat(64),
            occupied: mask,
            published: mask,
          },
        ],
      };
    },
  } as unknown as PoolClient;
  const input = { phase: 'scored', after: null, limit: 1 } as const;
  const reserve = () => {};
  let selections = 0;
  let drained = false;
  let escaped!: LocalRankPage;
  let window!: ReturnType<LocalRankPage['read']>;
  const result = withLocalRankPage(
    {
      async selection(actor) {
        expect(actor).toBe(member);
        if (++selections === 2) {
          expect(drained).toBe(true);
          throw new ProblemError('not_found');
        }
        return selection;
      },
      async current() {
        return selection;
      },
      async connection(_, read) {
        return read(client);
      },
      async snapshot(_, read) {
        const value = await read(client);
        drained = true;
        return value;
      },
      async figures() {
        throw Error('an empty seek has no proof IDs');
      },
    },
    member,
    populationId,
    Date.now() + 60000,
    async (page) => {
      escaped = page;
      window = page.read(input, reserve);
      return { next: 'private' };
    },
  );
  await expect(result).rejects.toMatchObject({ code: 'not_found' });
  await expect(window).rejects.toMatchObject({ code: 'index_not_ready' });
  await expect(escaped.read(input, reserve)).rejects.toMatchObject({ code: 'index_not_ready' });
  expect(selections).toBe(2);
});

test('sparse name refills charge zero scores and keep undisclosed gaps before EOF', async () => {
  const {
    canonicalPopulation: _canonical,
    scoredHomes: _scored,
    publicationGeneration: _publication,
    ...selection
  } = rankObservation([], []);
  const mask = Buffer.alloc(512);
  mask[1] = 1 << 2; // Home 10.
  const keys = [1, 2, 3, 4, 5].map(id);
  const scores = new Set([id(4)]);
  const deadline = Date.now() + 60_000;
  const query = { populationId, authority: { actor: member }, deadline } as RealmRatingQuery;
  const client = {
    async query(sql: string, values: unknown[]) {
      if (sql.includes('core.partition_coverage'))
        return {
          rows: [
            {
              placement: 'one',
              valid: true,
              available: true,
              size: 1,
              generation: 'f'.repeat(64),
              occupied: mask,
              published: mask,
            },
          ],
        };
      if (sql.includes('WITH RECURSIVE walk')) {
        // The repeat allowance runs out just at the last key.
        expect(values[1]).toBe(id(5));
        return {
          rows: [
            {
              home: 10,
              step: 1,
              id: null,
              name: null,
              lastId: null,
              lastName: null,
              ranked: false,
              valid: true,
              securityRevision: null,
            },
          ],
        };
      }
      expect(sql).toContain('FROM semantic.subject WHERE true');
      const lower = values[2] as string;
      expect(values.slice(0, 2)).toEqual([true, '']);
      const rows = keys.filter((key) => key > lower).slice(0, Number(values[3]));
      return { rows: rows.map((id) => ({ id, partition: 10, name: null, score: null })) };
    },
  } as unknown as PoolClient;
  const run = (size: number, lower: number, hideLast = false) =>
    withLocalRankPage(
      {
        async selection() {
          return selection;
        },
        async current() {
          return selection;
        },
        async connection(_, read) {
          return read(client);
        },
        async snapshot(_, read) {
          return read(client);
        },
        async figures(_, batch) {
          return batch.subject_ids.map((subjectId) => {
            const score = scores.has(subjectId) ? '0.0000' : null;
            return {
              subjectId,
              partition: 10,
              node: 'one',
              epoch: 1,
              position: '7',
              state: 'active',
              generation: '2',
              publication: '3',
              covered: '2',
              coverageRevision: '1',
              name: null,
              securityRevision: '1',
              count: score ? '5' : '4',
              mean: score,
              score,
              rankScore: score,
              rankName: null,
              priorEpoch: selection.priorEpoch,
              priorGeneration: selection.priorGeneration,
              revision: '1',
              asOf: new Date(context.asOf),
              identity: selection.questionIdentity,
              pending: false,
              agrees: true,
            };
          });
        },
      },
      member,
      populationId,
      deadline,
      async (observed) => {
        const reserve: number[] = [];
        const consume: number[] = [];
        const page = await readRealmRatingCanonical(
          {
            native: {} as RealmRankOrderSource,
            observed,
            query,
            context,
            prefix: 'local-',
            budget: {
              reserve: (n) => reserve.push(n),
              consume: (n) => consume.push(n),
              window: (n) => n,
              canProbe: () => true,
            },
            disclose: async (hits) => (hideLast ? hits.slice(0, -1) : hits),
          },
          { size, after: [null, id(lower)], ratingPhase: 'unscored' },
        );
        return { reserve, consume, ids: page.hits.map((hit) => hit.id), tail: page.tail };
      },
    );
  expect(await run(4, 0)).toEqual({
    local: true,
    result: { reserve: [4, 1], consume: [1, 4], ids: [id(1), id(2), id(3), id(5)], tail: 'open' },
  });
  expect(await run(3, 3, true)).toEqual({
    local: true,
    result: { reserve: [3], consume: [1, 1], ids: [], tail: 'blocked' },
  });
  // The empty second seek still costs one row and one seek.
  expect(await run(5, 0)).toEqual({
    local: true,
    result: { reserve: [5, 1], consume: [1, 4], ids: [id(1), id(2), id(3), id(5)], tail: 'exhausted' },
  });
  for (const n of [2, 3, 5]) scores.add(id(n));
  expect(await run(4, 0)).toEqual({
    local: true,
    result: { reserve: [4, 1, 1], consume: [4, 1], ids: [id(1)], tail: 'exhausted' },
  });
});
