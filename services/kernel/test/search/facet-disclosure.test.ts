import { expect, test } from 'bun:test';
import type { FilterRelease } from '@rezics/filter';
import { ProblemError } from '../../src/http/problem.ts';
import type { PublicFilterCost } from '../../src/semantic/public-filter-source-contract.ts';
import type { FacetDiscoveryProvider } from '../../src/search/facet-discovery-native.ts';
import {
  authenticateFacetCursors,
  readFacetDiscovery,
  type FacetDiscoveryInput,
} from '../../src/search/facet-discovery-runtime.ts';
import type { KeyRing } from '../../src/tokens/seal.ts';

const ring: KeyRing = { current: 1, keys: new Map([[1, new Uint8Array(32).fill(9)]]) };
const digest = 'a'.repeat(64);
const release: FilterRelease = {
  types: { 'schema:Book': { facets: ['schema:version', 'schema:category'] } },
  properties: {
    'schema:version': { datatype: 'string', value: { pattern: '^v[0-9]+$' } },
    'schema:category': { datatype: 'string', value: { pattern: '^c[0-9]+$' } },
  },
};
const cost: PublicFilterCost = {
  inputKeys: 0,
  candidates: 0,
  accessPoints: 0,
  dependencyPoints: 0,
  engineSearches: 0,
  engineIteratorSteps: 0,
  outputSlots: 0,
  resultWrites: 0,
  frontierWrites: 0,
};

function fixture(
  finalStatus: 'current' | 'changed' | 'preparing',
  progress?: PublicFilterCost,
  inclusive = progress ?? cost,
) {
  const captures: string[] = [];
  const queries: string[] = [];
  let finalizations = 0;
  const provider: FacetDiscoveryProvider = {
    source: 'subjects-g1',
    generation: 1,
    meaning: { digest, release } as FacetDiscoveryProvider['meaning'],
    operations: {
      async captureFacet({ plan }, context) {
        expect(structuredClone(context)).toEqual({ deadline: context.deadline });
        captures.push(plan.property);
        const queried = {
          consumer: {
            physicalTarget: 'subjects-g1',
            incarnation: 'index-1',
            consumerGeneration: '1',
            projectionGeneration: '1',
            meaningDigest: digest,
            readDefinition: 'definition-1',
          },
          snapshot: {
            kind: 'prepared' as const,
            observation: plan.property,
            build: `build-${plan.property}`,
            generation: 1n,
          },
        };
        return {
          status: 'captured' as const,
          queried,
          repair: { consumer: queried.consumer, job: 'job' },
          ...(progress && { preparation: [progress] }),
          cost: inclusive,
        };
      },
      async pageFacets({ reads }, context) {
        expect(structuredClone(context)).toEqual({ deadline: context.deadline });
        queries.push(...reads.map(({ plan }) => plan.property));
        return {
          status: 'ready' as const,
          facets: reads.map(({ plan, after }) => {
            const value = (plan.property === 'schema:version' ? 'v' : 'c') + (after ? '2' : '1');
            return { property: plan.property, values: [{ value, labels: {} }], after: value, hasMore: !after };
          }),
          asOf: '2026-11-05T00:00:00.000Z',
          cost,
          async finalize() {
            finalizations++;
            return { status: finalStatus, cost };
          },
        };
      },
      async repairStep() {
        throw new Error('unused');
      },
    },
  };
  const now = Date.now();
  // The HTTP route supplies an Access reader, whose callbacks cannot be
  // structured-cloned into a native population request.
  const context = { deadline: now + 10_000, scope: { access: { authorize: () => false } } };
  const input: FacetDiscoveryInput = {
    principal: 'anonymous',
    identityEpoch: 'epoch-digest',
    text: undefined,
    filter: undefined,
    originalFilter: undefined,
    release,
    facets: [
      { property: 'schema:version', size: 1 },
      { property: 'schema:category', size: 1 },
    ],
    languages: ['en'],
    now,
    context,
  };
  return {
    provider,
    input,
    captures,
    queries,
    get finalizations() {
      return finalizations;
    },
  };
}

test('changed final facet disclosure withholds every sibling and its cursors', async () => {
  const state = fixture('changed');
  const error = await readFacetDiscovery(ring, state.provider, state.input, [undefined, undefined]).then(
    () => undefined,
    (caught: unknown) => caught,
  );

  expect(error).toBeInstanceOf(ProblemError);
  expect((error as ProblemError).code).toBe('index_not_ready');
  expect(state.captures).toEqual(['schema:version', 'schema:category']);
  expect(state.queries).toEqual(['schema:version', 'schema:category']);
  expect(state.finalizations).toBe(1);
});

test('current final facet disclosure releases the complete sibling page after cursor construction', async () => {
  const state = fixture('current');
  const page = await readFacetDiscovery(ring, state.provider, state.input, [undefined, undefined]);

  expect(page.facets.map(({ next }) => next)).toEqual([expect.any(String), expect.any(String)]);
  expect(state.finalizations).toBe(1);
});

test('only exact, bounded native preparation work can be separated from shared disclosure', async () => {
  const step = { ...cost, inputKeys: 832, dependencyPoints: 762, resultWrites: 233, frontierWrites: 1 };
  const read = (progress: PublicFilterCost, inclusive = progress) => {
    const state = fixture('current', progress, inclusive);
    return readFacetDiscovery(ring, state.provider, state.input, [undefined, undefined]);
  };
  expect((await read(step)).facets).toHaveLength(2);
  for (const exceeded of [
    { ...step, inputKeys: 1001 },
    { ...step, frontierWrites: 2 },
    { ...step, engineSearches: 5 },
  ])
    await expect(read(exceeded)).rejects.toMatchObject({ code: 'index_not_ready' });
  await expect(read(step, { ...step, inputKeys: 831 })).rejects.toMatchObject({ code: 'index_not_ready' });
  // Fifty serving points fit once. Two siblings together exceed the 96-point ledger.
  await expect(read(step, { ...step, dependencyPoints: 812 })).rejects.toMatchObject({ code: 'index_not_ready' });
});

test('a pending terminal proof withholds a continuation without treating its cursor as stale', async () => {
  const state = fixture('current');
  const first = await readFacetDiscovery(ring, state.provider, state.input, [undefined, undefined]);
  const input = {
    ...state.input,
    facets: state.input.facets.map((facet, i) => ({ ...facet, cursor: first.facets[i]!.next! })),
  };
  const positions = await authenticateFacetCursors(ring, input);
  // A cursor can reopen its own statement selection, but cannot start
  // building a replacement on a sibling's or retired observation.
  const retired = fixture('current');
  const observations: (string | undefined)[] = [];
  const capture = retired.provider.operations.captureFacet;
  retired.provider.operations.captureFacet = async (request, context) => {
    observations.push(request.facetObservation);
    if (request.plan.property === 'schema:category') return { status: 'unready', reason: 'observation_lost', cost };
    return capture(request, context);
  };
  await expect(readFacetDiscovery(ring, retired.provider, input, positions)).rejects.toMatchObject({
    code: 'search_restart_required',
  });
  expect(observations).toEqual(['schema:version', 'schema:category']);
  expect(retired.queries).toEqual([]);
  await expect(readFacetDiscovery(ring, fixture('preparing').provider, input, positions)).rejects.toMatchObject({
    code: 'index_not_ready',
  });
  await expect(readFacetDiscovery(ring, fixture('changed').provider, input, positions)).rejects.toMatchObject({
    code: 'search_restart_required',
  });
  const second = await readFacetDiscovery(ring, state.provider, input, positions);
  expect(second.facets.map((facet) => facet.next)).toEqual([null, null]);
});
