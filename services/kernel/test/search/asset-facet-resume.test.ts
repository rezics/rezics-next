import { expect, spyOn, test } from 'bun:test';
import type { FilterDocument, FilterRelease } from '@rezics/filter';
import * as semantic from '../../src/semantic/copy-work-application.ts';
import type {
  PublicFilterCost,
  PublicFilterProjectionMeaning,
} from '../../src/semantic/public-filter-source-contract.ts';
import type { PublicFilterSourceDefinition } from '../../src/semantic/public-filter-source-binding.ts';
import type {
  PublicFilterConsumerJob,
  PublicFilterQueriedObservation,
} from '../../src/search/public-filter-consumer-contract.ts';
import * as storage from '../../src/search/facet-discovery-storage.ts';
import { assetFacetPlan, type AssetFacetProperty } from '../../src/search/asset-facet.ts';
import { createFacetNativeOperations } from '../../src/search/facet-discovery-operations.ts';
import { readFacetDiscovery, facetConsumerAdapter } from '../../src/search/facet-discovery-runtime.ts';

const types = ['rezics:CreativeAsset', 'rezics:AssetVersion'];
const kind = 'rezics:assetKind';
const licence = 'rezics:licenseName';
const format = 'schema:encodingFormat';
const rig = 'rezics:usesRig';
const triangles = 'rezics:triangleCount';
const pixels = 'https://rezics.com/vocab/pixel';
const grid = [
  ['rezics:spriteColumns', '1', '7'],
  ['rezics:spriteRows', '1', '5'],
  ['rezics:pixelWidth', pixels, '168'],
  ['rezics:pixelHeight', pixels, '120'],
] as const;
const properties = {
  ...Object.fromEntries(
    [
      kind,
      format,
      licence,
      'schema:inLanguage',
      'rezics:colorSpace',
      'rezics:alphaMode',
      'rezics:assetSubtype',
      'rezics:skinningMethod',
    ].map((id) => [id, { datatype: 'string', value: { pattern: '.+' } }]),
  ),
  ...Object.fromEntries(grid.map(([id, unit]) => [id, { datatype: 'quantity', units: [unit] }])),
  [triangles]: { datatype: 'quantity', units: ['1'] },
  [rig]: { datatype: 'wikibase-item', relation: { group: 'membership' } },
};
const release: FilterRelease = {
  types: Object.fromEntries(types.map((id) => [id, { facets: Object.keys(properties) }])),
  properties,
};
const meaning = { digest: 'a'.repeat(64), release } as PublicFilterProjectionMeaning;
const model = (ceiling = '51739') =>
  ({
    and: [
      { type: { in: types } },
      { statement: { property: kind, in: ['model'] } },
      { statement: { property: format, in: ['model/obj'] } },
      { statement: { property: licence, in: ['CC0-1.0', 'MIT'] } },
      { statement: { property: triangles, range: { type: 'quantity', unit: '1', gte: '0', lte: ceiling } } },
    ],
  }) satisfies FilterDocument;
const sheet = [
  { type: { in: types } },
  { statement: { property: kind, in: ['sprite'] } },
  { statement: { property: format, in: ['image/png'] } },
  ...grid.map(([property, unit, value]) => ({
    statement: { property, range: { type: 'quantity' as const, unit, gte: value, lte: value } },
  })),
];

const author = '0193d000-0000-7000-8000-000000000462';
const target = '0193d000-0000-7000-8000-000000000463';

test('asset plans retain both released types, exact applied values and the matching family', () => {
  const filter = { and: sheet };
  for (const property of [
    kind,
    format,
    licence,
    'schema:inLanguage',
    'rezics:assetSubtype',
    'rezics:colorSpace',
    'rezics:alphaMode',
  ])
    expect(assetFacetPlan(property, filter, meaning)?.filterDocument).toEqual(filter);
  const alpha = { statement: { property: 'rezics:alphaMode', in: ['opaque'] } };
  const sprite = { and: [...sheet, alpha] };
  expect(assetFacetPlan(licence, sprite, meaning)?.filterDocument).toEqual(sprite);
  const selectedRig = { statement: { property: rig, in: [target] } };
  expect(assetFacetPlan(format, { and: [...sheet, selectedRig] }, meaning)).toBeUndefined();
  const posed = { and: [...model().and, selectedRig] };
  expect(assetFacetPlan(format, posed, meaning)?.filterDocument).toEqual(posed);
  expect(assetFacetPlan(rig, filter, meaning)).toBeUndefined();
  expect(assetFacetPlan(format, { and: sheet.slice(0, -1) }, meaning)).toBeUndefined();
  expect(assetFacetPlan(format, { and: sheet.slice(0, 2) }, meaning)).toBeDefined();
  expect(assetFacetPlan(licence, { and: sheet.slice(1) }, meaning)).toBeUndefined();
  expect(assetFacetPlan('rezics:skinningMethod', model(), meaning)).toBeDefined();
  expect(assetFacetPlan(rig, model(), meaning)?.valueKind).toBe('item');
  const missing = structuredClone(release);
  delete missing.properties[rig];
  expect(
    assetFacetPlan(rig, model(), { ...meaning, release: missing } as PublicFilterProjectionMeaning),
  ).toBeUndefined();
});

const cost: PublicFilterCost = {
  inputKeys: 0,
  accessPoints: 0,
  dependencyPoints: 0,
  candidates: 0,
  engineSearches: 0,
  engineIteratorSteps: 0,
  resultWrites: 0,
  frontierWrites: 0,
  outputSlots: 0,
};
const unused = (): never => {
  throw new Error('Unexpected owner call');
};

test('a missing rig facet hands off only its existing cut, resumes a longer step and proves the target again', async () => {
  const filter = model();
  const fields = [kind, format, licence, rig];
  let now = 1_800_000_000_000;
  let ordinal = 2;
  let execution = 0;
  let routing = true;
  let failReservation = false;
  let targetProof: 'unavailable' | 'visible' | 'hidden' = 'visible';
  const retired: string[] = [];
  let changed = false;
  const definitions = new Map<string, PublicFilterSourceDefinition>();
  const remaining: number[] = [];
  const interruptions: number[] = [];
  const attempts: {
    job: PublicFilterConsumerJob;
    property: AssetFacetProperty;
    queried: PublicFilterQueriedObservation;
  }[] = [];
  const clock = spyOn(Date, 'now').mockImplementation(() => now);
  const population = spyOn(semantic, 'createFacetPopulationSource').mockReturnValue({
    readFacetPopulationPage: unused,
  });
  const store = spyOn(storage, 'createFacetDiscoveryStorage').mockReturnValue({
    async prepareFacetStep(plan, queried, context, meter, _text, retained, _record, definition, handoff) {
      if (plan.property !== rig || ordinal === 4) return true;
      expect(plan.filterDocument).toEqual(filter);
      expect(queried.snapshot.observation).toBe(rig);
      expect(definition?.capture).toMatchObject({ sort: 'name' });
      expect(retained?.execution).toBe('run-' + execution);
      if (handoff) {
        await handoff();
        return false;
      }
      if (context.deadline - now <= 21) {
        interruptions.push(ordinal);
        throw new storage.FacetDeadline();
      }
      now += 21;
      ordinal++;
      meter.frontierWrites++;
      return ordinal === 4;
    },
    statementCut: () => undefined,
    async readFacetCandidates({ plan }) {
      const item = plan.property === rig;
      return {
        status: 'candidates',
        asOf: new Date(now).toISOString(),
        cost,
        rows: item
          ? [
              {
                value: target,
                labels: {},
                contributor_original: author,
                contributor_terminal: author,
                target_original: target,
                target_terminal: target,
              },
            ]
          : [],
        async confirm(retained) {
          if (item) expect(retained.execution).toBe('support');
          return { status: 'current', cost };
        },
      };
    },
    expireFacetStep: unused,
    async retireFacetCandidates(read) {
      retired.push(read.queried.snapshot.observation);
      return { cost };
    },
    verifyCreditedCandidate: unused,
  });
  try {
    const operations = createFacetNativeOperations({
      pool: {} as never,
      access: {} as never,
      search: {} as never,
      binding: {} as never,
      routeKey: new Uint8Array(32),
      clock: () => new Date(now),
      repair: unused,
      ...facetConsumerAdapter(
        7,
        async () => ({
          async capture({ plan, scheduleFacet, facetObservation }) {
            if (!('facetPopulation' in plan) || !plan.facetPopulation) return unused();
            const field = plan.facetPopulation;
            if (facetObservation) {
              expect(facetObservation).toEqual({ kind: 'retirement', observation: rig });
              expect(scheduleFacet).toBeUndefined();
              return { status: 'unready', reason: 'observation_lost', cost };
            }
            expect(scheduleFacet).toBeTrue();
            expect(plan.filterDocument).toEqual(filter);
            expect(plan.overflowProperties).toEqual([...new Set([kind, format, licence, triangles, field])]);
            const consumer = {
              physicalTarget: 'subjects-g7',
              incarnation: '1',
              consumerGeneration: '1',
              projectionGeneration: '1',
              meaningDigest: meaning.digest,
              readDefinition: field,
            };
            const build = '0:build-' + field;
            definitions.set(field, {
              source: { id: 'source', partition: 0, epoch: 1, configuration: 'active' },
              meaning,
              capture: plan,
              readDefinition: field,
              dependencyKeys: [
                { kind: 'property', property: field },
                { kind: 'field', field: 'labels' },
              ],
            });
            return {
              status: 'captured',
              cost,
              repair: { consumer, job: '0:bootstrap:' + encodeURIComponent(build) },
              queried: { consumer, snapshot: { kind: 'prepared', observation: field, build, generation: 1n } },
            };
          },
          query: unused,
          closeObservation: unused,
          async executeFacetPopulation(queried, field, _context, support) {
            if (!support) now += 20;
            else
              expect(support.rows).toEqual([
                { original: author, terminal: author },
                { original: target, terminal: target },
              ]);
            const definition = definitions.get(field)!;
            return {
              status: 'queried',
              queried,
              start: { observation: 'cut-' + field },
              execution: support ? 'support' : 'run-' + ++execution,
              cost,
              preparedDefinition: changed
                ? {
                    ...definition,
                    capture: {
                      ...definition.capture,
                      filterDocument: model('51738'),
                    } as PublicFilterSourceDefinition['capture'],
                  }
                : definition,
            };
          },
        }),
        unused,
      ),
      assetValues: {
        generation: 7,
        async reserve(job, property, queried, context) {
          remaining.push(context.deadline - now);
          if (failReservation) throw new storage.FacetDeadline();
          attempts.push({ job, property, queried });
        },
      },
      source: {
        readPublicFilterProjectionPage: unused,
        readPrivacyReductionPage: unused,
        async readPrivacyReductionHeads(request) {
          if (request.kind !== 'population' || !request.start) return unused();
          return {
            status: 'observed',
            coverage: 'all_native_homes',
            routingComplete: routing,
            start: request.start,
            changed: [],
            unacknowledged: [],
            blocking: [],
            cost,
          };
        },
      },
      subjects: {
        async read(partition: number, ids: string[]) {
          const id = ids[0]!;
          if (id === target && targetProof === 'unavailable') return unused();
          return {
            partition,
            position: 1n,
            subjects: [
              {
                id,
                type: types[0],
                visibility: id === target ? targetProof : 'visible',
                redirect: null,
                securityRevision: 1,
                labels: [{ language: 'en', value: 'Test rig' }],
                aliases: [],
                descriptions: [],
                statements: [],
              },
            ],
          };
        },
      } as never,
    });
    const page = () =>
      readFacetDiscovery(
        { current: 1, keys: new Map([[1, new Uint8Array(32)]]) },
        { source: 'subjects-g7', generation: 7, meaning, operations },
        {
          principal: 'anonymous',
          identityEpoch: 'epoch',
          text: undefined,
          filter,
          originalFilter: filter,
          languages: ['en'],
          release,
          facets: fields.map((property) => ({ property, size: 1 })),
          now,
          context: { deadline: now + 100 },
        },
        [],
      );
    const plan = assetFacetPlan(rig, filter, meaning)!;
    const single = (kinds?: string[]) =>
      operations.captureFacet(
        { plan: { ...plan, ...(kinds && { kinds }) }, allowAssetHandoff: true },
        { deadline: now + 40 },
      );
    await single([types[0]!]);
    failReservation = true;
    const lost = await single();
    expect(lost.status).toBe('preparing');
    expect(lost.cost).toEqual({ ...cost, inputKeys: 9, dependencyPoints: 3, resultWrites: 1 });
    failReservation = false;
    routing = false;
    await single();
    expect(attempts).toHaveLength(0);
    routing = true;
    await expect(page()).rejects.toMatchObject({ code: 'index_not_ready' });
    expect(interruptions).toEqual([2]);
    expect(remaining).toEqual([20, 20]);
    expect(attempts.map((a) => a.property)).toEqual([rig]);
    expect(ordinal).toBe(2);
    const { job, property, queried } = attempts[0]!;
    const bootstrap = {
      id: '0:build-' + rig,
      snapshot: 'prepared' as const,
      consumer: job.consumer,
      definition: definitions.get(rig)!,
      covered: { observation: 'cut-' + rig },
    };
    const work = (generation = 7) =>
      operations.prepareFacetValues(
        job,
        property,
        { status: 'adopted', queried, bootstrap, cost },
        generation,
        meaning,
        {
          deadline: now + 60,
        },
      );
    expect((await work(8)).status).toBe('retired');
    changed = true;
    expect((await work()).status).toBe('unready');
    changed = false;
    routing = false;
    expect((await work()).status).toBe('unready');
    expect(ordinal).toBe(2);
    routing = true;
    expect(await work()).toMatchObject({ status: 'progress', cost: { frontierWrites: 1 }, job });
    expect(ordinal).toBe(3);
    expect(await work()).toMatchObject({ status: 'settled', cost: { frontierWrites: 1 }, job });
    expect(ordinal).toBe(4);
    targetProof = 'unavailable';
    await expect(page()).rejects.toMatchObject({ code: 'index_not_ready' });
    expect(retired).toEqual([]);
    targetProof = 'visible';
    expect((await page()).facets.at(-1)?.values).toEqual([{ value: target, labels: { en: 'Test rig' } }]);
    targetProof = 'hidden';
    await expect(page()).rejects.toMatchObject({ code: 'index_not_ready' });
    expect(retired).toEqual([rig]);
    expect(attempts).toHaveLength(1);
  } finally {
    store.mockRestore();
    population.mockRestore();
    clock.mockRestore();
  }
});
