import { expect, test } from 'bun:test';
import type { FilterDocument, SpoilerThreshold } from '@rezics/filter';
import type { OrderedCollectionRead } from '../../src/library/contract/index.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/standard-question.ts';
import { SEARCH_GLOBAL_CONTEXT } from '../../src/search/global-context.ts';
import {
  captureCollection,
  captureTitlePackets,
  collectionPredicate,
  collectionWindow,
  openCollectionPage,
  orderedSelectionInputs,
  type CollectionOrderInput,
} from '../../src/search/collection-order.ts';
import {
  orderedCollectionIdentity,
  orderedCollectionRows,
  sealedCollectionScores,
  seekCollectionPage,
  titleCollectionIdentity,
  verifyCollectionPage,
  visitorCollectionIdentity,
} from '../../src/search/collection-ordered-page.ts';
import { createCurrentTextMatcher } from '../../src/search/disclosure/current-text.ts';
import { admitSearchRequest, requiresAdvancedSearch } from '../../src/search/request.ts';
import { subjectPartition, type IndexedSubject } from '../../src/search/source.ts';
import { createFakeSource } from './support/fake-source.ts';

const id = (n: number) => `018f0000-0000-7000-8000-00${n % 2 ? 'a0' : 'b0'}${String(n).padStart(8, '0')}`;
const [a, b, zero, unrated, excluded, below, other] = [id(1), id(2), id(3), id(4), id(5), id(6), id(7)] as const;
const tag = id(8);
const filter: FilterDocument = {
  and: [
    { type: { in: ['schema:Book'] } },
    { not: { statement: { property: 'schema:keywords', in: [tag] } } },
    { statement: { property: 'schema:wordCount', range: { type: 'quantity', unit: '1', gte: '1000000.0000000001' } } },
  ],
};
const release = {
  digest: 'release',
  head: 1,
  release: {
    types: { 'schema:Book': { facets: ['schema:keywords', 'schema:wordCount'] } },
    properties: {
      'schema:keywords': { datatype: 'wikibase-item', relation: { group: 'classification' } },
      'schema:wordCount': { datatype: 'quantity', units: ['1'] },
    },
  },
};
const cursors = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(21)]]) };
const options = {
  cursors,
  limit: 2,
  now: Date.UTC(2026, 11, 27),
  binding: {
    operation: 'subjects.search.collection',
    principal: 'account:' + id(9),
    request: { filter, text: 'Harbor' },
  },
};
const epoch = { questionId: STANDARD_QUESTION_ID, populationId: SEARCH_GLOBAL_CONTEXT.id, priorEpoch: 1 };
const asOf = '2026-12-27T00:00:00Z';

test('only catalogue hits admit membership and bind the full request including population and exact page size', () => {
  const anchor = { collection: { id: id(10) } };
  const scoped = { and: [anchor, filter] };
  const request = { filter: scoped, text: 'Harbor', sort: 'rating' as const, population: { realm: id(11) } };
  expect(requiresAdvancedSearch(request)).toBe(true);
  expect(() => admitSearchRequest(request)).toThrow();
  expect(() => admitSearchRequest({ ...request, sort: 'name' }, true)).toThrow();
  expect(() => admitSearchRequest({ filter: anchor, sort: 'collections' }, true)).toThrow();
  for (const limit of [1, 20, 50, 100]) {
    const result = admitSearchRequest({ ...request, limit }, true);
    expect(result.collection?.residual).toEqual(filter);
    expect(result.bindingRequest).toEqual({ ...request, limit });
  }
  expect(admitSearchRequest({ filter: anchor }, true).sort).toBe('name');
  expect(admitSearchRequest({ filter: anchor, text: 'Harbor' }, true).sort).toBe('relevance');
});

function fixture() {
  const source = createFakeSource();
  const population = {
    digest: 'support',
    generation: 1,
    indexUuid: 'physical',
    subjectIds: [other, unrated, excluded, b, a, below, zero],
  };
  const names = new Map([
    [a, 'Twins'],
    [b, 'Twins'],
    [zero, 'Siege'],
    [unrated, 'Orchards'],
  ]);
  const subjects = new Map<string, IndexedSubject>();
  for (const key of population.subjectIds) {
    const amount = key === below ? '1000000' : '1000000.0000000001';
    const score = key === a ? 6 : key === b ? 3 : key === zero ? 0 : 10;
    const subject: IndexedSubject = {
      id: key,
      type: 'schema:Book',
      visibility: 'visible',
      redirect: null,
      securityRevision: 1,
      labels: [{ language: 'en', value: names.get(key) ?? 'Excluded' }],
      aliases: key === b ? [{ language: 'en', value: 'Harbor' }] : [],
      descriptions: key === b || key === other ? [] : [{ language: 'en', value: 'Harbor' }],
      statements: [{ property: 'schema:wordCount', value: amount, facet: { kind: 'quantity', unit: '1', amount } }],
      ...(key !== unrated && {
        publicRating: { ...epoch, subjectId: key, count: 5, revision: '1', mean: score, score, asOf },
      }),
    };
    if (key === excluded) subject.statements.push({ property: 'schema:keywords', value: tag, facet: { kind: 'item' } });
    subjects.set(key, subject);
    source.put(subject);
  }
  const matcher = createCurrentTextMatcher(async (_analyzer, values) =>
    values.map((token) => [{ token, position: 0, startOffset: 0, endOffset: token.length }]),
  );
  const input: CollectionOrderInput = {
    normalizeNames: async (names) => names,
    filter,
    release,
    source,
    observeRelease: async () => release,
    currentText: (subjects) => matcher.matchesTexts(subjects, { kind: 'term', value: 'Harbor' }),
    views: async (ids) =>
      new Map(
        ids.map((key) => {
          const value = subjects.get(key)!.publicRating;
          return [
            key,
            {
              revision: value?.revision ?? '0',
              figure: {
                questionId: epoch.questionId,
                populationId: epoch.populationId,
                scale: { min: 0, max: 10, displayStep: 1 },
                count: value?.count ?? 0,
                state: value ? 'ready' : 'insufficient_data',
                mean: value?.mean ?? null,
                score: value?.score ?? null,
              },
            },
          ];
        }),
      ),
    order: { kind: 'global', read: async () => epoch },
  };
  const predicate = collectionPredicate(filter, release);
  async function read(cursor?: string) {
    return (await openCollectionPage({ ...options, ...(cursor && { cursor }) }))(input, predicate, population);
  }
  return { input, subjects, population, read };
}

test('prepared text and a scalar veto require the original source at both captures, even for an empty page', async () => {
  const { input, population } = fixture();
  population.subjectIds = [a];
  const veto: FilterDocument = {
    not: { statement: { property: 'schema:wordCount', range: { type: 'quantity', unit: '1', gte: '100' } } },
  };
  const predicate = collectionPredicate(veto, release);
  const prepared = orderedSelectionInputs(predicate, release, true);
  expect(prepared.foreign).toBeFalse();
  expect(prepared.statements).toBeTrue();
  const selection = { ...input, prepared, filter: veto };
  await expect(captureCollection(selection, predicate, population)).rejects.toMatchObject({ code: 'index_not_ready' });
  const opened: string[][] = [];
  let expired = false;
  input.source.forOrderedSelection = (properties) => ({
    async read(home, ids) {
      opened.push([...properties]);
      if (expired) throw new Error('expired origin');
      return input.source.read(home, ids);
    },
  });
  const cut = await captureCollection(selection, predicate, population);
  expect(cut.rows).toEqual([]);
  expired = true;
  await expect(cut.finalize()).rejects.toThrow('expired origin');
  expect(opened).toEqual(Array(2).fill(['schema:name', 'schema:alternateName', 'schema:wordCount']));
  expect((await captureCollection({ ...input, filter: veto }, predicate, population)).rows).toEqual([]);
});

test('simple prepared text uses guarded terms while only a bare local code can ignore unrelated changes', async () => {
  const { input, population } = fixture();
  population.subjectIds = [b];
  delete input.filter;
  input.order = { kind: 'name' };
  input.termsDeadline = options.now + 1;
  const predicate = collectionPredicate(undefined, release);
  input.prepared = orderedSelectionInputs(predicate, release, true);
  const home = subjectPartition(b);
  let calls = 0;
  input.source.forOrderedSelection = (properties) => ({
    async readCandidateTerms(ids) {
      expect([...properties]).toEqual(['schema:name', 'schema:alternateName']);
      calls++;
      return new Map([[home, await input.source.read(home, ids)]]);
    },
    async read() {
      throw new Error('unexpected full read');
    },
  });
  const cut = await captureCollection(input, predicate, population);
  expect(cut.rows.map((row) => row.point.subject.id)).toEqual([b]);
  await cut.finalize();
  expect(calls).toBe(2);
  const activation = {
    ...release,
    release: {
      ...release.release,
      properties: { ...release.release.properties, 'schema:inLanguage': { datatype: 'string' } },
    },
  };
  const local: FilterDocument = { not: { statement: { property: 'schema:inLanguage', in: ['en'] } } };
  const dependencies = (doc?: FilterDocument) =>
    orderedSelectionInputs(collectionPredicate(doc, activation), activation, false);
  expect(dependencies()).toEqual({ properties: new Set(), statements: false, foreign: false });
  expect(dependencies(local)).toEqual({ properties: new Set(['schema:inLanguage']), statements: true, foreign: false });
  expect(dependencies({ or: [local, filter] }).foreign).toBeTrue();
});

test('only one forward Book keyword with scalar declarations can narrow the foreign cut', () => {
  const book = { type: { in: ['schema:Book'] } };
  const exact = { statement: { property: 'schema:keywords', in: [tag] } };
  const positive = { and: [book, exact] };
  const prepare = (doc: FilterDocument, activation = release, threshold?: SpoilerThreshold) =>
    orderedSelectionInputs(collectionPredicate(doc, activation), activation, true, threshold);
  expect(prepare(filter).keyword).toBe(tag);
  expect(prepare(positive).keyword).toBe(tag);
  const withQualifier = (datatype: string) => ({
    ...release,
    release: {
      ...release.release,
      properties: {
        ...release.release.properties,
        'schema:keywords': { ...release.release.properties['schema:keywords'], qualifiers: ['qualifier'] },
        qualifier: { datatype },
      },
    },
  });
  expect(prepare(filter, withQualifier('quantity')).keyword).toBe(tag);
  for (const conservative of [
    prepare(filter, withQualifier('wikibase-item')),
    prepare(filter, release, 0),
    prepare(exact),
    prepare({ or: [book, exact] }),
    prepare({ and: [book, exact, { not: exact }] }),
    prepare({ and: [book, { statement: { ...exact.statement, inverse: true } }] }),
    prepare({ and: [book, { statement: { ...exact.statement, in: [tag, other] } }] }),
  ]) {
    expect(conservative.keyword).toBeUndefined();
    expect(conservative.foreign).toBeTrue();
  }
});

test('anonymous Collection orders require the same visit on Next and store only opaque commitments', async () => {
  const nonce = 'ab'.repeat(32);
  const binding = { ...options.binding, principal: 'anonymous' };
  const first = await openCollectionPage({ ...options, binding });
  const identify = (page: typeof first, visit = nonce, observation = 'private-cut') =>
    visitorCollectionIdentity(page, visit, id(10), observation, 1);
  const current = identify(first);
  expect(current.basis).toMatch(/^[0-9a-f]{64}$/);
  expect(current.observation).toMatch(/^[0-9a-f]{64}$/);
  expect(identify(first, 'cd'.repeat(32)).basis).not.toBe(current.basis);
  const signed = await openCollectionPage(options);
  expect(identify(signed).basis).not.toBe(current.basis);
  const cut = { basis: 'live', validUntil: options.now + 5000 };
  const turn: OrderedCollectionRead = {
    kind: 'ready',
    episode: id(11),
    count: 3,
    watermark: 'checked',
    seek: async () =>
      [a, b].map((terminal) => ({ terminal, original: terminal, occurrence: id(12), key: Buffer.of(1) })),
    retire: async () => {},
    finish: async () => {},
    validateThrough: async () => {},
  };
  const { next } = await seekCollectionPage(first, current, turn, cut);
  const second = await openCollectionPage({ ...options, binding, cursor: next! });
  expect(identify(second).after).toBe(b);
  expect(() => identify(second, 'cd'.repeat(32))).toThrow();
  expect(() => identify(second, nonce, 'changed')).toThrow();
});

test('a shared title cursor resumes at the unconsumed support under the same visit and reader cut', async () => {
  const nonce = 'ab'.repeat(32);
  const request = { filter: { collection: { id: tag } }, sort: 'name', limit: 100 };
  const binding = { ...options.binding, principal: 'anonymous', request };
  const first = await openCollectionPage({ ...options, binding, limit: request.limit });
  const identify = (page: typeof first, visit = nonce, observation = 'title-order') =>
    titleCollectionIdentity(page, visit, tag, observation, 7);
  const initial = identify(first);
  const lookahead = { terminal: b, original: a, occurrence: other, keyDigest: 'f'.repeat(64) };
  const watermark = 'c'.repeat(64) + '.8';
  const cursor = await initial.next(lookahead, watermark);
  const page = await openCollectionPage({ ...first.options, cursor });
  const resumed = identify(page);
  expect(resumed.at).toEqual(lookahead);
  expect(resumed.previous).toBe(watermark);
  expect(resumed.basis).toBe(initial.basis);
  expect(resumed.page).not.toBe(initial.page);
  const rebuilt = identify(first, nonce, 'rebuilt');
  expect(rebuilt.slot).toBe(initial.slot);
  expect(rebuilt.basis).not.toBe(initial.basis);
  expect(rebuilt.page).not.toBe(initial.page);
  expect(() => titleCollectionIdentity(page, nonce, tag, 'title-order', 8)).toThrow();
  expect(() => identify(page, 'cd'.repeat(32))).toThrow();
  expect(() => identify(page, nonce, 'renamed')).toThrow();
  expect(() => visitorCollectionIdentity(page, nonce, tag, 'title-order', 7)).toThrow();
});

function locator(terminal: string) {
  return { terminal, original: terminal, occurrence: terminal, keyDigest: 'f'.repeat(64) };
}

test('shared title presentation keeps a promoted match in its own packet and rechecks exclusions', async () => {
  const { input, population, subjects } = fixture();
  input.order = { kind: 'name' };
  const views = input.views;
  const observed: string[][] = [];
  input.views = async (ids) => {
    observed.push([...ids]);
    return views(ids);
  };
  delete input.currentText;
  input.normalizeNames = async () => {
    throw new Error('A published order without text must not contact the analyzer');
  };
  // Both labels are Twins. A global sort would move a ahead of b and hide the inverted boundary.
  const cut = await captureTitlePackets(input, collectionPredicate(filter, release), {
    ...population,
    indexUuid: null,
    batches: [[locator(b), locator(excluded)], [locator(a)]],
  });
  expect(cut.packets.flatMap((packet) => packet.inputs)).toEqual([
    { terminal: b, label: 'Twins' },
    { terminal: excluded, label: 'Excluded' },
    { terminal: a, label: 'Twins' },
  ]);
  expect(cut.packets.map(({ rows }) => rows.map(({ point }) => point.subject.id))).toEqual([[b], [a]]);
  subjects.get(excluded)!.securityRevision++;
  await expect(cut.finalize()).rejects.toMatchObject({ code: 'search_restart_required' });
  expect(observed).toEqual([[b, a], [b, a]]);
});

test('live title text retains both the analyzer output and exact lookahead input', async () => {
  const { input, population, subjects } = fixture();
  input.order = { kind: 'name' };
  input.normalizeNames = async (names) => names.map(() => 'twins');
  const cut = await captureTitlePackets(input, collectionPredicate(filter, release), {
    ...population,
    batches: [[locator(a)], [locator(b)]],
  });
  expect(cut.packets[1]!.inputs).toEqual([{ terminal: b, label: 'Twins', live: 'twins' }]);
  subjects.get(b)!.labels[0]!.value = 'Ｔwins';
  await expect(cut.finalize()).rejects.toMatchObject({ code: 'search_restart_required' });
});

test('sealed order preserves zero, missing names and equal scores across an exact page boundary', async () => {
  const { input, population, subjects } = fixture();
  const predicate = collectionPredicate(filter, release);
  const witnesses = population.subjectIds.map((terminal, n) => ({
    terminal,
    original: terminal,
    occurrence: id(n + 100),
  }));
  const ranked = await captureCollection(input, predicate, population);
  const compare = (l: { key: Uint8Array; terminal: string }, r: { key: Uint8Array; terminal: string }) =>
    Buffer.compare(l.key, r.key) || Buffer.compare(Buffer.from(l.terminal), Buffer.from(r.terminal));
  const rows = orderedCollectionRows('rating', witnesses, ranked.rows.toReversed()).sort(compare);
  expect(rows.map((row) => row.terminal)).toEqual([a, b, zero, unrated]);
  verifyCollectionPage('rating', rows, ranked.rows);
  input.order = { kind: 'name' };
  input.normalizeNames = async (names) => names.map((name) => (name === 'Orchards' ? null : name));
  const names = await captureCollection(input, predicate, population);
  expect(
    orderedCollectionRows('name', witnesses, names.rows.toReversed())
      .sort(compare)
      .map((row) => row.terminal),
  ).toEqual([zero, a, b, unrated]);

  subjects.get(a)!.securityRevision = 8;
  input.order = {
    kind: 'sealed-relevance',
    scores: new Map([
      [a, 4],
      [b, 4],
      [zero, 4.25],
      [unrated, 0],
    ]),
  };
  const scored = await captureCollection(input, predicate, population);
  const sealed = orderedCollectionRows('relevance', witnesses, scored.rows.toReversed()).sort(compare);
  expect(sealed.map((row) => row.terminal)).toEqual([zero, a, b, unrated]);
  expect(sealedCollectionScores(sealed)).toEqual(new Map(input.order.scores));
  verifyCollectionPage('relevance', sealed, scored.rows);
  subjects.get(a)!.securityRevision++;
  const changed = await captureCollection(input, predicate, population);
  expect(() => verifyCollectionPage('relevance', sealed, changed.rows)).toThrow();

  const reader = {
    kind: 'account' as const,
    accountId: id(9),
    clientId: id(13),
    requestedBy: null,
    scopes: ['subject:read'],
    authnEpoch: 2,
  };
  const request = { filter: { collection: { id: id(10) } }, text: 'Harbor', limit: 2 };
  const admission = admitSearchRequest(request, true);
  const binding = { ...options.binding, request: admission.bindingRequest };
  const first = await openCollectionPage({ ...options, binding });
  const identity = orderedCollectionIdentity(first, reader, id(10), admission, 'cut', 1);
  expect(identity.basis).not.toContain('Harbor');
  expect(identity.basis).not.toContain('subject:read');
  const cut = { basis: 'verified', validUntil: options.now + 5000 };
  const turn: OrderedCollectionRead = {
    kind: 'ready',
    episode: id(14),
    count: 4,
    watermark: 'verified',
    async seek(after, limit, proof) {
      expect(proof).toBe(cut);
      const offset = after === null ? 0 : sealed.findIndex((row) => row.terminal === after) + 1;
      return sealed.slice(offset, offset + limit);
    },
    async retire() {
      throw Error('unexpected retirement');
    },
    async validateThrough() {
      throw Error('unexpected checkpoint');
    },
    async finish() {
      throw Error('unexpected finish');
    },
  };
  const start = await seekCollectionPage(first, identity, turn, cut);
  const last = await openCollectionPage({ ...options, binding, cursor: start.next! });
  const same = orderedCollectionIdentity(last, reader, id(10), admission, 'cut', 1);
  const end = await seekCollectionPage(last, same, turn, cut);
  expect([...start.rows, ...end.rows]).toEqual(sealed);
  expect(end.next).toBeNull();
  expect(() => orderedCollectionIdentity(last, { ...reader, authnEpoch: 3 }, id(10), admission, 'cut', 1)).toThrow();
  expect(() => orderedCollectionIdentity(last, reader, id(10), admission, 'changed', 1)).toThrow();
  await expect(seekCollectionPage(last, same, { ...turn, episode: id(15) }, cut)).rejects.toMatchObject({
    code: 'search_restart_required',
  });
  await expect(seekCollectionPage(last, same, { ...turn, seek: async () => [] }, cut)).rejects.toMatchObject({
    code: 'search_restart_required',
  });
});

test('complete Collection predicate precedes every order, with Global cards and a proved unscored end', async () => {
  const { input, read, subjects } = fixture();
  const ids = (result: Awaited<ReturnType<typeof read>>) => result.page.map(({ subject }) => subject.id);
  const first = await read();
  await first.finalize();
  expect(ids(first)).toEqual([a, b]);
  input.order = {
    kind: 'realm',
    read: async (keys) => ({
      basis: 'selected',
      figures: keys.map((subjectId) => {
        const score = subjectId === a ? 3 : subjectId === b ? 5 : 0;
        return {
          subjectId,
          name: subjects.get(subjectId)!.labels[0]!.value,
          securityRevision: 1,
          updating: false,
          scored: subjectId !== unrated,
          figure:
            subjectId === unrated
              ? null
              : { subjectId, count: 5, revision: '1', priorEpoch: 1, score, mean: score, asOf },
        };
      }),
    }),
  };
  const realm = await read();
  expect(ids(realm)).toEqual([b, a]);
  expect(realm.page.map((row) => row.figure.score)).toEqual([3, 6]);
  const tail = await read(realm.next!);
  expect(ids(tail)).toEqual([zero, unrated]);
  expect(tail.next).toBeNull();
  await tail.finalize();
  input.order = { kind: 'name' };
  expect(ids(await read())).toEqual([unrated, zero]);
  input.order = {
    kind: 'relevance',
    read: async (keys) => {
      expect([...keys].sort()).toEqual([a, b, zero, unrated].sort());
      return [zero, b, unrated, a].map((id, index) => ({
        id,
        partition: subjectPartition(id),
        securityRevision: 1,
        matched: [],
        sort: [5 - index, id],
        index: 'fixture',
      }));
    },
  };
  expect(ids(await read())).toEqual([zero, b]);
});

test('reject stale continuation, viewer change and a newly qualifying earlier Subject during projection', async () => {
  const { read, population, subjects } = fixture();
  const first = await read();
  const cursor = first.next!;
  await expect(
    openCollectionPage({ ...options, cursor, binding: { ...options.binding, principal: 'anonymous' } }),
  ).rejects.toMatchObject({ code: 'invalid_request' });
  population.digest = 'other';
  await expect(read(cursor)).rejects.toMatchObject({ code: 'search_restart_required' });
  population.digest = 'support';
  subjects.get(excluded)!.statements.pop();
  await expect(first.finalize()).rejects.toMatchObject({ code: 'search_restart_required' });
  await expect(read(cursor)).rejects.toMatchObject({ code: 'search_restart_required' });
});

test('a partial keyed text order cannot produce a successful first page', async () => {
  const { input, read } = fixture();
  input.order = {
    kind: 'relevance',
    read: async (keys) =>
      keys.slice(0, 2).map((id, i) => ({
        id,
        index: 'fixture',
        partition: subjectPartition(id),
        securityRevision: 1,
        matched: [],
        sort: [2 - i, id],
      })),
  };
  await expect(read()).rejects.toMatchObject({ code: 'index_not_ready' });
});

test('inconclusive evidence for an excluded candidate withholds the entire page', async () => {
  const { input, read } = fixture();
  input.source.matchRelationFacets = async (_partition, probes) => probes.map(() => 'not_proven' as const);
  await expect(read()).rejects.toMatchObject({ code: 'index_not_ready' });
});

for (const [limit, size, requirePacket] of [
  [50, 75, false],
  [100, 149, true],
] as const) {
  test(`${requirePacket ? 'visitor' : 'ordinary'} ${limit}-slot pages use one cross-home terms packet and bind the requested limit`, async () => {
    const { input, subjects, population } = fixture();
    const ids = Array.from({ length: size }, (_, index) => id(index + 10));
    const source = createFakeSource();
    for (const [i, key] of ids.entries()) {
      const value = i === 0 ? 'Zulu' : i === 1 ? 'alpha' : 'Beta';
      const subject = { ...subjects.get(unrated)!, id: key, labels: [{ language: 'en', value }], statements: [] };
      subjects.set(key, subject);
      source.put(subject);
    }
    const readHome = source.read;
    const batches: number[] = [];
    source.readCandidateTerms = async (keys) => {
      batches.push(keys.length);
      return new Map(
        await Promise.all(
          [...Map.groupBy(keys, subjectPartition)].map(
            async ([home, group]) => [home, await readHome(home, group)] as const,
          ),
        ),
      );
    };
    source.read = async () => {
      throw new Error('unexpected per-home fallback');
    };
    population.subjectIds = ids;
    input.source = source;
    input.termsDeadline = options.now + 1;
    input.requirePacket = requirePacket;
    input.order = { kind: 'name' };
    input.normalizeNames = async (names) =>
      names.map((name) => (name === 'Zulu' ? 'zulu' : name === 'Beta' ? 'beta' : name));
    delete input.filter;
    delete input.currentText;
    const predicate = collectionPredicate(undefined, release);
    function open(limit: number, cursor?: string) {
      return openCollectionPage({
        ...options,
        limit,
        binding: { ...options.binding, request: { filter: { collection: { id: tag } }, limit } },
        ...(cursor && { cursor }),
      });
    }
    const first = await (await open(limit))(input, predicate, population);
    expect(first.page).toHaveLength(limit);
    await first.finalize();
    const next = first.next!;
    await expect(open(20, next)).rejects.toMatchObject({ code: 'invalid_request' });
    const last = await (await open(limit, next))(input, predicate, population);
    expect(last.page).toHaveLength(size - limit);
    expect(last.next).toBeNull();
    expect([...first.page, ...last.page].map((point) => point.subject.id)).toEqual([
      ids[1]!,
      ...ids.slice(2).sort(),
      ids[0]!,
    ]);
    await last.finalize();
    expect(batches).toEqual([size, size, size, size]);
    if (requirePacket) {
      source.readCandidateTerms = async () => null;
      await expect((await open(limit))(input, predicate, population)).rejects.toMatchObject({
        code: 'index_not_ready',
      });
    }
  });
}

test('both complete passes, exhaustion probes and keyed relevance fit the original page allowance', () => {
  for (const slots of [1, 20, 50, 100]) {
    const { candidates, bound } = collectionWindow(slots, true);
    expect(2 * bound + 2 * (bound - 1)).toBeLessThanOrEqual(candidates);
    expect(collectionWindow(slots, false).bound).toBeLessThanOrEqual(2 * slots + 1);
  }
  expect(collectionWindow(1, false).bound).toBe(3);
  expect(collectionWindow(20, true).bound).toBe(31);
  expect(collectionWindow(50, true).bound).toBe(76);
  expect(collectionWindow(100, true).bound).toBe(100);
  expect(collectionWindow(100, false).bound).toBe(100);
});

test('an empty selected Realm still needs closing authority and a stable basis', async () => {
  const { input, read, population } = fixture();
  population.subjectIds = [];
  let basis = 'eligible';
  input.order = {
    kind: 'realm',
    read: async (ids) => {
      expect(ids).toEqual([]);
      return { basis, figures: [] };
    },
  };
  const result = await read();
  expect(result.page).toEqual([]);
  expect(result.next).toBeNull();
  basis = 'changed';
  await expect(result.finalize()).rejects.toMatchObject({ code: 'search_restart_required' });
});

test('visitor windows fund the final seek before the last pair disclosure even after scoring', () => {
  for (const relevance of [true, false]) {
    for (let slots = 1; slots <= 100; slots++) {
      const { visitorLimit, candidates } = collectionWindow(slots, relevance);
      const n = visitorLimit - 1;
      expect(visitorLimit).toBeLessThanOrEqual(2 * slots + 1);
      const afterFirstAndScores = candidates - 2 * n - (relevance ? 2 * n : 0);
      expect(afterFirstAndScores).toBeGreaterThanOrEqual(visitorLimit);
      expect(afterFirstAndScores - n).toBeGreaterThanOrEqual(n);
    }
  }
  expect(collectionWindow(100, false).visitorLimit).toBe(151);
});
