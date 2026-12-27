import { expect, spyOn, test } from 'bun:test';
import type { FilterRelease } from '@rezics/filter';
import * as semantic from '../../src/semantic/copy-work-application.ts';
import type { PublicFilterCost } from '../../src/semantic/public-filter-source-contract.ts';
import * as storage from '../../src/search/facet-discovery-storage.ts';
import { createFacetNativeOperations } from '../../src/search/facet-discovery-operations.ts';
import type { FacetDiscoveryProvider } from '../../src/search/facet-discovery-native.ts';
import {
  authenticateFacetCursors,
  facetConsumerAdapter,
  readFacetDiscovery,
  type FacetDiscoveryInput,
} from '../../src/search/facet-discovery-runtime.ts';

const kind = 'rezics:assetKind';
const format = 'schema:encodingFormat';
const licence = 'rezics:licenseName';
const subtype = 'rezics:assetSubtype';
const properties = [kind, format, licence, subtype];
const codes = new Map<string, [string, string]>([
  [kind, ['model', 'rig']],
  [format, ['model/gltf-binary', 'model/obj']],
  [licence, ['CC-BY-4.0', 'MIT']],
  [subtype, ['lamp', 'terrain']],
]);
const filter = {
  and: [
    { type: { in: ['rezics:AssetVersion'] } },
    { statement: { property: 'rezics:triangleCount', range: { type: 'quantity', unit: '1', lte: '35000' } } },
  ],
} as const;
const release: FilterRelease = {
  types: { 'rezics:AssetVersion': { facets: properties } },
  properties: {
    ...Object.fromEntries(properties.map((field) => [field, { datatype: 'string', value: { pattern: '.+' } }])),
    'rezics:triangleCount': { datatype: 'quantity', units: ['1'] },
  },
};
const contributor = '0193d000-0000-7000-8000-000000000462';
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
const step = { ...cost, inputKeys: 100, dependencyPoints: 800 };
const unused = () => {
  throw new Error('Unexpected external operation');
};

test('statement siblings retain their own repairs before a long build and disclose only after a current retry', async () => {
  let now = 1_800_000_000_000;
  type Attempt = 'long-first' | 'no-time-to-save' | 'pending-final' | 'over-budget' | 'ready' | 'continue';
  let turn = 0;
  let attempt: Attempt;
  let ordinal = 0;
  const events: string[] = [];
  const clock = spyOn(Date, 'now').mockImplementation(() => now);
  const population = spyOn(semantic, 'createFacetPopulationSource').mockReturnValue({
    readFacetPopulationPage: unused,
  });
  const store = spyOn(storage, 'createFacetDiscoveryStorage').mockReturnValue({
    async prepareFacetStep(plan, queried, context, meter, text, execution, record) {
      expect(text).toBeUndefined();
      expect(queried.snapshot.observation).toBe(plan.property);
      expect(execution?.execution).toBe(turn + plan.property);
      expect(context.deadline).toBeGreaterThan(now);
      if (plan.property === kind && ordinal < 3) {
        // Simulate an uncommitted step. Nothing may advance or be disclosed.
        if (attempt === 'no-time-to-save') {
          expect(context.deadline - now).toBe(20);
          events.push('interrupted ' + ordinal);
          now += 21;
          throw new storage.FacetDeadline();
        }
        events.push('advance ' + ordinal++);
        record!(step);
        meter.frontierWrites++;
        now += 5;
        return false;
      }
      events.push('ready ' + plan.property);
      // At size one the four siblings have 192 points together. Four
      // 48-point checks leave nothing for the contributor reads.
      if (attempt === 'over-budget') meter.accessPoints = 48;
      return true;
    },
    statementCut: () => undefined,
    async readFacetCandidates({ plan, after }) {
      const field = plan.property;
      events.push('page ' + field);
      const pair = codes.get(field)!;
      const values = after ? pair.slice(1) : pair;
      return {
        status: 'candidates',
        asOf: new Date(now).toISOString(),
        rows: values.map((value) => ({
          value,
          labels: {},
          contributor_original: contributor,
          contributor_terminal: contributor,
          target_original: null,
          target_terminal: null,
        })),
        cost: { ...cost, candidates: values.length },
        async confirm(retained) {
          events.push('final ' + field);
          expect(retained.execution).toBe('support ' + turn + field);
          return { status: attempt === 'pending-final' && field === licence ? 'unready' : 'current', cost };
        },
      };
    },
    verifyCreditedCandidate: unused,
    retireFacetCandidates: unused,
    expireFacetStep: unused,
  });
  try {
    const digest = 'a'.repeat(64);
    const ring = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(5)]]) };
    const operations = createFacetNativeOperations({
      pool: {} as never,
      routeKey: new Uint8Array(32),
      access: {} as never,
      search: {} as never,
      clock: () => new Date(now),
      binding: {} as never,
      repair: unused,
      source: {
        readPrivacyReductionPage: unused,
        readPublicFilterProjectionPage: unused,
        async readPrivacyReductionHeads(request) {
          if (request.kind !== 'population' || !request.start) return unused();
          expect(request.execution).toBe(turn + request.queried.snapshot.observation);
          return {
            status: 'observed',
            coverage: 'all_native_homes',
            routingComplete: true,
            start: request.start,
            changed: [],
            unacknowledged: [],
            blocking: [],
            cost,
          };
        },
      },
      subjects: {
        async read(partition: number) {
          return {
            partition,
            position: 1n,
            subjects: [
              {
                id: contributor,
                type: 'rezics:AssetVersion',
                visibility: 'visible',
                redirect: null,
                securityRevision: 1,
                labels: [],
                aliases: [],
                descriptions: [],
                statements: [],
              },
            ],
          };
        },
      } as never,
      ...facetConsumerAdapter(
        1,
        async () => ({
          closeObservation: unused,
          query: unused,
          async capture({ plan: input, snapshot, facetObservation: cursor, scheduleFacet }, context) {
            if (!('facetPopulation' in input) || !input.facetPopulation) return unused();
            const field = input.facetPopulation;
            expect(scheduleFacet).toBe(attempt === 'continue' ? undefined : true);
            events.push('capture ' + field);
            expect(snapshot).toBe('prepared');
            expect(input).toEqual({
              generation: 1,
              filterDocument: filter,
              text: undefined,
              sort: 'id',
              size: 1,
              overflowProperties: ['rezics:triangleCount', field],
              facetPopulation: field,
            });
            expect(cursor).toEqual(attempt === 'continue' ? { kind: 'continuation', observation: field } : undefined);
            expect(context).toEqual({ deadline: now + (attempt === 'long-first' ? 10 : 100) });
            const consumer = {
              physicalTarget: 'subjects-g1',
              incarnation: '1',
              consumerGeneration: '1',
              projectionGeneration: '1',
              meaningDigest: digest,
              readDefinition: field,
            };
            const repair = { consumer, job: field };
            if (attempt === 'long-first' && field === licence) return { status: 'preparing', repair, cost: step };
            return {
              status: 'captured',
              repair,
              cost: step,
              queried: {
                consumer,
                snapshot: {
                  kind: 'prepared',
                  observation: field,
                  build: 'build-' + field,
                  generation: 1n,
                },
              },
            };
          },
          async executeFacetPopulation(queried, field, _context, support) {
            if (attempt === 'no-time-to-save') now += 20;
            expect(queried.consumer.readDefinition).toBe(field);
            if (attempt === 'long-first' && field === format) return { status: 'preparing', queried, cost: step };
            if (support) expect(support.execution).toBe(turn + field);
            return {
              status: 'queried',
              queried,
              start: { observation: 'cut-' + field },
              execution: (support ? 'support ' : '') + turn + field,
              cost: support ? cost : step,
            };
          },
        }),
        async (job) => {
          expect(job.consumer.readDefinition).toBe(job.job);
          events.push('handoff ' + job.job);
        },
      ),
    });
    const provider: FacetDiscoveryProvider = {
      source: 'subjects-g1',
      generation: 1,
      meaning: { digest, release } as FacetDiscoveryProvider['meaning'],
      operations,
    };
    async function read(mode: Attempt, cursors?: string[]) {
      attempt = mode;
      turn++;
      events.length = 0;
      const input: FacetDiscoveryInput = {
        principal: 'anonymous',
        identityEpoch: 'epoch',
        release,
        originalFilter: filter,
        filter,
        text: undefined,
        languages: ['en'],
        facets: properties.map((property, i) => ({ property, size: 1, ...(cursors && { cursor: cursors[i]! }) })),
        now,
        context: { deadline: now + (attempt === 'long-first' ? 10 : 100) },
      };
      return readFacetDiscovery(ring, provider, input, await authenticateFacetCursors(ring, input));
    }
    await expect(read('long-first')).rejects.toMatchObject({ code: 'deadline_exceeded' });
    expect(events).toEqual([
      'capture ' + kind,
      'capture ' + format,
      'capture ' + licence,
      'handoff ' + licence,
      'capture ' + subtype,
      'handoff ' + format,
      'advance 0',
      'advance 1',
    ]);
    // Every START costs 20 ms. Neither of two 100 ms requests can commit
    // the next 21 ms step. A later request with time can resume the same step.
    for (let retry = 0; retry < 2; retry++) {
      await expect(read('no-time-to-save')).rejects.toMatchObject({ code: 'deadline_exceeded' });
      expect(events).toEqual([...properties.map((field) => 'capture ' + field), 'interrupted 2']);
    }
    await expect(read('pending-final')).rejects.toMatchObject({ code: 'index_not_ready' });
    expect(events.slice(4, 6)).toEqual(['advance 2', 'ready ' + kind]);
    expect(events.at(-1)).toBe('final ' + licence);
    await expect(read('over-budget')).rejects.toMatchObject({ code: 'index_not_ready' });
    expect(events.at(-1)).toBe('page ' + subtype);
    const page = await read('ready');
    expect(page.facets.map(({ property, values }) => [property, values])).toEqual(
      properties.map((field) => [field, [{ value: codes.get(field)![0], labels: {} }]]),
    );
    expect(events.slice(-4)).toEqual(properties.map((field) => 'final ' + field));
    const second = await read(
      'continue',
      page.facets.map((f) => f.next!),
    );
    expect(second.facets).toEqual(
      properties.map((property) => ({
        property,
        values: [{ value: codes.get(property)![1], labels: {} }],
        next: null,
      })),
    );
    expect(events.slice(0, 4)).toEqual(['capture ' + kind, 'ready ' + kind, 'capture ' + format, 'ready ' + format]);
  } finally {
    store.mockRestore();
    population.mockRestore();
    clock.mockRestore();
  }
});
