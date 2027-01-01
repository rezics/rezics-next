import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import type { KernelClient } from '@rezics/client';
import { discoveryExample } from '../src/kernel/fake/search-discovery';
import { applySearchFacetState, createSearchApplication, searchFacetRetry } from '../src/search/search-application';
import { discoverySearchParams, searchLoaderDeps } from '../src/search/search-params';
import { gameSessionCondition, readGamePlan } from '../src/search/game-session';
import { discoveryRequest } from '../src/search/search-request';
import { validateSearchInput } from '../src/search/search-query-input';
import type { SearchRequestParams } from '../src/search/search-query-contract';
import { searchSessionLifetime } from '../src/search/scoped-search-lifetime';
import type { FacetRequest } from '../src/search/refinement/request';

const guest = { owner: '["signed-out"]' };
const application = createSearchApplication({
  createClient: () => {
    throw new Error('The query identity and recovery projection do not read Kernel.');
  },
  readRelease: async () => {
    throw new Error('The query identity and recovery projection do not read definitions.');
  },
  requestLanguages: () => ['en'],
});

test('Search shares its query identity and pending/recovery page pair across the adapter and observer', () => {
  const params = searchLoaderDeps({ q: 'Mira', language: ['ja', 'en'] });
  expect(application.queryKey('en', params)).toEqual(['search', 'discovery-v1', searchSessionLifetime('en', params)]);
  expect(application.loadingPage(params)).toMatchObject({ queryState: params, recovery: { status: 'loading' } });
  expect(application.unavailablePage(params)).toMatchObject({
    queryState: params,
    recovery: { status: 'unavailable' },
    selectedFacets: params.facets,
  });
});

test('the editor and preview cannot reuse or disclose a full result window', async () => {
  const bodies: unknown[] = [];
  let releases = 0;
  const app = createSearchApplication({
    readRelease: async () => {
      releases++;
      return bundledRelease;
    },
    requestLanguages: () => ['en'],
    createClient: () =>
      ({
        subjects: {
          $search: {
            async post(body: unknown) {
              bodies.push(body);
              // Deliberately ignore the requested limit to exercise the Web response boundary too.
              return { status: 200, data: { ...discoveryExample, next: 'next-window' } };
            },
          },
        },
      }) as unknown as KernelClient,
  });
  const input = { query: 'Mira', locale: 'en', facetValues: {}, reader: guest.owner };
  const context = { signal: new AbortController().signal, reader: guest };
  const preview = await app.read(validateSearchInput({ ...input, panel: 'preview' }), context);
  expect(preview).toMatchObject({
    recovery: { status: 'ready' },
    discovery: { status: 'ready', page: { hits: discoveryExample.hits.slice(0, 3), next: null } },
  });
  expect(bodies[0]).toMatchObject({ text: 'Mira', limit: 3, representation: 'discovery-v1' });
  expect(bodies[0]).not.toHaveProperty('facetPreview');
  expect(releases).toBe(0);
  const editor = await app.read(validateSearchInput({ ...input, panel: 'editor' }), context);
  expect(bodies[1]).toMatchObject({ text: 'Mira', limit: 1 });
  expect(editor).toMatchObject({ discovery: { status: 'ready', page: { hits: [], next: null } } });
  expect(editor.typeChoices).toHaveLength(discoveryExample.kinds.values.length);
  const full = await app.read(input, context);
  expect(bodies[2]).toMatchObject({ text: 'Mira', limit: 10, representation: 'discovery-v1', descriptions: true });
  expect(bodies[2]).not.toHaveProperty('properties');
  expect(full.yearProperties.length).toBeGreaterThan(0);
  expect(full.discovery).toMatchObject({ status: 'ready', page: { hits: discoveryExample.hits, next: 'next-window' } });
  expect(bodies).toHaveLength(3);
});

test.each([false, true])('ordinary catalogue Search overlaps display definitions, cancelled = %s', async (cancel) => {
  const release = Promise.withResolvers<typeof bundledRelease>();
  const response = { status: 200, data: { subjects: [], next: null, as_of: discoveryExample.as_of } };
  const searches: Parameters<KernelClient['subjects']['$search']['post']>[0][] = [];
  const app = createSearchApplication({
    readRelease: () => release.promise,
    requestLanguages: () => ['en'],
    createClient: () =>
      ({
        subjects: {
          $search: {
            async post(body: (typeof searches)[number]) {
              searches.push(body);
              return response;
            },
          },
        },
      }) as unknown as KernelClient,
  });
  const controller = new AbortController();
  const page = app.read(
    { query: 'Atlas', type: 'schema:Book', locale: 'en', facetValues: {} },
    { signal: controller.signal },
  );
  await Bun.sleep(0);
  const submitted = searches.slice();
  if (cancel) controller.abort();
  release.resolve(bundledRelease);
  if (cancel) await expect(page).rejects.toMatchObject({ name: 'AbortError' });
  else expect(await page).toMatchObject({ recovery: { status: 'ready' }, result: response.data });
  expect(submitted).toEqual([
    { filter: { type: { in: ['schema:Book'] } }, languages: ['en'], descriptions: true, limit: 20, text: 'Atlas' },
  ]);
  expect(searches).toEqual(submitted);
});

test.each([
  [undefined, true],
  ['retained-book-page', true],
  [undefined, false],
] as const)(
  'filtered Book first result with held display Definitions, cursor = %s, checked = %s',
  async (cursor, checked) => {
    const release = Promise.withResolvers<typeof bundledRelease>();
    const searches: Array<Parameters<KernelClient['subjects']['$search']['post']>[0]> = [];
    const app = createSearchApplication({
      readRelease: () => release.promise,
      requestLanguages: () => ['en'],
      createClient: () =>
        ({
          subjects: {
            $search: {
              async post(body: (typeof searches)[number]) {
                searches.push(body);
                return {
                  status: 200,
                  data: {
                    ...discoveryExample,
                    hits: discoveryExample.hits.filter(({ key }) => key.kind === 'schema:Book'),
                    applicability: { type: 'all', statement: 'all' },
                    next: cursor ? null : 'retained-book-page',
                    ...(checked ? { bookDisclosureChecked: true } : {}),
                  },
                };
              },
            },
          },
        }) as unknown as KernelClient,
    });
    const page = app.read(
      validateSearchInput({
        reader: guest.owner,
        query: 'Atlas',
        type: 'schema:Book',
        locale: 'en',
        facetValues: { 'schema:keywords': ['01a1a000-0000-7000-8000-000000000821'] },
        ranges: { 'schema:wordCount': { unit: '1', gte: 90_000 } },
        ...(cursor ? { cursor } : {}),
        deferBookFacets: true,
        bookFamilyRecovery: true,
      }),
      { signal: new AbortController().signal, reader: guest },
    );
    const early = await Promise.race([page, new Promise<undefined>((resolve) => setImmediate(resolve))]);
    const submitted = searches.slice();
    release.resolve(bundledRelease);
    const shown = await page;
    expect(shown).toMatchObject({
      discovery: { status: 'ready', page: { next: cursor ? null : 'retained-book-page' } },
    });
    if (checked) {
      expect(early).toBe(shown);
      expect(early?.conditionMetadata).toBeUndefined();
      expect(early?.discovery).toMatchObject({
        status: 'ready',
        page: { hits: discoveryExample.hits.filter(({ key }) => key.kind === 'schema:Book') },
      });
      const presentation = await early?.bookPresentation;
      expect(presentation).toMatchObject({
        facetsAvailable: true,
        conditionMetadata: { properties: { 'schema:wordCount': expect.anything() } },
        refinement: { deferred: expect.arrayContaining([{ property: 'schema:keywords', size: 10 }]) },
      });
      expect(presentation).not.toHaveProperty('discovery');
    } else {
      expect(early).toBeUndefined();
      expect(shown.conditionMetadata).toBeDefined();
      expect(shown.bookPresentation).toBeUndefined();
    }
    expect(submitted).toHaveLength(1);
    if (cursor) expect(submitted[0]).not.toHaveProperty('emptyRecovery');
    else expect(submitted[0]).toMatchObject({ emptyRecovery: false });
    expect(searches).toEqual(submitted);
  },
);

test.each([
  { cursor: 'retained-book-page', status: 409, code: 'search_restart_required', recovery: 'restart' },
  { cursor: 'retained-book-page', status: 503, code: 'semantic_not_ready', recovery: 'source-not-ready' },
  { cursor: undefined, status: 503, code: 'semantic_not_ready', recovery: 'source-not-ready' },
  { cursor: undefined, status: 403, code: 'platform_closed', recovery: 'closed' },
] as const)('filtered Book exposes $recovery while display Definitions are held (cursor: $cursor)', async (reply) => {
  const release = Promise.withResolvers<typeof bundledRelease>();
  const response = Promise.withResolvers<void>();
  const retryAfter = new Date(Date.now() + 60_000).toUTCString();
  const searches: Parameters<KernelClient['subjects']['$search']['post']>[0][] = [];
  const options: FacetRequest[] = [];
  const app = createSearchApplication({
    readRelease: () => release.promise,
    requestLanguages: () => ['en'],
    createClient: () =>
      ({
        subjects: {
          $search: {
            async post(body: (typeof searches)[number]) {
              searches.push(body);
              await response.promise;
              return {
                status: reply.status,
                error: { code: reply.code },
                ...(reply.status === 503 ? { response: { headers: new Headers({ 'retry-after': retryAfter }) } } : {}),
              };
            },
          },
          $facets: {
            post(body: FacetRequest) {
              options.push(body);
              throw new Error('A failed Book search cannot request facet options.');
            },
          },
        },
      }) as unknown as KernelClient,
  });
  const keyword = '01a1a000-0000-7000-8000-000000000821';
  const ranges = { 'schema:wordCount': { unit: '1', gte: 90_000 } };
  const page = app.read(
    validateSearchInput({
      reader: guest.owner,
      query: 'Atlas',
      type: 'schema:Book',
      locale: 'en',
      facetValues: { 'schema:keywords': [keyword] },
      ranges,
      ...(reply.cursor ? { cursor: reply.cursor } : {}),
      deferBookFacets: true,
      bookFamilyRecovery: true,
    }),
    { signal: new AbortController().signal, reader: guest },
  );
  await Bun.sleep(0);
  const submitted = searches.slice();
  response.resolve();
  const early = await Promise.race([page, new Promise<undefined>((resolve) => setImmediate(resolve))]);
  release.resolve(bundledRelease);
  const shown = await page;

  expect(early).toBe(shown);
  expect(shown).toMatchObject({
    queryState: { query: 'Atlas', facets: { 'schema:keywords': [keyword] }, ranges },
    recovery: {
      status: reply.recovery,
      problem: { code: reply.code },
      ...(reply.status === 503 ? { retryAt: Date.parse(retryAfter) } : {}),
    },
  });
  expect(shown.queryState.cursor).toBe(reply.cursor);
  expect(shown.discovery).toBeUndefined();
  expect(shown.refinement).toBeUndefined();
  expect(shown.conditionMetadata).toBeUndefined();
  const presentation = await shown.bookPresentation;
  expect(presentation?.conditionMetadata?.properties['schema:wordCount']).toBeDefined();
  expect(presentation?.refinement).toBeUndefined();
  expect(submitted).toHaveLength(1);
  expect(submitted[0]?.cursor).toBe(reply.cursor);
  expect(submitted[0]).toMatchObject({ text: 'Atlas' });
  if (reply.cursor) expect(submitted[0]).not.toHaveProperty('emptyRecovery');
  else expect(submitted[0]).toMatchObject({ emptyRecovery: false });
  expect(searches).toEqual(submitted);
  expect(options).toEqual([]);
});

test('only the standalone released asset pair skips Type options while keeping every predicate and retry', async () => {
  const searches: { filter: unknown; facetPreview: { keepType: boolean; query: Omit<FacetRequest, 'facets'> } }[] = [];
  const options: FacetRequest[] = [];
  const preparing = { status: 503, error: { code: 'index_not_ready' } };
  const types = { ...bundledRelease.types };
  let embedded = false;
  let statement = 'all';
  const app = createSearchApplication({
    readRelease: async () => ({ ...bundledRelease, types }),
    requestLanguages: () => ['en'],
    createClient: () =>
      ({
        subjects: {
          $search: {
            async post(body: (typeof searches)[number]) {
              searches.push(body);
              return {
                status: 200,
                data: {
                  ...discoveryExample,
                  hits: [],
                  applicability: { type: 'all', statement },
                  ...(embedded && { facetPreview: preparing }),
                },
              };
            },
          },
          $facets: {
            async post(body: FacetRequest) {
              options.push(body);
              return preparing;
            },
          },
        },
      }) as unknown as KernelClient,
  });
  const input = {
    reader: guest.owner,
    query: '',
    locale: 'en',
    deferBookFacets: true,
    facetValues: { type: ['rezics:CreativeAsset', 'rezics:AssetVersion'], 'rezics:assetKind': ['model'] },
    ranges: { 'rezics:triangleCount': { type: 'quantity', unit: '1', lte: '46080' } },
  };
  const read = (presentation: Partial<SearchRequestParams>) =>
    app.read(validateSearchInput({ ...input, ...presentation }), {
      signal: new AbortController().signal,
      reader: guest,
    });
  const catalogue = await read({});
  const page = await read({ standalone: true });
  expect(page.queryState).toEqual(catalogue.queryState);
  const first = searches[0]!;
  expect(first.facetPreview.keepType).toBe(true);
  expect(searches[1]).toEqual({ ...first, facetPreview: { ...first.facetPreview, keepType: false } });
  expect(first.filter).toEqual({
    and: expect.arrayContaining([
      { type: { in: input.facetValues.type } },
      { statement: { property: 'rezics:assetKind', in: ['model'] } },
      { statement: { property: 'rezics:triangleCount', range: input.ranges['rezics:triangleCount'] } },
    ]),
  });
  expect(first.facetPreview.query.filter).toEqual(first.filter);
  const native = options[0]!;
  expect(native.facets).toContainEqual({ property: 'type', size: 10 });
  const remaining = native.facets.filter(({ property }) => property !== 'type');
  expect(options[1]).toEqual({ ...first.facetPreview.query, facets: remaining });
  expect(page.refinement?.failedRequest).toEqual(remaining);

  embedded = true;
  const preview = await read({ standalone: true });
  expect(preview.refinement?.initial?.status).toBe('preparing');
  expect(preview.refinement?.failedRequest).toEqual(remaining);
  expect(options).toHaveLength(2);
  statement = 'none';
  expect((await read({ standalone: true })).refinement?.failedRequest).toEqual([{ property: 'type', size: 10 }]);

  statement = 'all';
  for (const overrides of [
    { panel: 'editor' as const },
    { kinds: ['rezics:CreativeAsset'] },
    { facetValues: { type: ['rezics:CreativeAsset'] } },
    { facetValues: { type: ['rezics:CreativeAsset', 'schema:Book'] } },
  ]) {
    await read({ standalone: true, ...overrides });
    expect(searches.at(-1)?.facetPreview.keepType).toBe(true);
  }
  delete types['rezics:AssetVersion'];
  await read({ standalone: true });
  expect(searches.at(-1)?.facetPreview.keepType).toBe(true);
});

test('filtered Book windows use applicable facet previews and retain native refusal', async () => {
  const keyword = '01a1a000-0000-7000-8000-000000000821';
  const request: SearchRequestParams = {
    reader: guest.owner,
    query: 'Atlas',
    type: 'schema:Book',
    locale: 'en',
    facetValues: { 'schema:keywords': [keyword] },
    ranges: { 'schema:wordCount': { unit: '1', gte: 90_000 } },
  };
  const searches: (NonNullable<Parameters<KernelClient['subjects']['$search']['post']>[0]> & {
    facetPreview?: { query: Omit<FacetRequest, 'facets'>; properties: string[]; keepType: boolean };
  })[] = [];
  const options: FacetRequest[] = [];
  let standalone = 0;
  let refuse = false;
  let preparing = false;
  let proved = false;
  const reply = (body: FacetRequest) => {
    options.push(body);
    if (refuse) return { status: 403, error: { code: 'forbidden' } };
    if (preparing) return { status: 503, error: { code: 'index_not_ready' } };
    return {
      status: 200,
      data: {
        as_of: discoveryExample.as_of,
        facets: body.facets.map(({ property }) => ({
          property,
          next: null,
          values: property === 'schema:keywords' ? [{ value: keyword, labels: { en: 'Sea stories' } }] : [],
        })),
      },
    };
  };
  const app = createSearchApplication({
    readRelease: async () => bundledRelease,
    requestLanguages: () => ['en'],
    createClient: () =>
      ({
        subjects: {
          $search: {
            async post(body: (typeof searches)[number]) {
              searches.push(body);
              const preview = body.facetPreview;
              const visible = preview?.properties.slice(0, 8) ?? [];
              const facets = (
                preview?.keepType || visible.length === 1 ? visible : visible.filter((p) => p !== 'type')
              ).map((property) => ({ property, size: 10 }));
              return {
                status: 200,
                data: {
                  ...discoveryExample,
                  hits: discoveryExample.hits.filter(({ key }) => key.kind === 'schema:Book'),
                  applicability: { type: 'all', statement: 'all' },
                  next: body.cursor ? null : 'book-cursor',
                  ...(proved ? { bookDisclosureChecked: true } : {}),
                  ...(preview && { facetPreview: reply({ ...preview.query, facets }) }),
                },
              };
            },
          },
          $facets: {
            async post(body: FacetRequest) {
              standalone++;
              return reply(body);
            },
          },
        },
      }) as unknown as KernelClient,
  });
  const context = { signal: new AbortController().signal, reader: guest };
  const first = await app.read(request, context);
  expect(first.discovery).toMatchObject({ status: 'ready', page: { next: 'book-cursor' } });
  expect(first.selectedFacetLabels['schema:keywords']?.[keyword]?.text).toBe('Sea stories');

  const next = await app.read({ ...request, cursor: 'book-cursor' }, context);
  expect(next.discovery).toMatchObject({ status: 'ready', page: { next: null } });
  expect(searches[1]).toEqual({ ...searches[0], cursor: 'book-cursor' });
  expect(options[1]).toEqual(options[0]);

  await app.read({ ...request, facetValues: { ...request.facetValues, type: ['schema:Book'] } }, context);
  const visible = options[2]!.facets;
  expect(visible).toContainEqual({ property: 'type', size: 10 });
  expect(options[0]!.facets).toEqual(visible.filter(({ property }) => property !== 'type'));
  expect(standalone).toBe(0);

  refuse = true;
  const denied = await app.read({ ...request, cursor: 'book-cursor', deferBookFacets: true }, context);
  expect(options).toHaveLength(4);
  expect(standalone).toBe(1);
  expect(denied.recovery).toMatchObject({ status: 'denied' });
  expect(denied.discovery).toBeUndefined();

  proved = true;
  for (const inputs of [request, { ...request, cursor: 'book-cursor' }]) {
    const deferred = await app.read({ ...inputs, deferBookFacets: true }, context);
    expect(options).toHaveLength(4);
    expect(deferred.discovery).toMatchObject({ status: 'ready' });
    expect(deferred.refinement?.deferred).toEqual(options[0]!.facets);
    expect(deferred.refinement?.initial).toBeUndefined();
    expect(applySearchFacetState(deferred, first.refinement?.initial, 'en')).toMatchObject({
      selectedFacetLabels: first.selectedFacetLabels,
      resourceLanguage: first.resourceLanguage,
      refinement: { initial: first.refinement?.initial },
    });
  }
  const document = await app.read(request, context);
  expect(options).toHaveLength(5);
  expect(standalone).toBe(1);
  expect(document.recovery).toMatchObject({ status: 'denied' });

  // A list retry can settle while its independent first page of choices is still preparing.
  refuse = false;
  proved = false;
  preparing = true;
  const pending = await app.read(request, context);
  expect(pending.refinement?.initial?.status).toBe('preparing');
  expect(pending.selectedFacetLabels['schema:keywords']?.[keyword]).toBeUndefined();
  const ready = first.refinement?.initial;
  if (ready?.status !== 'ready') throw new Error('Expected current choices');
  expect(searchFacetRetry(pending, options[0]!.facets, ready, 'en')).toEqual({ initial: ready });
  const choices = ready.page.facets.filter(({ property }) => property === 'schema:keywords');
  const one = { ...ready, page: { ...ready.page, facets: choices } };
  const tag = { property: 'schema:keywords', size: 10 };
  expect(searchFacetRetry(pending, [tag], one, 'en')).toEqual({
    labels: { 'schema:keywords': { [keyword]: first.selectedFacetLabels['schema:keywords']![keyword] } },
  });
  expect(searchFacetRetry(pending, [{ ...tag, cursor: 'later' }], one, 'en')).toBeUndefined();
});

test('the public visual novel release condition advances past an empty checked window without adding Discovery options', async () => {
  const bodies: unknown[] = [];
  const app = createSearchApplication({
    readRelease: async () => bundledRelease,
    requestLanguages: () => ['en'],
    createClient: () =>
      ({
        subjects: {
          $search: {
            async post(body: unknown, options: { headers: Record<string, string> }) {
              expect(options.headers.authorization).toBe('granted-reader');
              bodies.push(body);
              return { status: 200, data: { subjects: [], next: 'later', as_of: discoveryExample.as_of } };
            },
          },
        },
      }) as unknown as KernelClient,
  });
  const condition = { saved: 'visual-novel/releases' };
  const reader = { owner: '["signed-in","granted"]', authorization: 'granted-reader' };
  const input = { query: 'April', locale: 'en', facetValues: {}, condition, reader: reader.owner };
  const context = { signal: new AbortController().signal, reader };
  const first = await app.read(validateSearchInput(input), context);
  expect(first).toMatchObject({ recovery: { status: 'ready' }, result: { subjects: [], next: 'later' } });
  expect(bodies).toEqual([
    {
      filter: condition,
      properties: ['schema:datePublished'],
      text: 'April',
      languages: ['en'],
      limit: 20,
      descriptions: true,
    },
  ]);
  const repeated = await app.read(validateSearchInput({ ...input, cursor: 'later' }), context);
  expect(repeated.recovery?.status).toBe('sparse');
  expect(repeated.result).toBeUndefined();
  // Switching account retires a continuation before dispatch.
  const mixed = await app.read(validateSearchInput({ ...input, cursor: 'later' }), { ...context, reader: guest });
  expect(mixed.recovery?.status).toBe('session');
  expect(bodies).toHaveLength(2);
});

test('a session on a later page retains all restrictions on one mode of one release', () => {
  const plan = { mode: 'local-coop', players: '2', minutes: '30', platform: '018f0000-0000-7000-8000-00a000000009' };
  const type = 'wd:Q20631656';
  const cursor = 'after-zero+matches';
  const address = discoverySearchParams({
    ...searchLoaderDeps({ type }),
    condition: gameSessionCondition(plan),
    cursor,
  });
  const restored = searchLoaderDeps(Object.fromEntries(address));
  expect(readGamePlan(restored)).toEqual(plan);
  expect(discoveryRequest(restored, ['en'])).toMatchObject({
    cursor,
    filter: {
      and: [
        {
          statement: {
            property: 'rezics:gamePlayMode',
            in: ['local-coop'],
            qualifiers: [
              { property: 'schema:minValue', range: { lte: '2' } },
              { property: 'schema:numberOfPlayers', range: { gte: '2' } },
              { property: 'rezics:gameSessionMinutes', range: { lte: '30' } },
              { property: 'schema:gamePlatform', in: [plan.platform] },
            ],
          },
        },
        { type: { in: [type] } },
      ],
    },
  });
});
