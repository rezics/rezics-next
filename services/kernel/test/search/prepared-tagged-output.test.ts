import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { DiscoveryFilterDocument } from '@rezics/filter';
import type { IndexedSubject, SubjectSource } from '../../src/search/source.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import { currentDiscoveryCandidates } from '../../src/search/discovery-current.ts';
import type { DiscoveryEngineHit, DiscoveryReadContext } from '../../src/search/discovery.ts';
import { checkHits, type Hit } from '../../src/search/disclosure/check.ts';
import { selectCurrentPredicatePage } from '../../src/search/current-predicate.ts';
import type { SubjectSummary } from '../../src/semantic/index.ts';
import { preparedBookPositions, preparedCataloguePlan } from '../../src/search/prepared-catalogue.ts';
import { createPreparedDiscoveryOutputSegment } from '../../src/search/prepared-discovery-output.ts';
import { appendPayload } from '../../src/search/public-filter-preparation-segment.ts';
import { admitTaggedWorkPlan, taggedWorkEngineWindow, taggedWorkRawBound } from '../../src/search/tagged-work-plan.ts';

test('a prepared Book conjunction removes only revalidated absences and keeps raw positions past the page limit', async () => {
  const keyword = Bun.randomUUIDv7();
  const required = { statement: { property: 'schema:keywords', in: [keyword] } };
  const type = { type: { in: ['schema:Book'] } };
  const group = { statement: { property: 'schema:keywords', in: [Bun.randomUUIDv7()] } };
  const plan = { sort: 'id', size: 5, pageSize: 2, text: undefined } as const;
  const filterDocument = { and: [{ and: [type, required] }, group] };
  expect(preparedCataloguePlan({ ...plan, filterDocument })).toEqual({ slots: 2, keyword, branching: false });
  const recipe = { type: { in: ['schema:Recipe'] } };
  const mixed = { or: [{ and: [type, group] }, recipe] };
  expect(preparedCataloguePlan({ ...plan, filterDocument: { and: [required, mixed, { not: type }] } })).toEqual({
    slots: 2,
    keyword: undefined,
    branching: true,
  });
  for (const unsupported of [
    { and: [required, { or: [type, { not: recipe }] }] },
    { and: [type, { not: { not: required } }] },
    { and: [required, type, { or: [group, { statement: { ...group.statement, inverse: true as const } }] }] },
  ])
    expect(preparedCataloguePlan({ ...plan, filterDocument: unsupported })).toBeUndefined();
  expect(preparedCataloguePlan({ ...plan, filterDocument: { and: [type, { not: required }] } })).toBeUndefined();
  expect(
    preparedCataloguePlan({ ...plan, filterDocument: { and: [type, { or: [group, required] }] } }),
  ).toBeUndefined();
  expect(
    preparedCataloguePlan({ ...plan, filterDocument: { and: [{ type: { in: ['schema:Recipe'] } }, group] } }),
  ).toEqual({ slots: 2, keyword: undefined, branching: false });

  const hits = Array.from({ length: 8 }, () => ({ id: Bun.randomUUIDv7() }));
  const positions = [0, 2, 3, 4, 5, 6, 7];
  const select = (stable: boolean) =>
    preparedBookPositions(
      hits,
      positions,
      keyword,
      async (ids, values, deadline) => {
        expect(ids).toEqual(positions.map((position) => hits[position]!.id));
        expect(values).toEqual([keyword]);
        expect(deadline).toBe(1234);
        return { matches: [false, 'not_proven', false, true, false, true, true], revalidate: async () => stable };
      },
      1234,
    );
  expect(await select(true)).toEqual([2, 4, 6, 7]);
  expect(await select(false)).toEqual(positions);
});

test('catalogue attachment requires the same literal tag in every positive alternative', () => {
  const id = Bun.randomUUIDv7();
  const common = { statement: { property: 'schema:keywords', in: [id] } };
  const local = { statement: { property: 'schema:keywords', in: [Bun.randomUUIDv7()] } };
  const book = { type: { in: ['schema:Book'] } };
  const recipe = { type: { in: ['schema:Recipe'] } };
  const plan = { sort: 'id', size: 5, pageSize: 2, text: undefined } as const;
  const first = { and: [book, local, common] };
  const second = { and: [common, book] };
  const result = { slots: 2, keyword: id, branching: true };
  expect(preparedCataloguePlan({ ...plan, filterDocument: { or: [first, second] } })).toEqual(result);
  expect(preparedCataloguePlan({ ...plan, filterDocument: { or: [first, { and: [recipe, common] }] } })).toEqual({
    ...result,
    keyword: undefined,
  });
  for (const missing of [book, { and: [book, { not: common }] }, { or: [book, second] }, common])
    expect(preparedCataloguePlan({ ...plan, filterDocument: { or: [first, missing] } })).toBeUndefined();
});

test('a live negative keyword needs proved absence even when no indexed tag or overflow marker exists', async () => {
  const id = Bun.randomUUIDv7();
  const keyword = Bun.randomUUIDv7();
  const hit: Hit = { id, partition: partitionOf(routeOf(id)!), securityRevision: 1, matched: [] };
  const book: IndexedSubject = {
    id,
    type: 'schema:Book',
    visibility: 'visible',
    redirect: null,
    securityRevision: 1,
    labels: [],
    aliases: [],
    descriptions: [],
    statements: [],
  };
  for (const answer of [true, false, 'not_proven'] as const) {
    let probes = 0;
    const source: SubjectSource = {
      async read(partition) {
        return { partition, position: 1n, subjects: [book] };
      },
      async count() {
        return { position: 1n, count: 1 };
      },
      async matchRelationFacets(partition, requests) {
        expect(partition).toBe(hit.partition);
        expect(requests).toEqual([{ subject: id, property: 'schema:keywords', value: keyword, proveAbsence: true }]);
        probes++;
        return [answer];
      },
    };
    const result = await checkHits(source, [hit], new Map(), {
      filter: { not: { statement: { property: 'schema:keywords', in: [keyword] } } },
      relationProperties: ['schema:keywords'],
      includeOutcomes: true,
      allowDefiniteRelationNonmatches: true,
      requireLiveKeyword: true,
    });
    expect(probes).toBe(1);
    expect(result.passed.map(({ hit }) => hit.id)).toEqual(answer === false ? [id] : []);
    expect(result.outcomes).toEqual([answer === 'not_proven' ? 'not_proven' : !answer]);
    expect(!!result.relationRejected).toBe(answer === 'not_proven');
    if (answer === false) {
      // A proved absence matches the negative. Losing its source position before
      // the second read must reject the page, never return an empty collection.
      let position = 1n;
      const changing = {
        ...source,
        async read(partition: number) {
          return { partition, position: position++, subjects: [book] };
        },
      };
      await expect(
        checkHits(changing, [hit], new Map(), {
          filter: { not: { statement: { property: 'schema:keywords', in: [keyword] } } },
          relationProperties: ['schema:keywords'],
          allowDefiniteRelationNonmatches: true,
          requireLiveKeyword: true,
          requireStablePage: true,
        }),
      ).rejects.toThrow('index_not_ready');
      for (const epoch of [3, 4]) {
        let closed = false;
        const anchored: SubjectSource = {
          ...source,
          async read(partition) {
            return { partition, position: 1n, epoch: 3, subjects: [book] };
          },
          async prepareRelationFacets() {
            return { bounds: [], match: async () => [false], revalidate: async () => true };
          },
          async readAnchors(ids, _, opening) {
            expect(ids).toEqual([id]);
            expect(opening?.get(hit.partition)).toEqual({ position: 1n, epoch: 3 });
            closed = true;
            return new Map([
              [
                hit.partition,
                {
                  partition: hit.partition,
                  position: 2n,
                  epoch,
                  bookUnchangedSince: 1n,
                  subjects: [book],
                },
              ],
            ]);
          },
        };
        const page = checkHits(anchored, [hit], new Map(), {
          filter: { not: { statement: { property: 'schema:keywords', in: [keyword] } } },
          relationProperties: ['schema:keywords'],
          allowDefiniteRelationNonmatches: true,
          requireLiveKeyword: true,
          requireStablePage: true,
        });
        if (epoch === 3) expect((await page).passed.map(({ hit }) => hit.id)).toEqual([id]);
        else await expect(page).rejects.toThrow('index_not_ready');
        expect(closed).toBe(true);
      }
    }
  }
});

test('a current catalogue can confirm a moved home only at the same owner, closing position and full contents', async () => {
  const id = Bun.randomUUIDv7();
  const tag = Bun.randomUUIDv7();
  const partition = partitionOf(routeOf(id)!);
  const hit: Hit = { id, partition, securityRevision: 1, matched: [] };
  const book: IndexedSubject = {
    id,
    type: 'schema:Recipe',
    visibility: 'visible',
    redirect: null,
    securityRevision: 1,
    labels: [],
    aliases: [],
    descriptions: [],
    statements: [],
  };
  for (const change of ['progress', 'fact', 'owner', 'position', 'relation'] as const) {
    let reads = 0;
    let closed = false;
    const source: SubjectSource = {
      async read() {
        reads++;
        if (reads === 1) return { partition, position: 1n, epoch: 3, subjects: [book] };
        return {
          partition,
          position: change === 'position' ? 3n : 2n,
          epoch: change === 'owner' ? 4 : 3,
          subjects: [change === 'fact' ? { ...book, labels: [{ language: 'en', value: 'Changed' }] } : book],
        };
      },
      async count() {
        return { position: 1n, count: 1 };
      },
      async prepareRelationFacets() {
        return {
          bounds: [],
          match: async () => [true],
          revalidate: async () => {
            closed = true;
            return change !== 'relation';
          },
        };
      },
      async readAnchors() {
        return new Map([[partition, { partition, position: 2n, epoch: 3, subjects: [book] }]]);
      },
    };
    const result = checkHits(source, [hit], new Map(), {
      filter: { statement: { property: 'schema:keywords', in: [tag] } },
      relationProperties: ['schema:keywords'],
      requireStablePage: true,
    });
    if (change === 'progress') expect((await result).passed.map(({ hit }) => hit.id)).toEqual([id]);
    else await expect(result).rejects.toThrow('index_not_ready');
    if (change === 'progress' || change === 'relation') expect(closed).toBe(true);
    expect(reads).toBe(2);
  }
});

const RAW = 670;
const REJECTED = 650;
const PAGE = 20;

test('segmented tagged preparation resumes past same-statement qualifier rejects and serving rechecks withdrawal', async () => {
  const ids = Array.from({ length: RAW }, () => Bun.randomUUIDv7()).sort();
  const matches = new Set<string>(ids.slice(REJECTED));
  const uncertain = new Set<string>();
  const visibility = new Map<string, IndexedSubject['visibility']>(ids.map((id) => [id, 'visible']));
  const subjects = new Map<string, IndexedSubject>(
    ids.map((id) => [
      id,
      {
        id,
        type: 'schema:Book',
        visibility: 'visible',
        redirect: null,
        securityRevision: 1,
        labels: [],
        aliases: [],
        descriptions: [],
        statements: [],
      },
    ]),
  );
  const source: SubjectSource = {
    async read(partition, requested) {
      return {
        partition,
        position: 1n,
        subjects: requested.flatMap((id) => {
          const subject = subjects.get(id);
          return subject ? [{ ...subject, visibility: visibility.get(id)! }] : [];
        }),
      };
    },
    async count() {
      return { position: 1n, count: RAW };
    },
    async matchRelationFacets(partition, probes) {
      return probes.map((probe) => {
        expect(partitionOf(routeOf(probe.subject)!)).toBe(partition);
        expect(probe.qualifiers).toHaveLength(1);
        if (uncertain.has(probe.subject)) return 'not_proven';
        return matches.has(probe.subject);
      });
    },
  };
  const registry = createDiscoveryRegistry({
    release: bundledRelease,
    semantic: {
      source,
      async hydrate(requested) {
        return new Map<string, SubjectSummary>(
          requested.map((id) => [
            id,
            {
              id,
              type: 'schema:Book',
              types: ['schema:Book'],
              label: null,
              creativeWork: true,
              cover: null,
            },
          ]),
        );
      },
      icons: Object.fromEntries(Object.keys(bundledRelease.types).map((kind) => [kind, 'catalogue'])),
    },
    accounts: {
      source: {
        async read(partition) {
          return { partition, position: 1n, accounts: [] };
        },
        async count(partition) {
          return { partition, position: 1n, count: 0 };
        },
        async page(partition) {
          return { partition, position: 1n, accounts: [], next: null };
        },
      },
      async hydrate() {
        return new Map();
      },
      labels: { en: 'Accounts' },
      icon: 'account',
    },
  });
  const filter: DiscoveryFilterDocument = {
    statement: {
      property: 'schema:genre',
      in: ['018f0000-0000-7000-8000-000000000001'],
      concept: { scheme: '018f0000-0000-7000-8000-000000000002' },
      qualifiers: [{ property: 'rezics:sourceTagWeight', range: { gte: 2, unit: '1' } }],
    },
  };
  const currentFilter = {
    statement: {
      property: 'schema:genre',
      in: ['018f0000-0000-7000-8000-000000000001'],
      qualifiers: [{ property: 'rezics:sourceTagWeight', range: { gte: 2, unit: '1' } }],
    },
  };
  const raw: DiscoveryEngineHit[] = ids.map((id) => ({
    key: { owner: 'semantic', kind: 'schema:Book', route: routeOf(id)!, id },
    index: 'prepared-tagged',
    sourcePosition: '1',
    revision: '1',
    matched: [],
    sort: [id],
  }));
  const saved: string[] = [];
  let rawCount = 0;
  let outputCount = 0;
  const append = async (batch: readonly DiscoveryEngineHit[]) => {
    const next = await createPreparedDiscoveryOutputSegment({
      hits: batch,
      ownerRows: batch.map(({ key }) => ({ original: key.id, terminal: key.id })),
      ownerPositions: batch.map((_hit, index) => index),
      rawCount,
      outputCount,
      filter,
      registry,
      release: bundledRelease,
    });
    saved.push(appendPayload(next.entries));
    rawCount = next.rawCount;
    outputCount = next.outputCount;
  };
  for (let start = 0; start < 400; start += 100) await append(raw.slice(start, start + 100));

  // Reopen only committed append payloads; the raw frontier includes each definite reject.
  const reopen = () =>
    saved.flatMap(
      (payload) =>
        JSON.parse(payload) as {
          raw_ordinal: number;
          output_ordinal: number | null;
          payload: { hit: DiscoveryEngineHit; owner: { original: string; terminal: string } };
        }[],
    );
  let restored = reopen();
  rawCount = restored.length;
  outputCount = restored.filter(({ output_ordinal }) => output_ordinal !== null).length;
  for (let start = rawCount; start < RAW; start += 100) await append(raw.slice(start, Math.min(start + 100, RAW)));
  restored = reopen();

  expect(rawCount).toBe(RAW);
  expect(outputCount).toBe(PAGE);
  expect(restored.map(({ raw_ordinal }) => raw_ordinal)).toEqual(ids.map((_id, index) => index));
  const outputRows = restored
    .filter((row): row is typeof row & { output_ordinal: number } => row.output_ordinal !== null)
    .sort((left, right) => left.output_ordinal - right.output_ordinal);
  expect(outputRows.map(({ payload }) => payload.hit.key.id)).toEqual(ids.slice(REJECTED));

  const plan = admitTaggedWorkPlan({
    filter: { and: [{ kind: { in: ['schema:Book'] } }, filter] },
    kindCountLeaf: 0,
    sort: 'id',
    limit: PAGE,
    registeredKinds: new Set(['schema:Book']),
  });
  expect(taggedWorkRawBound(true, plan, PAGE)).toBe(600);
  expect(taggedWorkEngineWindow({ prepared: true, remainingHits: PAGE, remainingRaw: outputCount })).toBe(PAGE);

  const preparedHits = outputRows.map(({ payload }) => payload.hit);
  const readContext = {
    actor: { kind: 'anonymous' },
    access: {},
    deadline: Date.now() + 30_000,
  } as DiscoveryReadContext;
  const current = await currentDiscoveryCandidates(registry, preparedHits, undefined, bundledRelease, readContext);
  const page = selectCurrentPredicatePage(preparedHits, current, { limit: PAGE, exhausted: true });
  expect(page.hits.map(({ key }) => key.id)).toEqual(ids.slice(REJECTED));
  expect(page.exhausted).toBe(true);

  const unknownId = ids[0]!;
  uncertain.add(unknownId);
  const unknownHit: Hit = {
    id: unknownId,
    partition: partitionOf(routeOf(unknownId)!),
    securityRevision: 1,
    matched: [],
  };
  const unknown = await checkHits(source, [unknownHit], new Map(), {
    filter: currentFilter,
    relationProperties: ['schema:genre'],
    includeOutcomes: true,
  });
  expect(unknown.outcomes).toEqual(['not_proven']);
  expect(unknown.relationRejected).toBe(true);

  const withdrawn = outputRows[0]!.payload.hit;
  visibility.set(withdrawn.key.id, 'hidden');
  const currentAfterWithdrawal = await currentDiscoveryCandidates(
    registry,
    [withdrawn],
    undefined,
    bundledRelease,
    readContext,
  );
  expect(currentAfterWithdrawal.has(withdrawn)).toBe(false);
});
