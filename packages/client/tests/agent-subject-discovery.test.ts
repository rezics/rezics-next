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
            definition: { properties: ['schema:contentUrl', 'wdt:P4092'], facets: ['wdt:P4092'] },
            properties: {
              'schema:contentUrl': { datatype: 'url', labels: { en: 'Location' } },
              'wdt:P4092': { datatype: 'string', labels: { en: 'Checksum' }, value: { pattern: '^[0-9a-f]{64}$' } },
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
      { id: 'wdt:P4092', filterable: true, cardFact: true },
    ],
  });
  await expect(agent.call('subject_search', { typeId, properties: ['schema:contentUrl'] })).rejects.toThrow(
    'properties[0]',
  );
});
