import { expect, test } from 'bun:test';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import type { DiscoveryFilterDocument } from '@rezics/filter';
import { parseText } from '@rezics/search-text';
import type { Access, AccountActor } from '../../src/request/access.ts';
import type { SubjectSummary } from '../../src/semantic/index.ts';
import { routeOf } from '../../src/route/route.ts';
import {
  currentDiscoveryCandidates,
  currentDiscoveryPrimaryCandidates,
  type SubjectHomePositionObservation,
} from '../../src/search/discovery-current.ts';
import { searchSubjectAbout } from '../../src/search/about-search.ts';
import { createDiscoverySearch } from '../../src/search/discovery-service.ts';
import { compareDiscoveryTuple } from '../../src/search/discovery-query.ts';
import type { SearchSortValue } from '../../src/search/cursor.ts';
import { createDiscoveryRegistry } from '../../src/search/discovery-registry.ts';
import { bookFilterPopulationPlan } from '../../src/search/discovery-candidate-coverage.ts';
import { compileDiscoveryCapture, compileDiscoveryConsumerCapture } from '../../src/search/discovery-filter.ts';
import { prepareTerminalDiscoveryWindow } from '../../src/search/terminal-discovery-window.ts';
import { proveKindCount } from '../../src/search/kind-count-proof.ts';
import { predicateIdentity, selectCurrentPredicatePage } from '../../src/search/current-predicate.ts';
import { checkHits } from '../../src/search/disclosure/check.ts';
import { compileMatchEvidence } from '../../src/search/match-evidence.ts';
import { compileText } from '../../src/search/text.ts';
import {
  installPublicFilterCoveragePage,
  type BookPageDisclosureCheck,
} from '../../src/search/public-filter-coverage-page.ts';
import type { PublicDiscoveryConsumerOperations } from '../../src/search/public-filter-consumer-contract.ts';
import { emptyScopePublicCost } from '../../src/search/scope-ordered.ts';
import type { PublicFilterSource } from '../../src/semantic/public-filter-source-contract.ts';
import type { DiscoveryEngineHit, DiscoveryReadContext, DiscoveryRegistryOptions } from '../../src/search/discovery.ts';
import { SearchUnavailableError } from '../../src/search/opensearch.ts';
import {
  subjectPartition,
  type IndexedSubject,
  type SubjectAnchorSnapshot,
  type SubjectSnapshot,
} from '../../src/search/source.ts';
import { queryPrivacyCurrentness, queryPrivacyProofs } from '../../src/search/query-privacy.ts';
import { discloseQueryPrivacyPage } from '../../src/search/query-privacy-page.ts';
import { privacyHeads } from './support/query-privacy-heads.ts';
import { createFakeSource } from './support/fake-source.ts';

const unused = async (): Promise<never> => {
  throw new Error('Current disclosure must not read an unrelated producer');
};
const id = (n: number) => `018f0000-0000-7000-8000-00a0${String(n).padStart(8, '0')}`;

test('only the original native Book keyword witness can defer the complete candidate anchor check', async () => {
  const fake = createFakeSource();
  const negative: IndexedSubject = {
    id: id(1),
    type: 'schema:Book',
    visibility: 'visible',
    redirect: null,
    securityRevision: 1,
    labels: [],
    aliases: [],
    descriptions: [],
    statements: [],
  };
  const positive: IndexedSubject = {
    ...negative,
    id: id(2),
    statements: [
      {
        property: 'schema:wordCount',
        value: '+100000',
        facet: { kind: 'quantity', amount: '100000', indexedAmount: 100_000, unit: '1' },
      },
    ],
  };
  fake.put(negative);
  fake.put(positive);
  const partition = subjectPartition(positive.id);
  const ids = [negative.id, positive.id];
  const hits = ids.map((id) => ({ id, partition, securityRevision: 1, matched: [] }));
  let anchorReads = 0;
  let nowReads = 0;
  const keyword = {
    matches: [true],
    async revalidate() {
      nowReads++;
      return true;
    },
    async revalidateOnSnapshot() {
      return true;
    },
  };
  let issued = keyword;
  fake.prepareBookKeywords = async (ids) => {
    expect(ids).toEqual([positive.id]);
    return issued;
  };
  fake.readAnchors = async (requested) => {
    anchorReads++;
    expect(requested).toEqual(ids);
    const snapshot = await fake.read(partition, requested);
    return new Map([
      [
        partition,
        {
          ...snapshot,
          subjects: snapshot.subjects.map((subject) =>
            subject.id === negative.id ? { ...subject, securityRevision: 2 } : subject,
          ),
        },
      ],
    ]);
  };
  const activation = { digest: bundledDigest, head: 1, release: bundledRelease };
  const read = () =>
    checkHits(fake, hits, new Map(), {
      filter: {
        and: [
          { type: { in: ['schema:Book'] } },
          { statement: { property: 'schema:keywords', in: [id(3)] } },
          { statement: { property: 'schema:wordCount', range: { gte: 100_000, unit: '1' } } },
        ],
      },
      candidateTermsDeadline: 1,
      relationProperties: ['schema:keywords'],
      allowDefiniteRelationNonmatches: true,
      openingRelationRelease: activation,
      observeRelationRelease: async () => activation,
      retainBookKeywordClose: true,
      retainBookCandidateAnchors: (proof) => proof === keyword,
    });
  const opened = await read();
  expect(opened.passed.map(({ hit }) => hit.id)).toEqual([positive.id]);
  expect(opened.bookKeywordClose?.originalAnchors).toBe(true);
  expect([anchorReads, nowReads]).toEqual([0, 0]);
  expect(await opened.bookKeywordClose?.now()).toBe(true);
  keyword.matches[0] = false;
  const empty = await read();
  expect(empty.passed).toHaveLength(0);
  expect(empty.bookKeywordClose?.originalAnchors).toBe(true);
  expect([anchorReads, nowReads]).toEqual([0, 1]);
  expect(await empty.bookKeywordClose?.now()).toBe(true);

  issued = { ...keyword, matches: [true] };
  const refused = await read();
  expect(refused.relationRejected).toBe(true);
  expect(refused.passed).toHaveLength(0);
  expect(refused.bookKeywordClose).toBeUndefined();
  expect(anchorReads).toBe(1);
});

const access: Access = new Proxy({} as Access, {
  get() {
    throw new Error('Current disclosure must not consult Access for catalogue visibility');
  },
});
const context: DiscoveryReadContext = {
  actor: { kind: 'anonymous' },
  deadline: 1,
  access,
  languages: ['en'],
};
const editor: DiscoveryReadContext = {
  ...context,
  actor: {
    kind: 'account',
    accountId: id(9),
    clientId: 'editor',
    scopes: [],
    requestedBy: null,
    authnEpoch: 1,
  } satisfies AccountActor,
};
const suspended: DiscoveryReadContext = {
  ...context,
  actor: {
    kind: 'account',
    accountId: id(8),
    clientId: 'suspended',
    scopes: [],
    requestedBy: null,
    authnEpoch: 1,
  } satisfies AccountActor,
};
const book = (n: number, patch: Partial<IndexedSubject> = {}): IndexedSubject => ({
  id: id(n),
  type: 'schema:Book',
  visibility: 'visible',
  redirect: null,
  securityRevision: 1,
  labels: [{ language: 'en', value: `Book ${n}` }],
  aliases: [],
  descriptions: [],
  statements: [{ property: 'schema:keywords', value: 'harem', facet: { kind: 'item' } }],
  ...patch,
});
const hit = (n: number, revision = '1'): DiscoveryEngineHit => ({
  key: { owner: 'semantic', kind: 'schema:Book', route: routeOf(id(n))!, id: id(n) },
  index: 'privacy-g1',
  sourcePosition: '3',
  revision,
  matched: [],
  sort: [id(n)],
});

function registry(subjects: readonly IndexedSubject[], extra: Partial<DiscoveryRegistryOptions> = {}) {
  const rows = new Map(subjects.map((subject) => [subject.id, subject]));
  return createDiscoveryRegistry({
    release: bundledRelease,
    semantic: {
      source: {
        async read(partition, ids): Promise<SubjectSnapshot> {
          return {
            partition,
            position: 3n,
            subjects: ids.flatMap((value) => {
              const subject = rows.get(value);
              return subject && subjectPartition(subject.id) === partition ? [subject] : [];
            }),
          };
        },
        count: unused,
      },
      async hydrate(ids) {
        return new Map(
          ids.flatMap((value) => {
            const subject = rows.get(value);
            return subject
              ? [
                  [
                    value,
                    {
                      id: value,
                      type: subject.type,
                      types: [subject.type],
                      label: subject.labels[0] ? { value: subject.labels[0].value, language: 'en' } : null,
                      creativeWork: true,
                      cover: null,
                    },
                  ],
                ]
              : [];
          }),
        );
      },
      icons: Object.fromEntries(Object.keys(bundledRelease.types).map((kind) => [kind, 'catalogue'])),
    },
    accounts: {
      source: { read: unused, count: unused, page: unused },
      hydrate: unused,
      labels: { en: 'Accounts' },
      icon: 'account',
    },
    ...extra,
  });
}

function disclose(
  subjects: readonly IndexedSubject[],
  candidates: readonly DiscoveryEngineHit[],
  readContext: DiscoveryReadContext = context,
) {
  return currentDiscoveryCandidates(registry(subjects), candidates, undefined, bundledRelease, readContext);
}

test('anonymous, editor and suspended readers share current public hits while hidden and taken-down engine rows are dropped', async () => {
  const subjects = [
    book(1),
    book(2, { visibility: 'hidden', securityRevision: 2 }),
    book(3, { visibility: 'taken_down', securityRevision: 3 }),
  ];
  const candidates = [hit(1), hit(2, '2'), hit(3, '3')];
  for (const readContext of [context, editor, suspended]) {
    const current = await disclose(subjects, candidates, readContext);
    const page = selectCurrentPredicatePage(candidates, current, { limit: 3, exhausted: true });
    expect(page.hits.map((row) => row.key.id)).toEqual([id(1)]);
    expect(page.dropped).toBe(2);
    expect(
      proveKindCount('schema:Book', {
        continuation: false,
        exhausted: true,
        aggregateProof: false,
        witnesses: new Map([['schema:Book', 1]]),
      }),
    ).toEqual({ kind: 'schema:Book', value: 1, exact: false });
  }
});

test('taken-down and withheld facts stay out of the disclosed page and cannot certify a kind total', async () => {
  const subjects = [book(1, { visibility: 'taken_down', securityRevision: 4 }), book(2, { statements: [] })];
  const candidates = [hit(1, '4'), hit(2)];
  const current = await disclose(subjects, candidates);
  const page = selectCurrentPredicatePage(candidates, current, { limit: 2, exhausted: false });
  expect(page.hits.map((row) => row.key.id)).toEqual([id(2)]);
  expect(page.hits[0]).not.toHaveProperty('facts');
  expect(
    proveKindCount('schema:Book', {
      continuation: false,
      exhausted: false,
      aggregateProof: false,
      witnesses: new Map([['schema:Book', 1]]),
    }),
  ).toEqual({ kind: 'schema:Book', value: 1, exact: false });
});

test('a changed reader scope cannot reuse another principal’s kind witnesses', () => {
  expect(
    proveKindCount('schema:Book', {
      continuation: true,
      exhausted: true,
      aggregateProof: true,
      witnesses: new Map([['schema:Book', 4]]),
    }),
  ).toEqual({ kind: 'schema:Book', unavailable: true });
});

test('a withheld property is absent from the current subject even when the engine still carries it', async () => {
  const current = await disclose([book(1, { statements: [] })], [hit(1)]);
  expect([...current.values()]).toHaveLength(1);
  expect([...current.values()][0]).not.toHaveProperty('facts');
});

test('a public-to-private change during paused indexing drops the stale engine hit without reordering survivors', async () => {
  const subjects = [book(1), book(2), book(3)];
  const candidates = [hit(1), hit(2), hit(3)];
  const before = await disclose(subjects, candidates);
  expect(
    selectCurrentPredicatePage(candidates, before, { limit: 3, exhausted: true }).hits.map((row) => row.key.id),
  ).toEqual([id(1), id(2), id(3)]);
  subjects[1] = book(2, { visibility: 'hidden', securityRevision: 8 });
  const after = await disclose(subjects, candidates);
  const page = selectCurrentPredicatePage(candidates, after, { limit: 3, exhausted: true });
  expect(page.hits.map((row) => row.key.id)).toEqual([id(1), id(3)]);
  expect(page.dropped).toBe(1);
});

test('admitted cursors, kind witnesses and exact aggregates stay distinct after current disclosure', async () => {
  const subjects = [book(1), book(2, { visibility: 'hidden', securityRevision: 2 })];
  const candidates = [hit(1), hit(2, '2')];
  const current = await disclose(subjects, candidates);
  const page = selectCurrentPredicatePage(candidates, current, { limit: 2, exhausted: true });
  const proofs = queryPrivacyProofs({
    currentness: queryPrivacyCurrentness(privacyHeads()),
    cursor: { observation: 'paused-index', consumed: page.consumed },
    kinds: ['schema:Book'],
    witnesses: new Map([['schema:Book', page.hits.length]]),
    continuation: false,
    exhausted: true,
    aggregateProof: false,
  });
  expect(proofs.cursor?.kind).toBe('admitted-cursor');
  expect(proofs.kinds.get('schema:Book')?.evidence).toEqual({ kind: 'schema:Book', value: 1, exact: false });
  expect(proofs.aggregates.size).toBe(0);
});

test('current page disclosure keeps remaining order after a paused public-to-private change', async () => {
  const rows = [book(1), book(2), book(3)];
  const examined = rows.map((row, index) => ({
    key: { owner: 'semantic' as const, kind: 'schema:Book', id: row.id },
    sort: [row.id],
    subject: index === 1 ? book(2, { visibility: 'hidden' as const, securityRevision: 8 }) : row,
  }));
  const page = await discloseQueryPrivacyPage({
    currentness: queryPrivacyCurrentness(privacyHeads()),
    examined,
    subjects: new Map(
      examined.flatMap((candidate) =>
        candidate.subject.visibility === 'visible' ? [[candidate, candidate.subject] as const] : [],
      ),
    ),
    limit: 3,
    exhausted: true,
  });
  expect(page.status).toBe('ready');
  expect(page.order).toEqual([id(1), id(3)]);
  expect(page.proofs.kinds.get('schema:Book')?.evidence).toEqual({ kind: 'schema:Book', value: 2, exact: false });
});

test('an unready owner producer is readiness, not an empty successful collection page', async () => {
  const collectionId = id(4);
  await expect(
    currentDiscoveryCandidates(
      registry([], {
        ownerAdapters: {
          collection: { readiness: 'unavailable' },
          review: { readiness: 'unavailable' },
          realm: { readiness: 'unavailable' },
          template: { readiness: 'unavailable' },
        },
      }),
      [
        {
          key: { owner: 'commerce', kind: 'collection', route: routeOf(collectionId)!, id: collectionId },
          index: 'privacy-g1',
          sourcePosition: '3',
          revision: '1',
          matched: [],
          sort: [collectionId],
        },
      ],
      undefined,
      bundledRelease,
      context,
    ),
  ).rejects.toBeInstanceOf(SearchUnavailableError);
});

test('a simple Discovery window reads terms and fresh anchors once across Subject homes', async () => {
  const rows = [book(1), book(2, { id: id(2).replace('00a0', '00b0') })];
  const candidates = rows.map((row) => ({
    ...hit(1),
    key: { ...hit(1).key, route: routeOf(row.id)!, id: row.id },
  }));
  const registryWithTerms = registry(rows);
  const owner = registryWithTerms.entries.find((entry) => entry.owner === 'semantic')!;
  if (owner.owner !== 'semantic') throw new Error('Expected Subject owner');
  const stages: string[] = [];
  const terms = new Map<number, SubjectSnapshot>(
    rows.map((row) => {
      const partition = subjectPartition(row.id);
      return [partition, { partition, position: 3n, subjects: [row] }];
    }),
  );
  const anchors = new Map<number, SubjectAnchorSnapshot>(
    rows.map(({ id, type, visibility, redirect, securityRevision }) => {
      const partition = subjectPartition(id);
      return [partition, { partition, position: 3n, subjects: [{ id, type, visibility, redirect, securityRevision }] }];
    }),
  );
  owner.source.read = unused;
  owner.source.readCandidateTerms = async (ids, deadline) => {
    expect(ids).toEqual(rows.map((row) => row.id));
    expect(deadline).toBe(context.deadline);
    stages.push('terms');
    return terms;
  };
  owner.source.readAnchors = async (ids, deadline) => {
    expect(ids).toEqual(rows.map((row) => row.id));
    expect(deadline).toBe(context.deadline);
    stages.push('anchors');
    return anchors;
  };
  const run = () =>
    currentDiscoveryCandidates(
      registryWithTerms,
      candidates,
      { and: [{ kind: { in: ['schema:Book'] } }, { or: [{ type: { in: ['schema:Book'] } }] }] },
      bundledRelease,
      context,
    );
  expect([...(await run()).keys()]).toEqual(candidates);
  expect(stages).toEqual(['terms', 'anchors']);
  const partition = subjectPartition(rows[1]!.id);
  // Positions belong to their own home, including multiple nominations of the same Subject.
  candidates[1]!.sourcePosition = '4';
  terms.set(partition, { ...terms.get(partition)!, position: 4n });
  anchors.set(partition, { ...anchors.get(partition)!, position: 4n });
  expect([...(await run()).keys()]).toEqual(candidates);
  candidates.push({ ...candidates[1]!, sourcePosition: '5' });
  await expect(run()).rejects.toBeInstanceOf(SearchUnavailableError);
  candidates.pop();
  anchors.set(partition, { ...anchors.get(partition)!, subjects: [] });
  await expect(run()).rejects.toMatchObject({ code: 'search_restart_required' });
});

test.each(['schema:genre', 'schema:keywords'])(
  'a public Book shelf may skip a proved %s nonmatch but must withhold an uncertain page',
  async (property) => {
    const candidates = [hit(1), hit(2)];
    const mounted = registry([1, 2].map((n) => book(n, { statements: [], relationFacetOverflow: [property] })));
    const owner = mounted.entries.find((entry) => entry.owner === 'semantic')!;
    if (owner.owner !== 'semantic') throw new Error('Expected Subject owner');
    let absent = true;
    let current = true;
    owner.source.prepareRelationFacets = async (probes) => ({
      bounds: [],
      match: async () =>
        probes.map((probe) => {
          expect(probe.spoilerThreshold).toBe(0);
          if (probe.subject === id(2)) return true;
          return absent && probe.proveAbsence ? false : 'not_proven';
        }),
      revalidate: async () => current,
    });
    const selected = { statement: { property, in: [id(99)] } };
    const read = (filter: DiscoveryFilterDocument) =>
      currentDiscoveryCandidates(mounted, candidates, filter, bundledRelease, { ...context, spoilerThreshold: 0 });
    const shelf = { and: [{ type: { in: ['schema:Book'] } }, selected] };
    expect([...(await read(shelf)).keys()]).toEqual([candidates[1]]);
    await expect(read(selected)).rejects.toMatchObject({ code: 'index_not_ready' });
    absent = false;
    await expect(read(shelf)).rejects.toMatchObject({ code: 'index_not_ready' });
    absent = true;
    current = false;
    await expect(read(shelf)).rejects.toMatchObject({ code: 'index_not_ready' });
  },
);

test('Book keyword, positive tag and word count share a bounded Source page across homes', async () => {
  const tag = id(99);
  const rows = [book(1), book(2, { id: id(2).replace('00a0', '00b0') })].map((row) => ({
    ...row,
    labels: [{ language: 'zh', value: '海風航誌' }],
    statements: [
      { property: 'schema:keywords', value: tag, facet: { kind: 'item' as const } },
      {
        property: 'schema:wordCount',
        value: '100000',
        facet: { kind: 'quantity' as const, amount: '100000', indexedAmount: 100000, unit: '1' },
      },
    ],
  }));
  const candidates = rows.map((row) => ({ ...hit(1), key: { ...hit(1).key, route: routeOf(row.id)!, id: row.id } }));
  const mounted = registry(rows);
  const owner = mounted.entries.find((entry) => entry.owner === 'semantic')!;
  if (owner.owner !== 'semantic') throw new Error('Expected Subject owner');
  const source = owner.source;
  const fullRead = source.read.bind(source);
  let wide = 0;
  source.read = (home, ids) => {
    wide++;
    return fullRead(home, ids);
  };
  let nonmatch: string | undefined;
  let relationKnown = true;
  source.prepareRelationFacets = async (probes) => ({
    bounds: [],
    match: async () =>
      probes.map(({ subject, property, value, proveAbsence }) => {
        if (!relationKnown) return 'not_proven';
        if (subject === nonmatch) return proveAbsence ? false : 'not_proven';
        return property === 'schema:keywords' && value === tag;
      }),
    revalidate: async () => true,
  });
  const filter: DiscoveryFilterDocument = {
    and: [
      { type: { in: ['schema:Book'] } },
      { statement: { property: 'schema:keywords', in: [tag] } },
      { statement: { property: 'schema:wordCount', range: { gte: 100000, unit: '1' } } },
    ],
  };
  const { populationCoverage: _populationCoverage, ...parent } = bookFilterPopulationPlan(mounted, bundledRelease)!;
  const meaning = { digest: bundledDigest, release: bundledRelease };
  const child = compileDiscoveryCapture(
    { ...parent, filterDocument: filter, text: parseText('海風'), size: 21, pageSize: 10 },
    mounted,
    bundledRelease,
  );
  const dependencies = (plan: typeof parent) => compileDiscoveryConsumerCapture(plan, meaning, mounted).dependencyKeys;
  expect(dependencies(parent)).toEqual(dependencies(child));
  expect(dependencies(child)).toContainEqual({ kind: 'property', property: 'schema:keywords' });
  expect(dependencies(child)).toContainEqual({ kind: 'property', property: 'schema:wordCount' });
  expect(
    await prepareTerminalDiscoveryWindow(
      { request: unused, bulk: unused },
      {
        prefix: 'books',
        generation: 1,
        uuid: 'unneeded',
        incarnation: 'unneeded',
      },
      child,
      mounted,
      context.deadline,
    ),
  ).toBeUndefined();
  const read = (
    allowDefiniteRelationNonmatches?: true,
    initialBookTerms?: Parameters<typeof currentDiscoveryCandidates>[4]['initialBookTerms'],
    requestFilter = filter,
    currentBookTextBatch?: Parameters<typeof currentDiscoveryCandidates>[4]['currentBookTextBatch'],
  ) =>
    currentDiscoveryCandidates(mounted, candidates, requestFilter, bundledRelease, {
      ...context,
      ...(allowDefiniteRelationNonmatches && { allowDefiniteRelationNonmatches }),
      ...(initialBookTerms === undefined ? {} : { initialBookTerms }),
      ...(currentBookTextBatch === undefined ? {} : { currentBookTextBatch }),
      textQuery: parseText('海風'),
      currentTextProjection: 'terms',
      currentTextMatches: async (subject) => subject.labels.some(({ value }) => value.includes('海風')),
    });
  const reference = await read();
  expect([...reference.keys()]).toEqual(candidates);
  expect(wide).toBeGreaterThan(0);
  wide = 0;
  let pages = 0;
  let anchorPages = 0;
  const terms = new Map<number, SubjectSnapshot>(
    rows.map((row): [number, SubjectSnapshot] => {
      const partition = subjectPartition(row.id);
      return [
        partition,
        {
          partition,
          position: 3n,
          epoch: 1,
          subjects: [{ ...row, statements: row.statements.filter(({ property }) => property === 'schema:wordCount') }],
        },
      ];
    }),
  );
  source.readBookFilterCandidates = async (keys) => {
    expect(keys).toEqual(rows.map(({ id }) => id));
    pages++;
    return terms;
  };
  let advance: { epoch: number; unchangedSince?: bigint } | undefined;
  source.readAnchors = async (keys, _deadline, positions) => {
    const requested = rows.filter(({ id }) => keys.includes(id));
    expect(keys).toEqual(requested.map(({ id }) => id));
    anchorPages++;
    return new Map(
      requested.map((row) => {
        const partition = subjectPartition(row.id);
        return [
          partition,
          {
            partition,
            epoch: advance?.epoch ?? 1,
            position: advance ? 4n : 3n,
            ...(advance?.unchangedSince === 3n &&
              positions?.get(partition)?.position === 3n && {
                bookUnchangedSince: advance.unchangedSince,
              }),
            subjects: [row],
          },
        ];
      }),
    );
  };
  expect(await read()).toEqual(reference);
  expect({ pages, anchorPages, wide }).toEqual({ pages: 1, anchorPages: 2, wide: 0 });
  expect(await read(undefined, terms)).toEqual(reference);
  expect({ pages, anchorPages, wide }).toEqual({ pages: 1, anchorPages: 4, wide: 0 });
  advance = { epoch: 1, unchangedSince: 3n };
  expect(await read(true)).toEqual(reference);
  await expect(read()).rejects.toThrow();
  advance = { epoch: 2, unchangedSince: 3n };
  await expect(read(true)).rejects.toThrow();
  advance = { epoch: 1 };
  await expect(read(true)).rejects.toThrow();
  advance = undefined;
  const incomplete = new Map(terms);
  incomplete.delete(subjectPartition(rows[0]!.id));
  await expect(read(undefined, incomplete)).rejects.toThrow();
  nonmatch = rows[0]!.id;
  await expect(read()).rejects.toMatchObject({ code: 'index_not_ready' });
  const disclosed = await read(true, terms);
  expect([...disclosed.keys()]).toEqual(candidates.slice(1));
  const page = selectCurrentPredicatePage(candidates, disclosed, { limit: 1, exhausted: true });
  expect(page.hits.map(({ key }) => key.id)).toEqual([rows[1]!.id]);
  expect(page.consumed).toBe(2);
  relationKnown = false;
  await expect(read(true)).rejects.toMatchObject({ code: 'index_not_ready' });
  relationKnown = true;
  nonmatch = undefined;
  source.readBookFilterCandidates = unused;
  expect(await read(undefined, null)).toEqual(reference);
  expect(wide).toBeGreaterThan(0);

  const keywords = [tag, ...Array.from({ length: 63 }, (_, index) => id(index + 100))];
  const wideFilter: DiscoveryFilterDocument = {
    and: [filter.and[0]!, { statement: { property: 'schema:keywords', in: keywords } }, filter.and[2]!],
  };
  let grouped = 0;
  let currentRelation = true;
  const provisional: (true | undefined)[] = [];
  source.prepareRelationFacets = unused;
  source.prepareBookKeywords = async (ids, values, _deadline, options) => {
    grouped++;
    provisional.push(options?.provisional);
    expect(ids).toEqual(rows.map(({ id }) => id));
    expect(values).toEqual([...keywords].sort());
    return { matches: [false, true], revalidate: async () => currentRelation };
  };
  const wideResult = await read(true, terms, wideFilter);
  expect([...wideResult.keys()]).toEqual(candidates.slice(1));
  expect(selectCurrentPredicatePage(candidates, wideResult, { limit: 1, exhausted: true }).consumed).toBe(2);
  const checkedText: string[][] = [];
  const batch = async (subjects: readonly IndexedSubject[]) => {
    checkedText.push(subjects.map(({ id }) => id));
    return subjects.map(() => true);
  };
  expect(await read(true, terms, wideFilter, batch)).toEqual(wideResult);
  expect(checkedText).toEqual([[rows[1]!.id]]);
  await expect(read(true, terms, wideFilter, async () => ['not_proven'])).rejects.toMatchObject({
    code: 'index_not_ready',
  });
  await expect(
    read(true, terms, wideFilter, async (subjects) => {
      currentRelation = false;
      return batch(subjects);
    }),
  ).rejects.toMatchObject({ code: 'index_not_ready' });
  currentRelation = false;
  await expect(read(true, terms, wideFilter)).rejects.toMatchObject({ code: 'index_not_ready' });
  const belowRange = new Map(
    [...terms].map(([partition, value]) => [
      partition,
      { ...value, subjects: value.subjects.map((subject) => ({ ...subject, statements: [] })) },
    ]),
  );
  const anchorCount = anchorPages;
  expect((await read(true, belowRange, wideFilter)).size).toBe(0);
  expect(grouped).toBe(5);
  expect(provisional).toEqual([undefined, true, true, true, undefined]);
  expect(anchorPages).toBe(anchorCount + 1);

  // The same exact scalar rejection avoids even a one-tag read. It still
  // consumes the examined raw positions and verifies the full Source window.
  expect(
    selectCurrentPredicatePage(candidates, await read(true, belowRange), { limit: 1, exhausted: true }),
  ).toMatchObject({ hits: [], consumed: 2, exhausted: true });
  expect(anchorPages).toBe(anchorCount + 2);

  const mixedTerms = new Map(terms);
  const firstHome = subjectPartition(rows[0]!.id);
  mixedTerms.set(firstHome, belowRange.get(firstHome)!);
  let narrowBooks = 0;
  let currentKeyword = true;
  source.prepareBookKeywords = async (ids, values) => {
    expect(ids).toEqual([rows[1]!.id]);
    expect(values).toEqual([tag]);
    narrowBooks += ids.length;
    return { matches: [true], revalidate: async () => currentKeyword };
  };
  const narrowed = selectCurrentPredicatePage(candidates, await read(true, mixedTerms), { limit: 1, exhausted: true });
  expect(narrowed.hits.map(({ key }) => key.id)).toEqual([rows[1]!.id]);
  expect(narrowed.consumed).toBe(2);
  expect(narrowBooks).toBe(1);
  await expect(
    read(true, mixedTerms, filter, async (subjects) => {
      currentKeyword = false;
      return batch(subjects);
    }),
  ).rejects.toMatchObject({ code: 'index_not_ready' });

  const reanchor = source.readAnchors;
  source.readAnchors = async (ids, deadline) => {
    const observed = new Map(await reanchor(ids, deadline));
    const home = observed.get(firstHome)!;
    observed.set(firstHome, { ...home, position: home.position + 1n });
    return observed;
  };
  await expect(read(true, belowRange)).rejects.toMatchObject({ code: 'index_not_ready' });
});

test('a ranked Book window hydrates through its first usable lookahead and rechecks the full matching window', async () => {
  const tag = id(99);
  const textQuery = parseText('Book');
  const matchEvidencePlan = compileMatchEvidence(compileText(textQuery, { field: 'search_text', prefix: 't' }));
  const rows = Array.from({ length: 101 }, (_, index) =>
    book(index + 1, {
      id: id(index + 1).replace('00a0', (index * 16).toString(16).padStart(4, '0')),
      statements: [
        { property: 'schema:keywords', value: tag, facet: { kind: 'item' } },
        {
          property: 'schema:wordCount',
          value: '100000',
          facet: { kind: 'quantity', amount: '100000', indexedAmount: 100000, unit: '1' },
        },
      ],
    }),
  );
  const ids = rows.map((row) => row.id);
  const candidates = rows.map((row, index) => ({
    ...hit(1),
    key: { ...hit(1).key, route: routeOf(row.id)!, id: row.id },
    engineEvidence: { matched: ['e_n_t0'], highlight: { names: [`<em>Book</em> ${index + 1}`] } },
  }));
  const original = registry(rows).get('schema:Book');
  if (original.owner !== 'semantic') throw new Error('Expected Subject owner');
  const { source } = original;
  const initialBookTerms = new Map<number, SubjectSnapshot>(
    rows.map((row): [number, SubjectSnapshot] => {
      const partition = subjectPartition(row.id);
      return [partition, { partition, position: 3n, epoch: 1, subjects: [row] }];
    }),
  );
  const batches: string[][] = [];
  const closingBatches: string[][] = [];
  let denied: string | undefined;
  let unprovenKeyword: string | undefined;
  let unprovenText: string | undefined;
  let relationsCurrent = true;
  let changed: string | undefined;
  let hydrated = false;
  let advancedAnchor: SubjectAnchorSnapshot | undefined;
  source.prepareRelationFacets = async (probes) => ({
    bounds: [],
    match: async () =>
      probes.map(({ subject, property, value }) =>
        subject === unprovenKeyword ? 'not_proven' : property === 'schema:keywords' && value === tag,
      ),
    revalidate: async () => relationsCurrent,
  });
  source.readAnchors = async (keys, _deadline, baseline) => {
    if (hydrated) closingBatches.push([...keys]);
    const entries = rows.filter((row) => keys.includes(row.id));
    return new Map<number, SubjectAnchorSnapshot>(
      entries.map((row) => {
        const partition = subjectPartition(row.id);
        if (baseline) expect(baseline.get(partition)).toEqual({ position: 3n, epoch: 1 });
        if (advancedAnchor?.partition === partition) {
          const { bookUnchangedSince, ...anchor } = advancedAnchor;
          return [partition, baseline && bookUnchangedSince !== undefined ? { ...anchor, bookUnchangedSince } : anchor];
        }
        const visible = hydrated && row.id === changed ? { ...row, visibility: 'hidden' as const } : row;
        return [partition, { partition, position: 3n, epoch: 1, subjects: [visible] }];
      }),
    );
  };
  source.read = unused;
  const mounted = registry(rows, {
    semantic: {
      source,
      hydrate: unused,
      async hydrateCurrent(keys, context) {
        hydrated = true;
        batches.push([...keys]);
        const summaries = await original.hydrate(keys, context);
        return new Map(keys.map((id) => [id, id === denied ? null : summaries.get(id)!]));
      },
      icons: Object.fromEntries(Object.keys(bundledRelease.types).map((kind) => [kind, 'catalogue'])),
    },
  });
  const filter: DiscoveryFilterDocument = {
    and: [
      { type: { in: ['schema:Book'] } },
      { statement: { property: 'schema:keywords', in: [tag] } },
      { statement: { property: 'schema:wordCount', range: { gte: 100000, unit: '1' } } },
    ],
  };
  const termsFor = (window: readonly DiscoveryEngineHit[]) =>
    new Map(
      window.map(({ key }) => {
        const home = subjectPartition(key.id);
        return [home, initialBookTerms.get(home)!];
      }),
    );
  const read = async (
    limit: number,
    scoped: boolean,
    seen = new Set<string>(),
    window = candidates.slice(0, 2 * limit + 1),
  ) => {
    hydrated = false;
    const current = await currentDiscoveryCandidates(mounted, window, filter, bundledRelease, {
      ...context,
      initialBookTerms: termsFor(window),
      allowDefiniteRelationNonmatches: true,
      ...(scoped && { bookPage: { remaining: limit, seen } }),
      textQuery,
      matchEvidencePlan,
      currentTextProjection: 'terms',
      currentTextMatches: async (subject) => (subject.id === unprovenText ? 'not_proven' : true),
    });
    return selectCurrentPredicatePage(window, current, { limit, exhausted: true, seen: new Set(seen) });
  };

  const full = await read(20, false);
  const limited = await read(20, true);
  expect(limited).toEqual(full);
  expect(limited.hits[0]?.matchEvidence).toMatchObject({ state: 'current', reasons: [{ text: 'Book 1' }] });
  expect(limited.consumed).toBe(20);
  expect(batches.splice(0)).toEqual([ids.slice(0, 41), ids.slice(0, 21)]);
  expect(closingBatches.splice(0)).toEqual([ids.slice(0, 41), ids.slice(0, 41)]);
  const continuation = candidates.slice(limited.consumed, 41);
  const next = await read(20, true, new Set(), continuation);
  expect(next).toEqual(await read(20, false, new Set(), continuation));
  expect(next.hits.map(({ key }) => key.id)).toEqual(ids.slice(20, 40));
  expect(batches.splice(0)).toEqual([ids.slice(20, 41), ids.slice(20, 41)]);

  unprovenKeyword = ids[40];
  expect(await read(20, true)).toEqual(limited);
  await expect(read(20, false)).rejects.toMatchObject({ code: 'index_not_ready' });
  await expect(read(20, true, new Set(), continuation)).rejects.toMatchObject({ code: 'index_not_ready' });
  unprovenKeyword = undefined;
  expect(await read(20, true, new Set(), continuation)).toEqual(next);

  unprovenText = ids[40];
  expect(await read(20, true)).toEqual(limited);
  unprovenText = ids[20];
  await expect(read(20, true)).rejects.toMatchObject({ code: 'index_not_ready' });
  unprovenText = undefined;
  unprovenKeyword = ids[21];
  denied = ids[3];
  await expect(read(20, true)).rejects.toMatchObject({ code: 'index_not_ready' });
  denied = undefined;
  relationsCurrent = false;
  await expect(read(20, true)).rejects.toMatchObject({ code: 'index_not_ready' });
  relationsCurrent = true;
  unprovenKeyword = undefined;
  batches.splice(0);

  expect(await read(50, true)).toEqual(await read(50, false));
  expect(batches.splice(0)).toEqual([ids.slice(0, 51), ids.slice(0, 100), ids.slice(100)]);

  // Earlier windows already consumed this identity. A denial in the remaining
  // prefix can move the usable lookahead, so rerun with the full unseen set.
  const seen = new Set([predicateIdentity(candidates[0]!.key)]);
  denied = ids[3];
  const repeated = [candidates[0]!, { ...candidates[0]! }, ...candidates.slice(1, 40)];
  const expected = await read(20, false, seen, repeated);
  expect(await read(20, true, seen, repeated)).toEqual(expected);
  expect(expected.consumed).toBe(23);
  expect(batches.splice(0)).toEqual([ids.slice(0, 40), ids.slice(1, 22), ids.slice(1, 40)]);

  denied = undefined;
  changed = ids[40];
  await expect(read(20, true)).rejects.toMatchObject({ code: 'search_restart_required' });
  expect(batches.splice(0)).toEqual([ids.slice(0, 21)]);
  changed = undefined;

  const tail = rows[40]!;
  const continued: SubjectAnchorSnapshot = {
    partition: subjectPartition(tail.id),
    position: 4n,
    epoch: 1,
    bookUnchangedSince: 3n,
    subjects: [tail],
  };
  advancedAnchor = continued;
  expect(await read(20, true)).toEqual(limited);
  expect(batches.splice(0)).toEqual([ids.slice(0, 21)]);
  const { bookUnchangedSince: _proof, ...unproved } = continued;
  for (const invalid of [
    unproved,
    { ...continued, bookUnchangedSince: 2n },
    { ...continued, epoch: 2 },
    { ...continued, subjects: [{ ...tail, visibility: 'hidden' as const }] },
  ]) {
    advancedAnchor = invalid;
    await expect(read(20, true)).rejects.toMatchObject({ code: 'index_not_ready' });
  }
  expect(batches).toEqual([]);

  advancedAnchor = undefined;
  hydrated = false;
  const finalClient = { query: unused };
  let closeCandidates: BookPageDisclosureCheck | undefined;
  const closingCount = closingBatches.length;
  const window = candidates.slice(0, 41);
  source.readBookAnchorsOnSnapshot = (client, keys, deadline, positions) => {
    expect(client).toBe(finalClient);
    expect(keys).toEqual(ids.slice(0, 41));
    return source.readAnchors!(keys, deadline, positions);
  };
  await currentDiscoveryCandidates(mounted, window, filter, bundledRelease, {
    ...context,
    initialBookTerms: termsFor(window),
    allowDefiniteRelationNonmatches: true,
    bookPage: {
      remaining: 20,
      seen: new Set(),
      retainLookahead: (key) => expect(key.id).toBe(ids[20]!),
      async readSummaries(keys, { limit }) {
        hydrated = true;
        const lookahead = keys[limit]!;
        const summaries = new Map<string, SubjectSummary | null>(await original.hydrate(keys.slice(0, limit), context));
        summaries.set(lookahead, null);
        return {
          summaries,
          lookahead,
          retainCandidateClose(check) {
            closeCandidates = check;
          },
        };
      },
    },
  });
  expect(closingBatches).toHaveLength(closingCount);
  expect(closeCandidates).toEqual(expect.any(Function));
  await closeCandidates!(finalClient);
  changed = ids[40];
  await expect(closeCandidates!(finalClient)).rejects.toMatchObject({ code: 'search_restart_required' });
  changed = undefined;
  hydrated = false;

  // Exercise the ordinary service's token and FINAL boundaries with the same ranked proofs.
  const queried = {
    consumer: {
      catalogue: null,
      physicalTarget: candidates[0]!.index,
      incarnation: 'index',
      consumerGeneration: '1',
      projectionGeneration: '1',
      meaningDigest: bundledDigest,
      readDefinition: 'definition',
    },
    snapshot: { kind: 'pit' as const, observation: 'book-observation', pit: 'book-pit' },
  };
  const cost = emptyScopePublicCost();
  const operations: PublicDiscoveryConsumerOperations = {
    capture: unused,
    captureDiscovery: unused,
    query: unused,
    queryDiscovery: unused,
    repairStep: unused,
    readStatus: unused,
    close: unused,
    async closeObservation() {},
  };
  let revokeAtFinal = true;
  const consumed: number[] = [];
  const reopened: number[] = [];
  const boundaryBooks: string[] = [];
  installPublicFilterCoveragePage(operations, () => ({
    async capture() {
      return { status: 'captured', queried, repair: { consumer: queried.consumer, job: 'job' }, cost };
    },
    query: unused,
    async queryDiscovery(_queried, refill) {
      const after = refill ? Number(refill.execution) + refill.consumed : 0;
      reopened.push(after);
      const hits = candidates.slice(after, 3);
      return {
        status: 'queried',
        queried,
        execution: String(after),
        start: { observation: 'start' },
        result: { hits, bookTerms: termsFor(hits) },
        window: { positions: hits.map((_, index) => index), examined: hits.length, exhausted: true },
        cost,
      };
    },
    async consume(_execution, count) {
      consumed.push(count);
    },
    async finish() {
      if (revokeAtFinal) throw new Error('Current publication authority refused the ranked page');
    },
    async dispose() {},
    failure: () => ({ status: 'unavailable', reason: 'observation_lost', cost }),
  }));
  const search = createDiscoverySearch({
    consumer: operations,
    source: {} as PublicFilterSource,
    keys: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(7)]]) },
    resolve: async () => ({ registry: mounted, release: bundledRelease, digest: bundledDigest }),
    now: Date.now,
    currentTextProjection: 'terms',
    currentTextMatches: async () => true,
    async readBookPageSummaries(keys, { limit }, context) {
      hydrated = true;
      const summaries = await original.hydrate(keys, context);
      const lookahead = keys[limit];
      if (lookahead === undefined) return { summaries };
      boundaryBooks.push(lookahead);
      return {
        summaries: new Map(keys.map((key) => [key, key === lookahead ? null : summaries.get(key)!])),
        lookahead,
      };
    },
    asOf: async () => '2026-11-02T00:00:00.000Z',
  });
  const serve = (cursor?: string) =>
    search(
      'anonymous',
      { representation: 'discovery-v1', text: 'Book', filter, limit: 1, ...(cursor === undefined ? {} : { cursor }) },
      {
        ...context,
        deadline: Date.now() + 30_000,
      },
    );
  unprovenKeyword = ids[2];
  await expect(serve()).rejects.toMatchObject({ code: 'index_not_ready' });
  revokeAtFinal = false;
  unprovenKeyword = undefined;
  const firstPage = await serve();
  expect(firstPage.hits.map(({ key }) => key.id)).toEqual(ids.slice(0, 1));
  expect(firstPage.next).toEqual(expect.any(String));
  const secondPage = await serve(firstPage.next!);
  expect(secondPage.hits.map(({ key }) => key.id)).toEqual(ids.slice(1, 2));
  expect(secondPage.next).toEqual(expect.any(String));
  const thirdPage = await serve(secondPage.next!);
  expect(thirdPage.hits.map(({ key }) => key.id)).toEqual(ids.slice(2, 3));
  expect(thirdPage.next).toBeNull();
  expect(reopened).toEqual([0, 0, 1, 2]);
  expect(consumed).toEqual([1, 1, 1, 1]);
  expect(boundaryBooks).toEqual(ids.slice(1, 3));
});

test('ordinary Discovery text rechecks current values and the accepted Subject after hydration', async () => {
  const live = book(1, { labels: [{ language: 'en', value: 'Public title' }] });
  const renamed = book(2, { labels: [{ language: 'en', value: 'Replacement' }] });
  const admitted = registry([live, renamed]);
  const owner = admitted.entries.find((entry) => entry.owner === 'semantic')!;
  if (owner.owner !== 'semantic') throw new Error('Expected Subject owner');
  const candidates = [hit(1), hit(2)];
  const partition = subjectPartition(live.id);
  owner.source.read = unused;
  owner.source.readCandidateTerms = async () =>
    new Map([[partition, { partition, position: 3n, subjects: [live, renamed] }]]);
  let finalPosition = 3n;
  owner.source.readAnchors = async (ids) => {
    expect(ids).toEqual([live.id]);
    return new Map([[partition, { partition, position: finalPosition, subjects: [live] }]]);
  };
  const text = parseText('Public');
  const current: DiscoveryReadContext = {
    ...context,
    textQuery: text,
    currentTextProjection: 'terms',
    async currentTextMatches(row, query) {
      expect(query).toBe(text);
      return row.labels.some((label) => label.value.includes('Public'));
    },
  };
  const read = (access: DiscoveryReadContext) =>
    currentDiscoveryCandidates(admitted, candidates, undefined, bundledRelease, access);
  expect([...(await read(current)).keys()]).toEqual([candidates[0]!]);
  expect((await read({ ...context, textQuery: text })).size).toBe(0);
  finalPosition++;
  await expect(read(current)).rejects.toMatchObject({ code: 'search_restart_required' });
});

test('published Book cards retain only an epoch-bound proof of an unrelated home advance', async () => {
  const live = book(1, { labels: [{ language: 'en', value: 'Public book' }] });
  const negative = book(2);
  const mounted = registry([live, negative]);
  const owner = mounted.entries.find((entry) => entry.owner === 'semantic')!;
  if (owner.owner !== 'semantic') throw new Error('Expected Subject owner');
  const partition = subjectPartition(live.id);
  expect(subjectPartition(negative.id)).toBe(partition);
  const initialBookTerms = new Map([[partition, { partition, position: 3n, epoch: 1, subjects: [live, negative] }]]);
  const candidate = hit(1);
  const candidates = [candidate, hit(2)];
  let final: SubjectAnchorSnapshot = { partition, position: 3n, epoch: 1, subjects: [live] };
  const refusedHomes: SubjectHomePositionObservation[] = [];
  owner.source.read = unused;
  owner.source.readAnchors = async (ids, _deadline, original) => {
    expect(ids).toEqual([live.id]);
    expect(original?.get(partition)).toEqual({ epoch: 1, position: 3n });
    return new Map([[partition, final]]);
  };
  const read = () =>
    currentDiscoveryCandidates(mounted, candidates, undefined, bundledRelease, {
      ...context,
      initialBookTerms,
      allowDefiniteRelationNonmatches: true,
      textQuery: parseText('Public'),
      currentTextProjection: 'terms',
      currentTextMatches: async (subject) => subject.labels.some(({ value }) => value.includes('Public')),
      observeSubjectRefusal(reason, home) {
        if (reason === 'subject_home_position_changed' && home) refusedHomes.push(home);
      },
    });
  const stable = await read();
  expect([...stable.keys()]).toEqual([candidate]);
  final = { ...final, position: 4n, bookUnchangedSince: 3n };
  expect(await read()).toEqual(stable);
  final = { ...final, bookUnchangedSince: 2n };
  await expect(read()).rejects.toMatchObject({ code: 'search_restart_required' });
  final = { ...final, bookUnchangedSince: 3n, epoch: 2 };
  await expect(read()).rejects.toMatchObject({ code: 'search_restart_required' });
  final = { ...final, epoch: 1, subjects: [{ ...live, visibility: 'hidden', securityRevision: 2 }] };
  await expect(read()).rejects.toMatchObject({ code: 'search_restart_required' });
  expect(refusedHomes).toEqual(
    [
      { epoch: 1, position: '4', bookUnchangedSince: '2' },
      { epoch: 2, position: '4', bookUnchangedSince: '3' },
    ].map((closing) => ({ partition, openingPosition: '3', original: { epoch: 1, position: '3' }, closing })),
  );

  // Presentation only needed the matching Book. A fresh predicate observation
  // must include its rejected neighbour at exactly the same closing cut.
  final = { partition, position: 4n, epoch: 1, bookLocatorScheduledSince: 3n, subjects: [live] };
  const current = { partition, position: 4n, epoch: 1, subjects: [live, negative] };
  let fresh: SubjectSnapshot = current;
  let observations = 0;
  owner.source.readBookFilterCandidates = async (ids, deadline) => {
    expect(ids).toEqual([live.id, negative.id]);
    expect(deadline).toBe(context.deadline);
    observations++;
    return new Map([[partition, fresh]]);
  };
  expect(await read()).toEqual(stable);
  expect(observations).toBe(1);
  for (const changed of [
    { ...current, subjects: [live, { ...negative, labels: live.labels }] },
    { ...current, position: 5n },
    { ...current, epoch: 2 },
  ]) {
    fresh = changed;
    await expect(read()).rejects.toMatchObject({ code: 'search_restart_required' });
  }
  fresh = current;
  final = { ...final, bookLocatorScheduledSince: 2n };
  await expect(read()).rejects.toMatchObject({ code: 'search_restart_required' });
  fresh = { ...current, epoch: 2 };
  final = { ...final, epoch: 2, bookLocatorScheduledSince: 3n };
  await expect(read()).rejects.toMatchObject({ code: 'search_restart_required' });
});

test.each(['full snapshot', 'candidate terms'] as const)(
  'primary membership reobserves the live Subject owner after hydration (%s)',
  async (opening) => {
    const row = book(1);
    let reads = 0;
    const owner = registry([row]);
    const semantic = owner.entries.find((entry) => entry.owner === 'semantic')!;
    if (semantic.owner !== 'semantic') throw new Error('Expected Subject owner');
    const initial = semantic.source.read.bind(semantic.source);
    const usesTerms = opening === 'candidate terms';
    let termReads = 0;
    if (usesTerms)
      semantic.source.readCandidateTerms = async (ids) => {
        termReads++;
        expect(ids).toEqual([row.id]);
        const partition = subjectPartition(row.id);
        return new Map([[partition, await initial(partition, ids)]]);
      };
    semantic.source.read = async (partition, ids) => {
      reads++;
      const snapshot = await initial(partition, ids);
      return !usesTerms && reads === 1 ? snapshot : { ...snapshot, position: snapshot.position + 1n, subjects: [] };
    };
    await expect(
      currentDiscoveryPrimaryCandidates(
        owner,
        [{ owner: 'semantic', kind: row.type, route: routeOf(row.id)!, id: row.id }],
        undefined,
        bundledRelease,
        context,
      ),
    ).rejects.toMatchObject({ code: 'search_restart_required' });
    expect(reads).toBe(usesTerms ? 1 : 2);
    expect(termReads).toBe(usesTerms ? 1 : 0);
  },
);

test('each catalogue nomination retains its own kind and revision in one current Subject check', async () => {
  const bookHit = hit(1);
  const filmHit: DiscoveryEngineHit = {
    ...hit(2),
    key: { ...hit(2).key, owner: 'semantic', kind: 'schema:Movie' },
  };
  const film = book(2, { type: filmHit.key.kind });
  const previous = hit(1, '0');
  const otherKind: DiscoveryEngineHit = { ...filmHit, key: { ...filmHit.key, id: bookHit.key.id } };
  const candidates = [filmHit, previous, otherKind, bookHit];
  let releaseReads = 0;
  const passed = await disclose([book(1), film], candidates, {
    ...context,
    async observeRelationRelease() {
      releaseReads++;
      return { digest: 'a'.repeat(64), head: 1, release: bundledRelease };
    },
  });
  expect([...passed.keys()]).toEqual([filmHit, bookHit]);
  expect(releaseReads).toBe(2);
});

function mixedWindows(
  candidates: readonly DiscoveryEngineHit[],
  seek: (after?: readonly SearchSortValue[]) => number = () => 0,
) {
  const queried = {
    consumer: {
      catalogue: null,
      physicalTarget: candidates[0]!.index,
      incarnation: 'mixed',
      consumerGeneration: '1',
      projectionGeneration: '1',
      meaningDigest: bundledDigest,
      readDefinition: 'mixed',
    },
    snapshot: { kind: 'pit' as const, observation: 'mixed-observation', pit: 'mixed-pit' },
  };
  const cost = emptyScopePublicCost();
  const operations: PublicDiscoveryConsumerOperations = {
    capture: unused,
    captureDiscovery: unused,
    query: unused,
    queryDiscovery: unused,
    repairStep: unused,
    readStatus: unused,
    close: unused,
    async closeObservation() {},
  };
  const consumed: number[] = [];
  let offset = 0;
  const probes: string[][] = [];
  installPublicFilterCoveragePage(operations, () => ({
    async capture(plan) {
      offset = seek(plan.after);
      return { status: 'captured', queried, repair: { consumer: queried.consumer, job: 'job' }, cost };
    },
    query: unused,
    async queryDiscovery(observation, refill) {
      expect(observation).toEqual(queried);
      const start = refill ? Number(refill.execution) + refill.consumed : offset;
      const hits = candidates.slice(start, start + (refill?.size ?? 5));
      return {
        status: 'queried',
        queried,
        execution: String(start),
        start: { observation: 'start' },
        result: { hits },
        window: {
          positions: hits.map((_, index) => index),
          examined: hits.length,
          exhausted: start + hits.length === candidates.length,
        },
        cost,
      };
    },
    async titleWorkCandidates(ids) {
      probes.push([...ids]);
      return candidates.filter(({ key }) => ids.includes(key.id));
    },
    async consume(_execution, count) {
      consumed.push(count);
    },
    async finish() {},
    async dispose() {},
    failure: () => ({ status: 'unavailable', reason: 'observation_lost', cost }),
  }));
  const config = {
    consumer: operations,
    source: {} as PublicFilterSource,
    keys: { current: 1, keys: new Map([[1, new Uint8Array(32).fill(7)]]) },
    now: Date.now,
    asOf: async () => '2026-11-02T00:00:00.000Z',
  };
  return { config, consumed, probes };
}

test.each([false, true])(
  'guest Home returns past four pages of arrivals and rechecks the selected Post (published %s)',
  async (published) => {
    const entries = Array.from({ length: 13 }, (_, index) => 13 - index);
    const mounted = registry(entries.map((n) => book(n)));
    const ordered = entries.map((n): DiscoveryEngineHit => ({
      ...hit(n),
      sort: [id(n), 'schema:Book', 'semantic:' + id(n)],
    }));
    const candidates = ordered.slice(8);
    const reads: number[] = [];
    const seek = (after?: readonly SearchSortValue[]) => {
      const offset = after ? candidates.findIndex((row) => compareDiscoveryTuple(row.sort, after, 'id', true) > 0) : 0;
      reads.push(offset);
      return offset;
    };
    const { config } = mixedWindows(candidates, seek);
    let digest = bundledDigest;
    const search = createDiscoverySearch({
      ...config,
      resolve: async () => ({ registry: mounted, release: bundledRelease, digest }),
      async openHomeOrder() {
        if (!published) return;
        return {
          cutAt: Date.now(),
          async read(after, size) {
            const offset = seek(after);
            return candidates.slice(offset, offset + size);
          },
          owner: (_, read) => read(),
          cursor: async () => 'published-next',
          async finish() {},
        };
      },
    });
    let withheld: string | undefined;
    let first: string | undefined;
    const serve = async (after?: string) => {
      const page = await search(
        'anonymous',
        { representation: 'discovery-v1', sort: 'id', limit: 2 },
        {
          ...context,
          deadline: Date.now() + 30_000,
          publishedHomeOrder: true,
          feedIntroductions: {
            scope: 'subjects',
            opening: after
              ? { after }
              : {
                  onFirst(address) {
                    first ??= address;
                  },
                },
            select: async (ids) => new Set(ids.filter((value) => value !== withheld)),
          },
        },
      );
      expect(page.next).toBeTruthy();
      return page.hits.map(({ key }) => key.id);
    };
    expect(await serve()).toEqual([id(5), id(4)]);
    expect(first).toBeTruthy();
    candidates.unshift(...ordered.slice(0, 8));
    expect(await serve()).toEqual([id(13), id(12)]);
    expect(await serve(first)).toEqual([id(5), id(4)]);
    withheld = id(5);
    expect(await serve(first)).toEqual([id(4), id(3)]);
    digest = '0'.repeat(64);
    await expect(serve(first)).rejects.toMatchObject({ code: 'search_restart_required' });
    expect(reads).toEqual([0, 0, 8, 8]);
  },
);

test('mixed title results refill past earlier Editions and retain unrelated namesakes in native order', async () => {
  const title = 'The Lantern Ferry';
  const labels = [{ language: 'en', value: title }];
  const edition = (n: number) => book(n, { type: 'bf:Instance', labels });
  const rows = [
    ...[1, 2, 3, 4, 5].map(edition),
    book(6, { labels }),
    book(7, { type: 'schema:Movie', labels }),
    book(8, { aliases: labels }),
    edition(9),
    edition(10),
  ];
  const candidates = rows.map((row, index): DiscoveryEngineHit => ({
    ...hit(index + 1),
    key: { owner: 'semantic', kind: row.type, route: routeOf(row.id)!, id: row.id },
    sort: [100 - index, row.id, row.type, row.id],
  }));
  const mounted = registry(rows);
  const semantic = mounted.get('bf:Instance');
  if (semantic.owner !== 'semantic') throw new Error('Missing Edition owner');
  semantic.source.readCompleteWorkLinks = async (_, ids) =>
    new Map(ids.map((key) => [key, { complete: true, values: [{ kind: 'work', id: id(8) }] }] as const));
  const { config, probes, consumed } = mixedWindows(candidates);
  const search = createDiscoverySearch({
    ...config,
    resolve: async () => ({ registry: mounted, release: bundledRelease, digest: bundledDigest }),
    currentTextMatches: async (_, subject) =>
      [...subject.labels, ...subject.aliases].some(({ value }) => value === title),
  });
  const serve = (cursor?: string) =>
    search(
      'anonymous',
      { representation: 'discovery-v1', text: title, limit: 2, ...(cursor && { cursor }) },
      { ...context, deadline: Date.now() + 30_000 },
    );
  const first = await serve();
  expect(first.hits.map(({ key }) => key.id)).toEqual([id(6), id(7)]);
  expect(first.next).toEqual(expect.any(String));
  const second = await serve(first.next!);
  expect(second.hits.map(({ key }) => key.id)).toEqual([id(8)]);
  expect(second.next).toBeNull();
  expect(probes).toEqual([[id(8)]]);
  expect(consumed).toEqual([5, 2, 3]);
});

test('About binds sparse raw progress to the request and drops a withdrawn pin before serving the selected page', async () => {
  const numbers = Array.from({ length: 18 }, (_, i) => 18 - i);
  const mounted = registry(numbers.map((n) => book(n)));
  const { config, consumed } = mixedWindows(
    numbers.map((n) => ({ ...hit(n), sort: [id(n), 'schema:Book', 'semantic:' + id(n)] })),
  );
  const discovery = createDiscoverySearch({
    ...config,
    resolve: async () => ({ registry: mounted, release: bundledRelease, digest: bundledDigest }),
  });
  const prepare: Parameters<typeof searchSubjectAbout>[1] = async ({ ids, match, languages }) => {
    expect(languages).toEqual(['zh-Hans']);
    const matches = new Map<string, { postId: string; revisionId: string; language: string; excerpt: string }>();
    for (const key of ids) {
      const excerpt = match(key === id(1) ? 'Ｍｉｓｔ' : key <= id(3) ? '海边晚霞' : '港口');
      if (excerpt) matches.set(key, { postId: id(50), revisionId: id(51), language: 'zh', excerpt });
    }
    if (!matches.size) return;
    return {
      ids: new Set(matches.keys()),
      async finish() {
        matches.delete(id(2));
        return matches;
      },
    };
  };
  const run = (cursor?: string, text = '晚霞 mist') =>
    searchSubjectAbout(discovery, prepare, { ...context, deadline: Date.now() + 30_000 }, 'anonymous', {
      language: 'zh-Hans',
      limit: 2,
      text,
      ...(cursor && { cursor }),
    });
  const opening = await run();
  expect(opening).toEqual({ hits: [], nextCursor: expect.any(String) });
  expect(consumed).toEqual([5, 5, 5]);
  await expect(run(opening.nextCursor!, '港口')).rejects.toMatchObject({ code: 'invalid_request' });
  const second = await run(opening.nextCursor!);
  expect(second.hits).toEqual([
    {
      subjectId: id(3),
      title: 'Book 3',
      type: 'schema:Book',
      language: 'zh',
      excerpt: '海边晚霞',
      postId: id(50),
      revisionId: id(51),
      matchedBy: 'about',
    },
  ]);
  expect(second.nextCursor).toBeTruthy();
  const last = await run(second.nextCursor!);
  expect(last.hits).toMatchObject([{ subjectId: id(1), excerpt: 'Mist' }]);
  expect(last.nextCursor).toBeNull();
  expect(consumed).toEqual([5, 5, 5, 2, 1]);
});

test('About catalogue and soft matches preserve hard eligibility, do not require a placement and carry no pin', async () => {
  const aliases = [{ language: 'fr', value: 'Brume' }];
  const rows = [
    book(1, { aliases }),
    book(2, { type: 'schema:Movie' }),
    book(3, { type: 'schema:Movie', visibility: 'hidden' }),
    book(4, { type: 'schema:Person', aliases }),
    book(5),
  ];
  const mounted = registry(rows);
  const { config } = mixedWindows(
    rows.map((row, index) => ({
      ...hit(index + 1),
      key: { owner: 'semantic', kind: row.type, route: routeOf(row.id)!, id: row.id },
      sort: [row.id, row.type, 'semantic:' + row.id],
    })),
  );
  const discovery = createDiscoverySearch({
    ...config,
    resolve: async () => ({ registry: mounted, release: bundledRelease, digest: bundledDigest }),
  });
  const filter = { type: { in: ['schema:Movie', 'schema:Book'] } };
  const run = (text?: string) =>
    searchSubjectAbout(discovery, async () => undefined, { ...context, deadline: Date.now() + 30_000 }, 'anonymous', {
      filter,
      ...(text && { text, includeNames: true, alternativeFilter: { type: { in: ['schema:Movie'] } } }),
    });
  const result = await run('brume');
  expect(result.hits.map(({ subjectId, matchedBy }) => [subjectId, matchedBy])).toEqual([
    [id(1), 'name'],
    [id(2), 'alternativeFilter'],
  ]);
  expect(result.hits[0]).toMatchObject({ excerpt: 'Brume', language: 'fr' });
  for (const row of result.hits) {
    expect(row).not.toHaveProperty('revisionId');
    expect(row).not.toHaveProperty('postId');
  }
  expect((await run()).hits.map(({ subjectId }) => subjectId)).toEqual([id(1), id(2), id(5)]);
});
