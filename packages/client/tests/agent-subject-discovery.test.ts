import { expect, setSystemTime, test } from 'bun:test';
import { PROBLEMS, PROBLEM_TYPE_BASE } from '@rezics/operations/problem';
import { AgentError, rezicsAgent, type RezicsAgentOptions } from '../src/agent/index.ts';
import { json } from './recording-client.ts';
import { agentToken } from './agent-token.ts';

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
  expect(requests[1]!.headers.has('Search-Visit')).toBeFalse();
  expect(requests[2]!.headers.get('Search-Visit')).toMatch(/^[0-9a-f]{64}$/);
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
  expect(requests[1]!.headers.has('Search-Visit')).toBeFalse();
  for (const extra of [
    { filter: { and: [...filter.and, { unexpected: true }] } },
    { filter: { and: [...filter.and, { not: { owner: { presence: true } } }] } },
    { filter, typeId: 'schema:Book' },
  ])
    await expect(agent.call('subject_search', { text: 'Wheel', ...extra })).rejects.toThrow();
  expect(requests).toHaveLength(2);
});

const collectionQuery = { filter: { collection: { id: part } }, language: 'en', sort: 'name', limit: 20 };

function refusal(code: 'index_not_ready' | 'not_found' | 'unsupported_query', headers: Record<string, string> = {}) {
  return json(
    PROBLEMS[code].status,
    {
      ...PROBLEMS[code],
      code,
      type: PROBLEM_TYPE_BASE + code,
      effect_status: 'not_applicable',
      request_id: 'search',
    },
    headers,
  );
}

function preparing(delay = '0', marker = 'visitor', cache = 'private, no-store') {
  return refusal('index_not_ready', { 'search-preparation': marker, 'cache-control': cache, 'retry-after': delay });
}

function collectionHost(replies: (Response | null)[], options: RezicsAgentOptions = {}) {
  const sent: Request[] = [];
  const agent = rezicsAgent({
    origin,
    topics: ['subjects'],
    ...options,
    fetch: (async (input, init) => {
      sent.push(new Request(input, init));
      const reply = replies.shift();
      if (!reply) throw new Error('Lost response');
      return reply;
    }) as typeof fetch,
  });
  const read = (extra: object = {}) => agent.call('subject_search', { ...collectionQuery, ...extra });
  return { sent, read };
}

test('identical Collection openings retain separate visits through preparation and the exact next window', async () => {
  const { sent, read } = collectionHost([
    preparing(),
    preparing(),
    json(200, { subjects: [], next: 'native' }),
    preparing(),
    json(200, { subjects: [{ id: tag }], next: null }),
    refusal('not_found'),
  ]);
  const first = (await read()) as { cursor: string };
  const other = (await read()) as { cursor: string };
  expect(first).toMatchObject({ preparing: true, mode: 'visitor', retryAfterSeconds: 0 });
  expect(first.cursor).not.toBe(other.cursor);
  const a = sent[0]!.headers.get('Search-Visit')!;
  const b = sent[1]!.headers.get('Search-Visit')!;
  expect(a).toMatch(/^[0-9a-f]{64}$/);
  expect(b).not.toBe(a);
  expect(JSON.stringify(first)).not.toContain(a);
  const account = collectionHost([], { accountId: tag, token: agentToken(tag) });
  await expect(account.read({ cursor: first.cursor })).rejects.toThrow('Restart');
  expect(account.sent).toHaveLength(0);
  for (const change of [
    { limit: 1 },
    { sort: 'rating' },
    { filter: { collection: { id: tag } } },
    { cursor: 'native' },
  ])
    await expect(read({ cursor: first.cursor, ...change })).rejects.toThrow('Restart');
  const page = (await read({ cursor: first.cursor })) as { nextCursor: string };
  expect(page.nextCursor).not.toBe('native');
  expect(page.nextCursor).not.toBe(first.cursor);
  await expect(read({ cursor: first.cursor })).rejects.toThrow('Restart');
  const next = { cursor: page.nextCursor };
  expect(await read(next)).toEqual({ ...next, preparing: true, mode: 'visitor', retryAfterSeconds: 0 });
  expect(await read(next)).toMatchObject({ items: [{ id: tag }], nextCursor: null });
  await expect(read(next)).rejects.toThrow('Restart');
  await expect(read({ cursor: other.cursor })).rejects.toThrow('not_found');
  await expect(read({ cursor: other.cursor })).rejects.toThrow('Restart');
  expect(sent.map((request) => request.headers.get('Search-Visit'))).toEqual([a, b, a, a, a, b]);
  const opening = {
    filter: collectionQuery.filter,
    languages: ['en'],
    sort: 'name',
    limit: 20,
    descriptions: true,
    emptyRecovery: false,
  };
  const continued = { ...opening, cursor: 'native' };
  expect(await Promise.all(sent.map((request) => request.json()))).toEqual([
    opening,
    opening,
    opening,
    continued,
    continued,
    opening,
  ]);
});

test('a lost or unmarked reply permits only a manual retry of the same visit and minimum waits survive rotation', async () => {
  const tokens = Array.from({ length: 6 }, (_, n) => agentToken(tag, undefined, String(n)));
  let credentials = 0;
  const { sent, read } = collectionHost(
    [
      null,
      refusal('index_not_ready'),
      preparing('0', 'visitor', 'public, no-store'),
      preparing('2'),
      preparing('1', 'collection'),
      preparing('1', 'collection'),
    ],
    { accountId: tag, token: async () => tokens[credentials++]! },
  );
  const now = Date.now();
  setSystemTime(new Date(now));
  try {
    let cursor: string | undefined;
    for (const code of ['transport', 'index_not_ready', 'index_not_ready']) {
      const error = await read(cursor ? { cursor } : {}).catch((error) => error);
      expect(error).toBeInstanceOf(AgentError);
      const details = JSON.parse(JSON.stringify(error));
      expect(details).toMatchObject({ code, next: 'retry_same_request', retryCursor: expect.any(String) });
      if (cursor) expect(details.retryCursor).toBe(cursor);
      cursor = details.retryCursor;
    }
    expect(await read({ cursor })).toMatchObject({ preparing: true, mode: 'visitor', retryAfterSeconds: 2, cursor });
    setSystemTime(new Date(now + 1000));
    await expect(read({ cursor })).rejects.toThrow('Wait');
    setSystemTime(new Date(now + 3000));
    await expect(read({ cursor })).rejects.toThrow('Restart');
    expect(sent.map((r) => r.headers.get('authorization'))).toEqual(
      tokens.slice(0, 5).map((token) => 'Bearer ' + token),
    );
    expect(new Set(sent.map((r) => r.headers.get('Search-Visit'))).size).toBe(1);
    const owner = (await read()) as { cursor: string };
    expect(owner).toMatchObject({ preparing: true, mode: 'owner', retryAfterSeconds: 1 });
    setSystemTime(new Date(now + 304000));
    await expect(read({ cursor: owner.cursor })).rejects.toThrow('Restart');
    expect(sent).toHaveLength(6);
  } finally {
    setSystemTime();
  }
});

test('a pending position retains the submitted properties and rejects an overlapping retry', async () => {
  const waiting = Promise.withResolvers<void>();
  const release = Promise.withResolvers<string>();
  let calls = 0;
  const { sent, read } = collectionHost(
    [json(200, { subjects: [{ id: tag }], next: 'after' }), json(200, { subjects: [], next: null })],
    {
      accountId: tag,
      token: async () => {
        if (++calls !== 2) return agentToken(tag);
        waiting.resolve();
        return release.promise;
      },
    },
  );
  const properties = ['schema:keywords'];
  const opening = read({ properties });
  properties[0] = 'schema:datePublished';
  const { nextCursor: cursor } = (await opening) as { nextCursor: string };
  expect(await sent[0]!.json()).toMatchObject({ properties: ['schema:keywords'] });
  await expect(read({ properties, cursor })).rejects.toThrow('Restart');
  const same = { properties: ['schema:keywords'], cursor };
  const pending = read(same);
  await waiting.promise;
  try {
    await expect(read(same)).rejects.toThrow('already being read');
    expect(calls).toBe(2);
  } finally {
    release.resolve(agentToken(tag, undefined, 'refreshed'));
  }
  expect(await pending).toMatchObject({ nextCursor: null });
  expect(await sent[1]!.json()).toMatchObject({ cursor: 'after', properties: ['schema:keywords'] });
});

test('a single-call host retains native direct paging and directs ordered visits to a persistent host', async () => {
  const { sent, read } = collectionHost(
    [
      json(200, { subjects: [], next: 'direct' }),
      json(200, { subjects: [], next: null }),
      refusal('unsupported_query'),
    ],
    { dispatcherLifetime: 'call' },
  );
  expect(await read()).toMatchObject({ nextCursor: 'direct' });
  expect(await read({ cursor: 'direct' })).toMatchObject({ nextCursor: null });
  expect(await sent[1]!.json()).toMatchObject({ cursor: 'direct' });
  await expect(read()).rejects.toThrow('MCP');
  expect(sent).toHaveLength(3);
  expect(sent.every((request) => !request.headers.has('Search-Visit'))).toBeTrue();
  const unbound = collectionHost([refusal('unsupported_query')], { token: async () => 'test-only' });
  await expect(unbound.read()).rejects.toThrow('fixed reader');
  expect(unbound.sent[0]!.headers.has('Search-Visit')).toBeFalse();
});

test('each Subject workflow names installed operations and discovery links only host-enabled tools', async () => {
  const contract = await Bun.file(new URL('../../../contracts/openapi.json', import.meta.url)).json();
  const ids = new Set(
    Object.values(contract.paths as Record<string, Record<string, { operationId?: string }>>).flatMap((path) =>
      Object.values(path).map((method) => method.operationId),
    ),
  );
  const all = rezicsAgent({
    origin,
    topics: ['subjects'],
    token: agentToken(tag),
    accountId: tag,
    access: 'publish',
    allowDiscard: true,
  });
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
  expect(page.items.find((op) => op.operationId === 'subject.links')?.tools).toEqual([
    'subject_links',
    'package_plan',
    'subject_editions',
  ]);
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

test('Book discovery supplies ready-to-use band conditions without adding an advanced Search projection', async () => {
  const typeId = 'schema:Book';
  const propertyId = 'rezics:characterCount';
  const queries: unknown[] = [];
  const agent = rezicsAgent({
    origin,
    topics: ['subjects'],
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      if (request.method === 'GET')
        return Response.json({
          typeId,
          definition: { properties: [propertyId], facets: [propertyId] },
          properties: { [propertyId]: { datatype: 'quantity', units: ['1'], labels: { en: 'Characters' } } },
        });
      queries.push(await request.json());
      return Response.json({ subjects: [], next: queries.length === 1 ? 'later' : null });
    }) as typeof fetch,
  });
  const described = (await agent.call('subject_describe', { typeId, propertyId })) as {
    properties: [{ characterBands: { band: string; condition: unknown }[] }];
  };
  const choices = described.properties[0].characterBands;
  const or = ['100k-200k', '1m-plus'].map((key) => choices.find(({ band }) => band === key)!.condition);
  expect(or).toEqual([
    { statement: { property: propertyId, range: { type: 'quantity', unit: '1', gte: '100000', lte: '199999' } } },
    { statement: { property: propertyId, range: { type: 'quantity', unit: '1', gte: '1000000' } } },
  ]);
  const selection = { filter: { and: [{ type: { in: [typeId] } }, { or }] } };
  const first = (await agent.call('subject_search', selection)) as { nextCursor: string };
  await agent.call('subject_search', { ...selection, cursor: first.nextCursor });
  const body = { ...selection, languages: ['en'], descriptions: true, emptyRecovery: false, limit: 10 };
  expect(queries).toEqual([body, { ...body, cursor: 'later' }]);
});

test('the agent distinguishes represented games from the single application of an upstream release', async () => {
  const describe = (typeId: string, propertyId: string, target: string) => {
    const agent = rezicsAgent({
      origin,
      topics: ['subjects'],
      fetch: (async () =>
        Response.json({
          typeId,
          definition: { properties: [propertyId] },
          properties: {
            [propertyId]: {
              datatype: 'wikibase-item',
              labels: { en: 'Release of' },
              targets: [target],
              multivalued: false,
              relation: { group: 'derivation' },
            },
          },
        })) as typeof fetch,
    });
    return agent.call('subject_describe', { typeId, propertyId });
  };
  expect(await describe('rezics:SoftwareRelease', 'rezics:releaseOfSoftware', 'schema:SoftwareApplication')).toMatchObject({
    role: { kind: 'release', application: { direction: 'forward' } },
    properties: [{ relation: true, multivalued: false, slot: { kind: 'property' } }],
  });
  expect(await describe('wd:Q20631656', 'schema:exampleOfWork', 'schema:CreativeWork')).toMatchObject({
    role: { kind: 'release', works: { direction: 'forward' } },
    properties: [
      { relation: true, multivalued: true, slot: { kind: 'target' }, targets: ['schema:VideoGame', 'wd:Q209163'] },
    ],
  });
});
