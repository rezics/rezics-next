import { expect, test } from 'bun:test';
import type { FilterDocument } from '@rezics/filter';
import { STANDARD_QUESTION_ID } from '../../src/rating/standard-question.ts';
import {
  collectionPredicate,
  openCollectionPage,
  orderedSelectionInputs,
  type CollectionOrderInput,
} from '../../src/search/collection-order.ts';
import { openTitleCards } from '../../src/search/collection-title-cards.ts';
import { projectFacts } from '../../src/search/hits.ts';
import { SEARCH_GLOBAL_CONTEXT } from '../../src/search/global-context.ts';
import {
  subjectPartition,
  type IndexedSubject,
  type SubjectSnapshot,
  type SubjectSource,
} from '../../src/search/source.ts';

const key = (home: number) => '018f0000-0000-7000-8000-' + (16 * home).toString(16).padStart(4, '0') + '00000001';
const tag = key(200);
const property = 'schema:wordCount';
const release = {
  digest: 'active',
  head: 8,
  release: {
    types: { 'schema:Book': { facets: ['schema:keywords', property] } },
    properties: {
      'schema:keywords': { datatype: 'wikibase-item', relation: { group: 'classification' } },
      [property]: { datatype: 'quantity', units: ['1'] },
    },
  },
};
const epoch = { questionId: STANDARD_QUESTION_ID, populationId: SEARCH_GLOBAL_CONTEXT.id, priorEpoch: 7 };
const filter: FilterDocument = {
  and: [
    { type: { in: ['schema:Book'] } },
    { not: { statement: { property: 'schema:keywords', in: [tag] } } },
    { statement: { property, range: { type: 'quantity', unit: '1', gte: '9007199254740993' } } },
  ],
};

function fixture(size = 100) {
  const ids = Array.from({ length: size }, (_, i) => key(i));
  const cost = { home: 0, packet: 0, anchors: 0, close: 0 };
  const evidence = { current: true, head: release.head, revision: 10, unknown: false };
  const snapshots = new Map<number, SubjectSnapshot>();
  for (const [home, id] of ids.entries()) {
    const amount = home === 2 ? '9007199254740992' : home === 3 ? '0' : '9007199254740993';
    const subject: IndexedSubject = {
      id,
      type: 'schema:Book',
      visibility: 'visible',
      redirect: null,
      securityRevision: 2,
      labels: [{ language: 'en', value: id }],
      aliases: [],
      descriptions: [],
      statements: home === 4 ? [] : [{ property, value: amount, facet: { kind: 'quantity', unit: '1', amount } }],
      ...(home === size - 1 && {
        publicRating: {
          ...epoch,
          subjectId: id,
          score: 0,
          mean: 0,
          count: 5,
          revision: '3',
          asOf: '2026-12-27T00:00:00Z',
        },
      }),
    };
    snapshots.set(home, { partition: home, epoch: 1, position: 5n, subjects: [subject] });
  }
  const source: SubjectSource = {
    async count() {
      throw new Error('Unexpected inventory read');
    },
    async read(home) {
      cost.home++;
      return snapshots.get(home)!;
    },
    async prepareRelationFacets(probes) {
      return {
        bounds: [],
        match: async () => probes.map(({ subject }) => subject === key(1)),
        revalidate: async () => true,
      };
    },
    async readAnchors() {
      cost.anchors++;
      return snapshots;
    },
    async readCollectionCandidates(keys, projection) {
      cost.packet++;
      expect(keys).toEqual(ids);
      expect(projection.properties).toEqual(['schema:name', 'schema:alternateName', 'schema:inLanguage', property]);
      expect(projection.global).toBe(true);
      expect(projection.keyword).toBe(tag);
      return {
        snapshots,
        revisions: new Map(ids.map((id) => [id, evidence.revision])),
        coverage: { ...projection, activation: { ...projection.activation, head: evidence.head } },
        keyword: {
          matches: keys.map((id) => (evidence.unknown && id === key(0) ? 'not_proven' : id === key(1))),
          async revalidate() {
            cost.close++;
            return evidence.current;
          },
        },
      };
    },
  };
  const input: CollectionOrderInput = {
    source,
    termsDeadline: Date.now() + 1000,
    filter,
    release,
    observeRelease: async () => release,
    order: { kind: 'global', read: async () => epoch },
    normalizeNames: async (values) => values,
    views: async (keys) =>
      new Map(
        keys.map((id) => {
          const figure = snapshots.get(subjectPartition(id))!.subjects[0]!.publicRating;
          return [
            id,
            {
              revision: figure?.revision ?? '0',
              figure: {
                questionId: epoch.questionId,
                populationId: epoch.populationId,
                scale: { min: 0, max: 10, displayStep: 1 },
                count: figure?.count ?? 0,
                state: figure ? 'ready' : 'insufficient_data',
                mean: figure?.mean ?? null,
                score: figure?.score ?? null,
              },
            },
          ];
        }),
      ),
  };
  async function read(cursor?: string) {
    const visit = await openCollectionPage({
      now: Date.now(),
      cursors: { current: 1, keys: new Map([[1, new Uint8Array(32)]]) },
      limit: 100,
      ...(cursor && { cursor }),
      binding: { operation: 'subjects.search.collection', principal: 'account:' + key(201), request: { filter } },
    });
    return visit(input, collectionPredicate(input.filter, release), {
      digest: 'members',
      subjectIds: ids,
      generation: 1,
      indexUuid: null,
    });
  }
  return { input, cost, evidence, read };
}

test('100 separate homes share a rated opening and retained negative tag without rounding an integer', async () => {
  const { read, cost, input } = fixture();
  const current = await read();
  const results = current.page.map(({ subject }) => subject.id);
  expect(results).toEqual([key(99), key(0), ...Array.from({ length: 94 }, (_, i) => key(i + 5))]);
  await current.finalize();
  expect(cost).toEqual({ home: 0, packet: 2, anchors: 2, close: 2 });

  // A caller requesting presentation facts still uses complete Source.
  delete input.termsDeadline;
  expect((await read()).page.map(({ subject }) => subject.id)).toEqual(results);
  expect(cost.packet).toBe(2);
  expect(cost.home).toBe(100);
});

test('a missing count stays out of both polarities and a known zero satisfies the negative', async () => {
  const { read, input } = fixture();
  input.filter = {
    and: [
      { not: { statement: { property: 'schema:keywords', in: [tag] } } },
      { not: { statement: { property, range: { type: 'quantity', unit: '1', gte: '9007199254740993' } } } },
    ],
  };
  // The native packet already proves roots. A guarded fallback is unnecessary.
  input.prepared = orderedSelectionInputs(collectionPredicate(input.filter, release), release, false);
  expect((await read()).page.map(({ subject }) => subject.id)).toEqual([key(2), key(3)]);
});

test('a changed activation, rejected witness, undecided negative or revised terminal cannot certify a page', async () => {
  const { read, evidence } = fixture();
  const ready = await read();
  evidence.revision++;
  await expect(ready.finalize()).rejects.toMatchObject({ code: 'search_restart_required' });
  evidence.current = false;
  await expect(read()).rejects.toMatchObject({ code: 'index_not_ready' });
  evidence.current = true;
  evidence.unknown = true;
  await expect(read()).rejects.toMatchObject({ code: 'index_not_ready' });
  evidence.unknown = false;
  evidence.head++;
  await expect(read()).rejects.toMatchObject({ code: 'index_not_ready' });
});

test('a scalar visitor filter and excluded tag keep the last rated Book first across two pages', async () => {
  const { read, cost, input } = fixture(150);
  input.requirePacket = true;
  const first = await read();
  expect(first.page).toHaveLength(100);
  expect(first.next).toBeString();
  await first.finalize();
  const last = await read(first.next!);
  expect(last.next).toBeNull();
  await last.finalize();
  expect([...first.page, ...last.page].map(({ subject }) => subject.id)).toEqual([
    key(149),
    key(0),
    ...Array.from({ length: 144 }, (_, i) => key(i + 5)),
  ]);
  expect(cost).toEqual({ home: 0, packet: 4, anchors: 4, close: 4 });

  input.source.readCollectionCandidates = async () => null;
  await expect(read()).rejects.toMatchObject({ code: 'index_not_ready' });
  expect(cost.home).toBe(0);
});

test('Collection cards verify all witnesses but show only public tags in the first three positions', async () => {
  const keyword = 'schema:keywords';
  const qualifier = 'role';
  const spoiler = 'rezics:spoilerLevel';
  const active = {
    ...release,
    release: {
      ...release.release,
      properties: {
        [keyword]: { datatype: 'wikibase-item', relation: { group: 'classification' }, qualifiers: [qualifier, spoiler] },
        [qualifier]: { datatype: 'wikibase-item' },
        [spoiler]: { datatype: 'quantity', units: ['1'] },
      },
    },
  };
  const ids = [key(1), key(2), key(3), key(4)];
  const role = key(5);
  const ordinary = key(0);
  const withSpoilers = key(6);
  let includeRole = false;
  let label = 'first';
  function records(keys: string[], holder = false) {
    const snapshots = new Map<number, SubjectSnapshot>();
    for (const id of keys) {
      const partition = subjectPartition(id);
      const subject: IndexedSubject = {
        id,
        type: holder ? 'schema:Book' : 'skos:Concept',
        securityRevision: 1,
        visibility: 'visible',
        redirect: null,
        labels: [{ language: 'en', value: id === role ? label : id }],
        descriptions: [],
        aliases: [],
        statements: holder
          ? ids.map((value, index) => ({
              property: keyword,
              value,
              facet: { kind: 'item' as const },
              ...(id === ordinary && index === 3 && { qualifiers: [{ property: qualifier, value: role }] }),
              ...(id === withSpoilers && index < 3 && { qualifiers: [{ property: spoiler, value: String(index) }] }),
            }))
          : [],
      };
      snapshots.set(partition, { epoch: 1, partition, position: 1n, subjects: [subject] });
    }
    return { snapshots, revisions: new Map(keys.map((id) => [id, 1])) };
  }
  const { input } = fixture(1);
  input.source.readTitleCards = async (keys, coverage) => ({
    coverage,
    selection: 'a'.repeat(64),
    holders: records([...keys], true),
    targets: records(includeRole ? [...ids, role] : ids),
  });
  const holders = [ordinary, withSpoilers];
  const open = () => openTitleCards(input.source, holders, active, [keyword], Date.now() + 1000);
  await expect(open()).rejects.toMatchObject({ code: 'index_not_ready' });
  includeRole = true;
  const cards = (await open())!;
  const snapshots = cards.snapshots(Map.groupBy(holders, subjectPartition));
  const subjects = [...snapshots.values()].flatMap((snapshot) => snapshot.subjects);
  const facts = await projectFacts(input.source, subjects, [keyword], ['en'], cards.targets);
  expect(facts[0]![keyword]!.map((fact) => fact.kind === 'item' && fact.id)).toEqual(ids.slice(0, 3));
  // The second Book names the same Concepts. Only level zero is public and the fourth tag cannot replace a spoiler.
  expect(facts[1]![keyword]).toEqual([{ kind: 'item', id: ids[0], labels: { en: ids[0] } }]);
  label = 'renamed';
  expect((await open())!.anchor).not.toEqual(cards.anchor);

  // Full Source still needs a labelled Concept for each item in the display prefix.
  input.source.read = async (home, keys) => {
    const snapshot = records([...keys]).snapshots.get(home)!;
    for (const target of snapshot.subjects) {
      if (target.id === ids[1]) target.type = 'schema:Person';
      if (target.id === ids[2]) target.labels = [];
    }
    return snapshot;
  };
  const current = await projectFacts(input.source, subjects, [keyword], ['en']);
  expect(current[0]![keyword]).toEqual([{ kind: 'item', id: ids[0], labels: { en: ids[0] } }]);
});
