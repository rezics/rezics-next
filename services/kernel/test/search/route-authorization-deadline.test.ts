import { expect, test } from 'bun:test';
import type { Pool, PoolClient } from 'pg';
import { createApp } from '../../src/http/app.ts';
import { ProblemError } from '../../src/http/problem-error.ts';
import type { Access } from '../../src/request/access.ts';
import { searchRoutes } from '../../src/search/http/routes.ts';
import type { SearchService } from '../../src/search/service-scope.ts';
import type { DiscoveryPage } from '../../src/search/discovery.ts';
import { isBookViewRequest } from '../../src/search/discovery-request.ts';
import { authoritativeTimeValue, type AuthoritativeTime } from '../../src/command/command.ts';
import { routeOf } from '../../src/route/route.ts';
import { issueBookDetailAdmission } from '../../src/http/book-detail-admission.ts';
import { BOOK_DETAIL_ADMISSION_HEADER } from '../../src/http/headers.ts';
import type { FacetRequest } from '../../src/search/facets.ts';

function fixture(options: { allowed?: boolean; lateCheckout?: boolean; stalledCheck?: boolean } = {}) {
  let checkouts = 0;
  let checks = 0;
  let serviceCalls = 0;
  let released = 0;
  let finishCheckout: (() => void) | undefined;
  let finishCheck: (() => void) | undefined;
  const client = () =>
    ({
      async query(input: string | { text: string; rowMode?: 'array' }) {
        const sql = typeof input === 'string' ? input : input.text;
        const at = new Date().toISOString();
        return {
          rows: !sql.includes('exposure_opening')
            ? []
            : typeof input !== 'string' && input.rowMode === 'array'
              ? [[at, 't']]
              : [{ open: true, at }],
        };
      },
      release() {
        released++;
      },
    }) as unknown as PoolClient;
  const pool = {
    options: {},
    connect() {
      checkouts++;
      if (options.lateCheckout && checkouts === 2)
        return new Promise<PoolClient>((resolve) => (finishCheckout = () => resolve(client())));
      return Promise.resolve(client());
    },
    async query() {
      throw new Error('Unexpected pool query');
    },
  } as unknown as Pool;
  const access: Access = {
    async authenticate() {
      throw new Error('Unexpected authentication');
    },
    async authorize() {
      checks++;
      if (options.stalledCheck) return new Promise<boolean>((resolve) => (finishCheck = () => resolve(false)));
      return options.allowed ?? true;
    },
  };
  const search = {
    async facets() {
      serviceCalls++;
      throw new ProblemError('index_not_ready');
    },
  } as unknown as SearchService;
  const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32)]]) };
  const app = searchRoutes(createApp({ pool, access, tokens, requestDeadlineMs: 100 }), {
    pool,
    access,
    tokens,
    routeKey: new Uint8Array(32),
    issueBookDetailAdmission,
    search,
  });
  app.compile();
  async function request() {
    const response = await app.handle(
      new Request('http://kernel.test/v1/subjects:facets', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ facets: [{ property: 'schema:author' }] }),
      }),
    );
    return { status: response.status, body: (await response.json()) as { code: string } };
  }
  return {
    request,
    get checks() {
      return checks;
    },
    get serviceCalls() {
      return serviceCalls;
    },
    get released() {
      return released;
    },
    finishCheckout: () => finishCheckout?.(),
    finishCheck: () => finishCheck?.(),
  };
}

test('a late authorization checkout expires, then releases without scheduling check or Search work', async () => {
  const route = fixture({ lateCheckout: true });
  const result = await route.request();
  expect(result).toEqual({ status: 503, body: expect.objectContaining({ code: 'deadline_exceeded' }) });
  route.finishCheckout();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect([route.checks, route.serviceCalls, route.released]).toEqual([0, 0, 2]);
});

test('an expired current check remains deadline_exceeded; current true and false grants keep their decisions', async () => {
  const stalled = fixture({ stalledCheck: true });
  expect(await stalled.request()).toMatchObject({ status: 503, body: { code: 'deadline_exceeded' } });
  stalled.finishCheck();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect([stalled.checks, stalled.serviceCalls]).toEqual([1, 0]);

  const allowed = fixture({ allowed: true });
  expect(await allowed.request()).toMatchObject({ status: 503, body: { code: 'index_not_ready' } });
  expect([allowed.checks, allowed.serviceCalls]).toEqual([1, 1]);

  const denied = fixture({ allowed: false });
  expect(await denied.request()).toMatchObject({ status: 403, body: { code: 'forbidden' } });
  expect([denied.checks, denied.serviceCalls]).toEqual([1, 0]);
});

test('a mounted Search facet preview opens the current facet gate after Search and preserves its disposition', async () => {
  const at = '2026-12-03T00:00:00.000Z';
  const languages = ['es', 'en'];
  const trace: string[] = [];
  let advancedOpen = true;
  let next: string | null = null;
  let applicability: NonNullable<DiscoveryPage['applicability']> = { type: 'none', statement: 'partial' };
  let fail = false;
  const pool = {
    options: {},
    async connect() {
      return {
        async query(input: string | { text: string; values?: unknown[] }) {
          const sql = typeof input === 'string' ? input : input.text;
          if (!sql.includes('access.exposure_opening') || typeof input === 'string') return { rows: [] };
          const advanced = input.values?.includes('search_advanced') === true;
          trace.push(advanced ? 'facet gate' : 'search gate');
          return { rows: [[at, !advanced || advancedOpen ? 't' : 'f']] };
        },
        release() {},
      };
    },
  } as unknown as Pool;
  const access: Access = {
    async authenticate() {
      throw new Error('Unexpected authentication');
    },
    async authorize() {
      return true;
    },
  };
  const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32)]]) };
  const app = searchRoutes(createApp({ pool, access, tokens, requestDeadlineMs: 1_000 }), {
    pool,
    access,
    tokens,
    routeKey: new Uint8Array(32),
    issueBookDetailAdmission,
    async discovery(_principal, request) {
      expect(request).not.toHaveProperty('facetPreview');
      trace.push('search');
      return { hits: [], kinds: { values: [], next: null }, as_of: at, next, applicability };
    },
    search: {
      async facets(principal: string, request: FacetRequest) {
        expect(principal).toBe('anonymous');
        expect(request).toEqual({ text: 'Atlas', languages, facets: [{ property: 'schema:inLanguage', size: 10 }] });
        trace.push('facets');
        if (fail) throw new ProblemError('index_not_ready', { headers: { 'retry-after': '3' } });
        return { facets: [{ property: 'schema:inLanguage', values: [], next: null }], as_of: at };
      },
    } as unknown as SearchService,
  });
  app.compile();
  async function request(cursor?: string) {
    const response = await app.handle(
      new Request('http://kernel.test/v1/subjects:search', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          representation: 'discovery-v1',
          text: 'Atlas',
          languages,
          cursor,
          emptyRecovery: false,
          facetPreview: {
            query: { text: 'Atlas', languages },
            properties: ['schema:inLanguage', 'type'],
            keepType: true,
          },
        }),
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    return response.json();
  }

  expect(await request()).toMatchObject({
    hits: [],
    next: null,
    facetPreview: {
      status: 200,
      data: { facets: [{ property: 'schema:inLanguage', values: [], next: null }], as_of: at },
    },
  });
  expect(trace.splice(0)).toEqual(['search gate', 'search', 'facet gate', 'facets']);

  advancedOpen = false;
  expect(await request()).toMatchObject({
    hits: [],
    next: null,
    facetPreview: {
      status: 403,
      error: { code: 'platform_closed', status: 403, effect_status: 'not_applicable' },
    },
  });
  expect(trace.splice(0)).toEqual(['search gate', 'search', 'facet gate']);

  advancedOpen = true;
  fail = true;
  expect(await request()).toMatchObject({
    hits: [],
    next: null,
    facetPreview: {
      status: 503,
      error: { code: 'index_not_ready', status: 503 },
      retryAfter: '3',
    },
  });
  expect(trace.splice(0)).toEqual(['search gate', 'search', 'facet gate', 'facets']);

  expect(await request('retained')).not.toHaveProperty('facetPreview');
  next = 'retained';
  expect(await request()).not.toHaveProperty('facetPreview');
  next = null;
  applicability = { type: 'none', statement: 'unknown' };
  expect(await request()).not.toHaveProperty('facetPreview');
  expect(trace).toEqual(['search gate', 'search', 'search gate', 'search', 'search gate', 'search']);
});

test('the mounted anonymous Book result closes both gates and current subject access after projection', async () => {
  const at = '2026-12-03T00:00:00.000Z';
  const projectedAt = '2026-12-03T00:00:00.010Z';
  let current = at;
  const clock = () => new Date(current);
  const groups = ['search', 'search_advanced'];
  const trace: string[] = [];
  const openingGateReads: string[] = [];
  const finalGateReads: string[] = [];
  let openingClosed: string | undefined;
  let revoke: string | undefined;
  let completeNativeClose = true;
  let next: string | null = 'retained';
  let hits: DiscoveryPage['hits'] = [];
  let restart = false;
  let observedTime: AuthoritativeTime | undefined;
  const startedSuggestions = Promise.withResolvers<void>();
  const releaseSuggestions = Promise.withResolvers<void>();
  const prefixes: string[] = [];
  const finalClient = {
    async query(input: string | { text: string; values?: unknown[] }) {
      const sql = typeof input === 'string' ? input : input.text;
      const observesTime = sql.includes('transaction_timestamp()');
      if (sql.includes('core.partition') && sql.includes('FROM access.exposure_opening')) {
        finalGateReads.push(observesTime ? 'time, partition and openings' : 'partition and openings');
        expect(typeof input === 'string' ? undefined : input.values).toContain(projectedAt);
        trace.push('current gates');
        const opened = '{' + groups.filter((group) => group !== revoke).join(',') + '}';
        return { rows: [observesTime ? [projectedAt, 'active', null, opened] : ['active', null, opened]] };
      }
      if (observesTime) {
        finalGateReads.push('time');
        return { rows: [{ at: projectedAt }] };
      }
      throw new Error('Unexpected final query');
    },
  } as PoolClient;
  const pool = {
    options: {},
    async connect() {
      return {
        async query(input: string | { text: string }) {
          const sql = typeof input === 'string' ? input : input.text;
          if (sql.includes('unnest') && sql.includes('FROM access.exposure_opening')) {
            openingGateReads.push('both');
            return { rows: [[openingClosed === undefined ? 't' : 'f']] };
          }
          if (sql.includes('FROM access.exposure_opening')) {
            openingGateReads.push('single');
            return { rows: [[at, openingClosed !== 'search' ? 't' : 'f']] };
          }
          throw new Error('Unexpected opening client query');
        },
        release() {},
      };
    },
  } as unknown as Pool;
  const access: Access = {
    async authenticate() {
      throw new Error('Unexpected authentication');
    },
    async authorize(client, actor, action, _resource, _evidence, time) {
      expect(actor).toEqual({ kind: 'anonymous' });
      expect(action).toBe('subject:read');
      trace.push(client === finalClient ? 'current subject' : 'opening subject');
      if (client !== finalClient) return true;
      expect(authoritativeTimeValue(time!)).toBe(projectedAt);
      observedTime = time;
      return revoke !== 'subject:read';
    },
  };
  const tokens = { current: 1, keys: new Map([[1, new Uint8Array(32)]]) };
  const app = searchRoutes(createApp({ pool, access, tokens, clock, requestDeadlineMs: 1_000 }), {
    pool,
    access,
    tokens,
    routeKey: new Uint8Array(32),
    issueBookDetailAdmission,
    clock,
    search: {
      async suggest(prefix: string) {
        prefixes.push(prefix);
        trace.push('suggest');
        if (prefixes.length === 2) startedSuggestions.resolve();
        await releaseSuggestions.promise;
        throw new ProblemError('index_not_ready');
      },
    } as unknown as SearchService,
    async discovery(_principal, request, context) {
      expect(isBookViewRequest(request)).toBe(true);
      expect(request).not.toHaveProperty('emptyRecovery');
      trace.push('projected');
      current = projectedAt;
      try {
        await context.bookDisclosure!.check(finalClient);
      } finally {
        current = at;
      }
      if (restart) throw new ProblemError('search_restart_required');
      if (completeNativeClose) context.bookDisclosure!.confirmed();
      return {
        hits,
        kinds: { values: [], next: null, omitted: [] },
        next,
        as_of: at,
        bookDisclosureChecked: true as const,
      };
    },
  });
  app.compile();
  const filter = {
    and: [
      { type: { in: ['schema:Book'] } },
      { statement: { property: 'schema:keywords', in: ['01a1a000-0000-7000-8000-000000000821'] } },
      { statement: { property: 'schema:wordCount', range: { unit: '1', gte: 90_000 } } },
    ],
  };
  const request = (options: Record<string, unknown>) =>
    app.handle(
      new Request('http://kernel.test/v1/subjects:search', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ representation: 'discovery-v1', text: 'Atlas', filter, ...options }),
      }),
    );
  for (const form of [filter, { and: [filter] }]) {
    for (const changed of [undefined, ...groups, 'subject:read', 'shared']) {
      completeNativeClose = changed !== 'shared';
      revoke = completeNativeClose ? changed : undefined;
      trace.length = 0;
      openingGateReads.length = 0;
      finalGateReads.length = 0;
      observedTime = undefined;
      const response = await request({ filter: form, ...(form !== filter && { cursor: 'retained' }) });
      const body = await response.json();
      expect(openingGateReads).toEqual(['both']);
      expect(finalGateReads).toEqual(['time, partition and openings']);
      if (observedTime) expect(() => authoritativeTimeValue(observedTime!)).toThrow('live command attempt');
      expect(trace).toEqual([
        'opening subject',
        'projected',
        'current gates',
        ...(changed && groups.includes(changed) ? [] : ['current subject']),
      ]);
      if (revoke) {
        expect(response.status).toBe(403);
        expect(body).toMatchObject({ code: changed === 'subject:read' ? 'forbidden' : 'platform_closed' });
        expect(body).not.toHaveProperty('hits');
        expect(body).not.toHaveProperty('next');
        expect(body).not.toHaveProperty('bookDisclosureChecked');
      } else {
        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toContain('application/json');
        expect(response.headers.get('cache-control')).toBe('private, no-store');
        expect(body).toMatchObject({ hits: [], next: 'retained' });
        if (completeNativeClose) expect(body).toHaveProperty('bookDisclosureChecked', true);
        else expect(body).not.toHaveProperty('bookDisclosureChecked');
      }
    }
  }

  for (const group of groups) {
    openingClosed = group;
    openingGateReads.length = 0;
    trace.length = 0;
    const response = await request({});
    expect(response.status).toBe(403);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toMatchObject({ code: 'platform_closed' });
    expect(openingGateReads).toEqual(['both']);
    expect(trace).toEqual([]);
  }

  for (const [options, invalidStatus, invalidCode] of [
    [{ filter: { and: [] } }, 400, 'invalid_request'],
    [{ kindPage: { limit: 1, metadataOnly: true } }, 400, 'invalid_request'],
    [{ population: { realm: '01a1a000-0000-7000-8000-000000000821' } }, 422, 'unsupported_query'],
  ] as const) {
    for (const group of groups) {
      openingClosed = group;
      openingGateReads.length = 0;
      const response = await request(options);
      expect(response.status).toBe(group === 'search' ? 403 : invalidStatus);
      expect(await response.json()).toMatchObject({ code: group === 'search' ? 'platform_closed' : invalidCode });
      expect(openingGateReads).toEqual(['single']);
      expect(trace).toEqual([]);
    }
  }
  // A catalogue cursor excludes this request from rank sharing. Both Book
  // gates still precede the Discovery field error.
  openingClosed = 'search_advanced';
  const wrongCursor = { kindCursor: 'retained' };
  const closed = await request(wrongCursor);
  expect(closed.status).toBe(403);
  expect(await closed.json()).toMatchObject({ code: 'platform_closed' });
  openingClosed = undefined;
  const invalid = await request(wrongCursor);
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toMatchObject({ code: 'invalid_request' });

  next = null;
  completeNativeClose = true;
  trace.length = 0;
  const selected = await request({ emptyRecovery: false });
  const empty = await selected.json();
  expect(selected.status).toBe(200);
  expect(empty).toMatchObject({ hits: [], next: null, bookDisclosureChecked: true });
  expect(empty).not.toHaveProperty('emptyRecovery');
  expect(prefixes).toEqual([]);
  expect(trace).toEqual(['opening subject', 'projected', 'current gates', 'current subject']);

  trace.length = 0;
  const baseline = request({});
  try {
    await Promise.race([
      startedSuggestions.promise,
      baseline.then(() => {
        throw new Error('The default page returned before its suggestions');
      }),
    ]);
    expect(prefixes).toEqual(['atl', 'at']);
    expect(trace).toEqual(['opening subject', 'projected', 'current gates', 'current subject', 'suggest', 'suggest']);
  } finally {
    releaseSuggestions.resolve();
    await baseline;
  }
  const { emptyRecovery, ...baselinePage } = await (await baseline).json();
  expect(baselinePage).toEqual(empty);
  expect(emptyRecovery).toMatchObject({ status: 'preparing', actions: [{ kind: 'edit-query' }] });

  const id = '01a1a000-0000-7000-8000-000000000822';
  hits = [
    {
      key: { owner: 'semantic', kind: 'schema:Book', route: routeOf(id)!, id },
      summary: {
        kind: 'subject',
        value: { id, type: 'schema:Book', types: ['schema:Book'], label: null, creativeWork: true, cover: null },
      },
    },
  ];
  const one = await request({});
  expect(one.status).toBe(200);
  expect(await one.json()).toMatchObject({ hits: [{ key: { id } }], next: null });
  expect(prefixes).toHaveLength(2);

  const [accepted] = hits;
  hits = [{ ...accepted!, key: { ...accepted!.key, route: routeOf(id)! + 1 } } as DiscoveryPage['hits'][number]];
  const malformed = await request({ cursor: 'retained', emptyRecovery: false });
  expect(malformed.status).toBe(500);
  expect(malformed.headers.has(BOOK_DETAIL_ADMISSION_HEADER)).toBe(false);
  const refused = await malformed.json();
  expect(refused).not.toHaveProperty('hits');
  expect(refused).not.toHaveProperty('next');
  hits = [accepted!];

  revoke = 'subject:read';
  const denied = await request({ emptyRecovery: false });
  expect(denied.status).toBe(403);
  expect(await denied.json()).not.toHaveProperty('hits');
  revoke = undefined;
  restart = true;
  const stale = await request({ cursor: 'retained', emptyRecovery: false });
  expect(stale.status).toBe(409);
  expect(await stale.json()).not.toHaveProperty('hits');
  expect(prefixes).toHaveLength(2);
});
