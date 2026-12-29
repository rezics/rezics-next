import { expect, test } from 'bun:test';
import { rezicsAgent } from '../src/agent/index.ts';

const origin = 'https://kernel.test';
const tag = '0193cb00-0001-7000-8000-000000000001';
const part = '0193cb00-0001-7000-8000-000000000002';
const filter = {
  and: [
    { type: { in: ['rezics:SoftwareComponent'] } },
    { statement: { property: 'schema:keywords', in: [tag] } },
    {
      statement: {
        property: 'rezics:softwarePart',
        in: [part],
        qualifiers: [{ property: 'rezics:versionConstraint', in: ['>=1.4'] }],
      },
    },
  ],
};

test('an unknown tag is selectable after continuing a scoped facet query with its full predicate', async () => {
  const property = 'schema:keywords';
  const type = { type: { in: ['rezics:CreativeAsset'] } };
  const collection = { collection: { id: part } };
  const asset = Bun.randomUUIDv7();
  const value = { value: tag, labels: { en: 'Motion' } };
  const cursor = 'next/+?=';
  const as_of = '2026-01-01T00:00:00Z';
  const requests: Request[] = [];
  const agent = rezicsAgent({
    origin,
    topics: ['subjects'],
    fetch: (async (input, init) => {
      requests.push(new Request(input, init));
      if (requests.length === 3)
        return Response.json({ subjects: [{ id: asset, type: 'rezics:CreativeAsset' }], next: null });
      if (requests.length === 4)
        return Response.json(
          {
            type: 'https://rezics.com/problems/search_restart_required',
            code: 'search_restart_required',
            status: 409,
            title: 'Search Restart Required',
            retryable: false,
            request_id: 'expired',
            effect_status: 'not_applicable',
          },
          { status: 409, headers: { 'content-type': 'application/problem+json' } },
        );
      const first = requests.length === 1;
      return Response.json({
        as_of,
        facets: [
          {
            property,
            values: first ? [{ value: Bun.randomUUIDv7(), labels: { en: 'Other' } }] : [value],
            next: first ? cursor : null,
          },
        ],
      });
    }) as typeof fetch,
  });
  const query = { filter: { and: [collection, type] }, text: 'wheel', language: 'en', propertyId: property, limit: 1 };
  const first = (await agent.call('subject_facets', query)) as { nextCursor: string };
  expect(first.nextCursor).toBe(cursor);
  const second = (await agent.call('subject_facets', { ...query, cursor: first.nextCursor })) as {
    values: { value: string }[];
  };
  expect(second).toEqual({ propertyId: property, values: [value], asOf: as_of, nextCursor: null });
  const selection = { and: [collection, type, { statement: { property, in: [second.values[0]!.value] } }] };
  expect(await agent.call('subject_search', { text: 'wheel', filter: selection })).toMatchObject({
    items: [{ id: asset }],
  });
  expect(await requests[1]!.json()).toEqual({
    text: 'wheel',
    languages: ['en'],
    filter: type,
    conditions: type,
    scope: { kind: 'collection', id: part },
    facets: [{ property, size: 1, cursor }],
  });
  expect(await requests[2]!.json()).toMatchObject({ filter: selection });
  await expect(agent.call('subject_facets', { ...query, cursor })).rejects.toThrow('Restart the same query');
  await expect(
    agent.call('subject_facets', { ...query, filter: { or: [type, { realm: { id: part } }] } }),
  ).rejects.toThrow();
  expect(requests).toHaveLength(4);
});

test('a filter-only search keeps qualifiers, requested facts and empty page continuation without widening a refusal', async () => {
  const requests: Request[] = [];
  const facts = { 'schema:keywords': [{ kind: 'item', id: tag, labels: { en: 'Motion' } }] };
  const freshness = { caught_up: false };
  const agent = rezicsAgent({
    origin,
    topics: ['subjects'],
    fetch: (async (input, init) => {
      requests.push(new Request(input, init));
      return Response.json(
        requests.length === 1
          ? { subjects: [], next: 'more', freshness }
          : {
              subjects: [{ id: part, type: 'rezics:SoftwareComponent', labels: { en: 'Wheel' }, facts }],
              next: null,
              freshness,
            },
      );
    }) as typeof fetch,
  });
  const query = { filter, properties: ['schema:keywords'], spoilerThreshold: 0, limit: 3, language: 'zh-Hans' };
  expect(await agent.call('subject_search', query)).toMatchObject({ items: [], nextCursor: 'more', freshness });
  expect(await agent.call('subject_search', { ...query, cursor: 'more' })).toMatchObject({
    items: [{ facts }],
    nextCursor: null,
  });
  const body = {
    filter,
    properties: query.properties,
    spoilerThreshold: 0,
    languages: ['zh-Hans'],
    limit: 3,
    descriptions: true,
    emptyRecovery: false,
  };
  expect(await requests[0]!.json()).toEqual(body);
  expect(await requests[1]!.json()).toEqual({ ...body, cursor: 'more' });
  for (const extra of [
    { filter: { and: [...filter.and, { unexpected: true }] } },
    { filter: { and: [...filter.and, { not: { owner: { presence: true } } }] } },
    { filter, typeId: 'schema:Book' },
  ])
    await expect(agent.call('subject_search', { text: 'Wheel', ...extra })).rejects.toThrow();
  expect(requests).toHaveLength(2);
});

test('each Subject workflow names installed operations and discovery links only host-enabled tools', async () => {
  const contract = await Bun.file(new URL('../../../contracts/openapi.json', import.meta.url)).json();
  const ids = new Set(
    Object.values(contract.paths as Record<string, Record<string, { operationId?: string }>>).flatMap((path) =>
      Object.values(path).map((method) => method.operationId),
    ),
  );
  const all = rezicsAgent({ origin, topics: ['subjects'], token: 'test', accountId: tag, access: 'publish' });
  for (const tool of all.tools) {
    if (tool.name === 'rezics_capabilities') continue;
    const entry = (await all.call('rezics_capabilities', { tool: tool.name })) as { operations: string[] };
    expect(entry.operations.length, tool.name).toBeGreaterThan(0);
    for (const op of entry.operations) expect(ids.has(op), tool.name + ' / ' + op).toBe(true);
  }

  const read = rezicsAgent({
    origin,
    topics: ['api', 'subjects'],
    fetch: (async () =>
      Response.json({
        paths: {
          '/v1/subjects/{id}/links': { get: { operationId: 'subject.links' } },
          '/v1/subjects': { post: { operationId: 'subject.create' } },
        },
      })) as typeof fetch,
  });
  const page = (await read.call('rezics_operations', { query: 'subject' })) as {
    items: { operationId: string; tools?: string[] }[];
  };
  expect(page.items.find((op) => op.operationId === 'subject.links')?.tools).toEqual(['subject_links', 'package_plan']);
  expect(page.items.find((op) => op.operationId === 'subject.create')?.tools).toBeUndefined();
  expect(await read.call('rezics_operations', { query: 'subject', linked: false, limit: 1 })).toMatchObject({
    items: [{ operationId: 'subject.create' }],
    nextOffset: null,
  });
  expect(await read.call('rezics_operations', { query: 'subject', linked: true, limit: 1 })).toMatchObject({
    items: [{ operationId: 'subject.links' }],
    nextOffset: null,
  });
  await expect(read.call('subject_create', {})).rejects.toThrow('disabled');

  const attribution = rezicsAgent({
    origin,
    topics: ['api', 'conversations'],
    fetch: (async () =>
      Response.json({
        paths: {
          '/v1/subjects:search': { post: { operationId: 'subject.search' } },
          '/v1/subjects/{id}/relations': { get: { operationId: 'subject.relations' } },
        },
      })) as typeof fetch,
  });
  expect(await attribution.call('rezics_operations', { query: 'subject.', linked: true })).toMatchObject({
    items: [
      { operationId: 'subject.relations', tools: ['conversation_inspect'] },
      { operationId: 'subject.search', tools: ['conversation_resolve'] },
    ],
  });
});

test('a URL can be inspected but cannot be requested as a search card fact', async () => {
  const typeId = 'schema:MediaObject';
  const agent = rezicsAgent({
    origin,
    topics: ['subjects'],
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      return request.method === 'GET'
        ? Response.json({
            typeId,
            definition: {
              properties: ['schema:contentUrl', 'wdt:P4092', 'schema:datePublished'],
              facets: ['wdt:P4092', 'schema:datePublished'],
            },
            properties: {
              'schema:contentUrl': { datatype: 'url', labels: { en: 'Location' } },
              'wdt:P4092': { datatype: 'string', labels: { en: 'Checksum' }, value: { pattern: '^[0-9a-f]{64}$' } },
              'schema:datePublished': { datatype: 'time', labels: { en: 'Publication date' } },
            },
          })
        : Response.json(
            {
              type: 'https://rezics.com/problems/unsupported_query',
              title: 'Unsupported Query',
              status: 422,
              code: 'unsupported_query',
              request_id: 'card',
              retryable: false,
              effect_status: 'not_applicable',
              errors: [{ pointer: '/properties/0', code: 'unsupported' }],
            },
            { status: 422, headers: { 'content-type': 'application/problem+json' } },
          );
    }) as typeof fetch,
  });
  expect(await agent.call('subject_describe', { typeId })).toMatchObject({
    properties: [
      { id: 'schema:contentUrl', filterable: false, cardFact: false },
      { id: 'wdt:P4092', filterable: true, filterOperator: 'in', cardFact: true },
      { id: 'schema:datePublished', filterable: true, filterOperator: 'range', cardFact: true },
    ],
  });
  await expect(agent.call('subject_search', { typeId, properties: ['schema:contentUrl'] })).rejects.toThrow(
    'properties[0]',
  );
});
