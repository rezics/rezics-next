import { expect, test } from 'bun:test';
import { DISCOVERY_DOCUMENT_FORMAT, type DiscoveryRegistry } from '../../src/search/discovery.ts';
import {
  discoveryDocumentActions,
  discoveryIndexDefinition,
  hasDiscoveryDocumentFormat,
  validateDiscoveryDocument,
} from '../../src/search/discovery-documents.ts';
import { documentActions } from '../../src/search/document.ts';
import {
  createDiscoveryIndex,
  matchDiscoveryPhysicalTarget,
  observeBookPhysicalTarget,
  readDiscoveryPhysicalIdentity,
  requireDiscoveryIndexFormat,
} from '../../src/search/indices.ts';
import { createOpenSearch, SearchUnavailableError, type OpenSearch } from '../../src/search/opensearch.ts';
import { subjectPartition, type IndexedSubject } from '../../src/search/source.ts';
import { routeOf } from '../../src/route/route.ts';

const id = '018f0000-0000-7000-8000-000000000001';
const kind = 'schema:Person';
const subject: IndexedSubject = {
  id,
  type: kind,
  visibility: 'visible',
  redirect: null,
  securityRevision: 1,
  labels: [{ language: 'en', value: 'Release date' }],
  aliases: [],
  descriptions: [],
  statements: [
    {
      property: 'schema:datePublished',
      value: '+2024-02-29T00:00:00Z',
      facet: { kind: 'time', year: 2024, month: 2, day: 29 },
    },
  ],
};
const registry = {
  entries: [{ owner: 'semantic', kind }],
  key: (value: unknown) => value,
} as unknown as DiscoveryRegistry;
const partition = subjectPartition(id);
const route = routeOf(id)!;
const snapshot = { partition, position: 1n, subjects: [subject] };
const key = { owner: 'semantic' as const, kind, id, route };

test('canonical discovery retains precise calendar facts and rejects a damaged interval', () => {
  const [calendar] = discoveryDocumentActions(registry, { owner: 'semantic', snapshot }, [key]);
  const [expected] = documentActions(snapshot, [id]);
  if (calendar?.op !== 'index' || calendar.document.owner !== 'semantic' || expected?.op !== 'index')
    throw new Error('Expected canonical Subject projections');
  expect(calendar.document.document_format).toBe(DISCOVERY_DOCUMENT_FORMAT);
  expect(calendar.document.facts).toEqual(expected.document.facts);
  expect(calendar.document.facts[0]).toMatchObject({ year: 2024, month: 2, day: 29 });
  expect(calendar.document.facts[0]).toHaveProperty('time_lower');
  expect(calendar.document.facts[0]).toHaveProperty('time_upper');
  validateDiscoveryDocument(registry, calendar.document);
  const damaged = structuredClone(calendar.document);
  const fact = damaged.facts[0];
  if (!fact || !('time_lower' in fact)) throw new Error('Expected an interval-backed date fact');
  fact.time_lower = 'invalid';
  expect(() => validateDiscoveryDocument(registry, damaged)).toThrow('Invalid Subject discovery fact value');
  const mapping = discoveryIndexDefinition();
  expect(mapping.mappings._meta.discovery_document_format).toBe(1);
  expect(mapping.mappings.properties.facts!.properties).toHaveProperty('time_lower', { type: 'keyword' });
  expect(hasDiscoveryDocumentFormat(mapping.mappings)).toBe(true);
  const incomplete = structuredClone(mapping.mappings);
  delete incomplete.properties.credited_names;
  expect(hasDiscoveryDocumentFormat(incomplete)).toBe(false);
});

test('fresh Book checks coalesce only same-phase readers enrolled before native dispatch', async () => {
  const target = { prefix: 'test-', generation: 2, uuid: 'native-uuid', incarnation: 'allocation' };
  const index = 'test-discovery-g2';
  const reached = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let uuid = target.uuid;
  let calls = 0;
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      expect(new URL(request.url).pathname).toBe('/' + index);
      const requestNumber = ++calls;
      const mapping = discoveryIndexDefinition().mappings;
      const body = {
        [index]: {
          settings: { index: { uuid } },
          mappings: { ...mapping, _meta: { ...mapping._meta, incarnation: target.incarnation } },
        },
      };
      if (requestNumber === 1) {
        reached.resolve();
        await release.promise;
      }
      return Response.json(body);
    },
  });
  const search = createOpenSearch(server.url.href);
  const deadline = Date.now() + 2000;
  const check = (phase: 'rank' | 'seal') => observeBookPhysicalTarget(search, target, phase, deadline);
  try {
    const before = Promise.all([check('seal'), check('seal')]);
    await reached.promise;
    expect(calls).toBe(1);
    uuid = 'replacement-uuid';
    const [late, rank] = await Promise.all([check('seal'), check('rank')]);
    expect(calls).toBe(3);
    expect(late.matches).toBe(false);
    expect(rank.matches).toBe(false);
    release.resolve();
    const settled = await before;
    expect(settled).toEqual([
      { matches: true, bytes: expect.any(Number) },
      { matches: true, bytes: expect.any(Number) },
    ]);
    expect(settled[0]!.bytes).toBeGreaterThan(0);
    const stale = await Promise.all([check('seal'), check('seal')]);
    expect(stale.every(({ matches }) => !matches)).toBe(true);
    expect(calls).toBe(4);
  } finally {
    release.resolve();
    server.stop(true);
  }
});

test('a short Book check deadline leaves a later member a fresh observation', async () => {
  const target = { prefix: 'test-', generation: 2, uuid: 'native-uuid', incarnation: 'allocation' };
  const index = 'test-discovery-g2';
  const requests: number[] = [];
  const { mappings } = discoveryIndexDefinition();
  const search: OpenSearch = {
    async request<T>(...[, , , options]: Parameters<OpenSearch['request']>) {
      const budget = options!.timeoutMs!;
      requests.push(budget);
      if (requests.length === 1) {
        await Bun.sleep(budget + 10);
        throw new SearchUnavailableError();
      }
      return {
        status: 200,
        body: {
          [index]: {
            settings: { index: { uuid: target.uuid } },
            mappings: { ...mappings, _meta: { ...mappings._meta, incarnation: target.incarnation } },
          },
        } as T,
      };
    },
    async bulk() {
      throw new Error('A physical identity read never writes');
    },
  };
  const now = Date.now();
  const [early, late] = await Promise.allSettled([
    observeBookPhysicalTarget(search, target, 'seal', now + 200),
    observeBookPhysicalTarget(search, target, 'seal', now + 2000),
  ]);
  expect(early.status).toBe('rejected');
  expect(late).toMatchObject({ status: 'fulfilled', value: { matches: true } });
  expect(requests).toHaveLength(2);
  expect(requests[0]).toBeLessThanOrEqual(200);
  expect(requests[1]).toBeGreaterThan(200);
});

test('new physical discovery generations allocate one complete canonical mapping', async () => {
  let definition: unknown;
  const index = 'test-discovery-g2';
  const search = {
    async request(method: string, _path: string, body?: unknown) {
      if (method === 'PUT') {
        definition = body;
        return { status: 200, body: { acknowledged: true } };
      }
      return { status: 200, body: { [index]: { mappings: (definition as { mappings: unknown }).mappings } } };
    },
  };
  await createDiscoveryIndex(search as never, 'test-', 2, 'incarnation-2');
  if (!definition || typeof definition !== 'object' || !('mappings' in definition))
    throw new Error('Expected a versioned mixed mapping');
  expect(hasDiscoveryDocumentFormat(definition.mappings)).toBe(true);
  expect(definition.mappings).toMatchObject({
    properties: {
      names: { index_options: 'offsets' },
      descriptions: { index_options: 'offsets' },
      search_text: { index_options: 'positions' },
    },
  });
  await expect(requireDiscoveryIndexFormat(search as never, index)).resolves.toBeUndefined();
});

test('canonical Discovery target reads keep every format witness at bounded response size', async () => {
  const target = { prefix: 'test-', generation: 2, uuid: 'native-uuid', incarnation: 'allocation' };
  const index = 'test-discovery-g2';
  const mapping = () => {
    const { mappings } = discoveryIndexDefinition();
    const metadata: Record<string, unknown> = { ...mappings._meta, incarnation: target.incarnation };
    return { ...mappings, _meta: metadata };
  };
  let current = mapping();
  let uuid = target.uuid;
  let bytes = 0;
  let requestBytes = 0;
  let requests = 0;
  const settings = () => ({ index: { uuid, number_of_shards: '1', number_of_replicas: '0' } });
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request) {
      const url = new URL(request.url);
      expect(request.method).toBe('GET');
      expect(url.pathname).toBe('/' + index);
      requests++;
      const fields = new Set(url.searchParams.get('filter_path')?.split(','));
      const mappings = fields.has('*.mappings')
        ? current
        : {
            ...(fields.has('*.mappings._meta') && { _meta: current._meta }),
            properties: Object.fromEntries(
              Object.entries(current.properties).filter(([name]) => fields.has(`*.mappings.properties.${name}`)),
            ),
          };
      const result = JSON.stringify({ [index]: { settings: settings(), mappings } });
      bytes = Buffer.byteLength(result);
      requestBytes = Buffer.byteLength(url.pathname + url.search);
      return new Response(result, { headers: { 'content-type': 'application/json' } });
    },
  });
  try {
    const search = createOpenSearch(server.url.href);
    const qualify = () => matchDiscoveryPhysicalTarget(search, target, 'canonical');
    expect(await qualify()).toMatchObject({ uuid: target.uuid, incarnation: target.incarnation });
    const reference = { bytes, requestBytes };
    await search.request('GET', '/' + index, undefined, {
      query: { filter_path: '*.settings.index.uuid,*.mappings,error,status' },
    });
    expect(reference.bytes + reference.requestBytes).toBeLessThan(bytes + requestBytes);
    for (let width = 0; width < 64; width++) current.properties[`extra_${width}`] = { type: 'keyword' };
    expect(await qualify()).toMatchObject({ uuid: target.uuid, incarnation: target.incarnation });
    expect({ bytes, requestBytes }).toEqual(reference);

    expect(
      await readDiscoveryPhysicalIdentity(search, index, undefined, {
        requireDiscoveryFormat: true,
        lexical: true,
        servingCopies: true,
      }),
    ).toMatchObject({ oneServingCopy: true, searchTextMapping: current.properties.search_text });

    const damagedFormats: ((mappings: ReturnType<typeof mapping>) => void)[] = [
      ({ _meta }) => {
        _meta.comparator = 'unknown';
      },
      ({ properties }) => {
        delete properties.match_atoms;
      },
      ({ properties }) => {
        const fields = properties.facts!.properties as Record<string, unknown>;
        delete fields.time_lower;
      },
      ({ properties }) => {
        delete properties.credited_names;
      },
      ({ properties }) => {
        delete properties.credit_search_complete;
      },
    ];
    for (const damage of damagedFormats) {
      current = mapping();
      damage(current);
      expect(hasDiscoveryDocumentFormat(current)).toBe(false);
      expect(await qualify()).toBeNull();
    }
    current = mapping();
    delete current.properties.match_atoms;
    delete current._meta.match_atom_format;
    expect(hasDiscoveryDocumentFormat(current)).toBe(true);
    expect(await qualify()).toMatchObject({ uuid: target.uuid, incarnation: target.incarnation });
    current = mapping();
    uuid = 'replaced-native-uuid';
    expect(await qualify()).toBeNull();
    expect(requests).toBe(11);
  } finally {
    server.stop(true);
  }
});
