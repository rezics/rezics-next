import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { readInsights } from './native';
import type { Scope } from './contract';

const id = (n: number) => '019344aa-bbbb-7ccc-8ddd-' + String(n).padStart(12, '0');
const subject = id(1);
const realmId = id(2);
const catalogueId = id(3);
const now = new Date('2026-12-12T12:34:56Z');
const at = '2026-12-11T10:00:00.123456Z';
const owned = {
  viewer: { accountId: subject, authnEpoch: 4 },
  scope: { kind: 'all-homes', route: 1, crossHome: 'partial' },
  item: {
    catalogueId,
    title: 'Winter Crossing',
    threadId: id(4),
    createdAt: at,
    postRevisionId: id(5),
    postVisibility: 'published',
    headRevisionId: id(6),
    publicationId: id(8),
  },
};
const revision = (n: number) => ({ catalogueId, kind: 'publication', revisionId: id(n), sourceRevisionId: id(6) });
const report = {
  id: id(7),
  target: { kind: 'post', id: id(5) },
  createdAt: at,
  outcome: null,
  resolvedAt: null,
  reporterId: id(99),
  evidence: 'private evidence',
  reason: 'spam',
};
const realmScope = { kind: 'realm', id: realmId } as const;
const bookScope = { kind: 'book', id: catalogueId } as const;
const realm = { realm: { realmId, title: 'Winter Workshop', state: 'active' } };
const version = { kind: 'version', id: catalogueId, revisionId: id(8), cursor: null } as const;
const row = {
  kind: 'part',
  availability: 'available',
  title: 'Arrival',
  occurrenceId: id(24),
  position: 0,
  parentId: null,
  target: null,
};

function source(respond: (url: URL) => Response, signal = new AbortController().signal) {
  const requests: Request[] = [];
  const client = createKernelClient('https://kernel.test', {
    headers: { authorization: 'Bearer test-only' },
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      return respond(new URL(request.url));
    }) as typeof fetch,
  });
  return { requests, read: (scope: Scope) => readInsights(client, scope, subject, 'en', signal, now) };
}

test('discussion reports keep the Realm place, independent order and no private evidence', async () => {
  const api = source((url) => {
    if (url.pathname === '/v1/realms/' + realmId) return Response.json(realm);
    return Response.json({ reports: [report], next: 'opaque' });
  });
  const result = await api.read(realmScope);
  expect(result.kind).toBe('realm');
  if (result.kind !== 'realm') return;
  expect(result.pending).toEqual({ count: 1, more: true, oldest: { id: id(7), createdAt: at } });
  expect(result.more).toBe(true);
  expect(result.filings).toEqual([{ id: report.id, target: 'post', createdAt: at, outcome: null, resolvedAt: null }]);
  const wire = JSON.stringify(result);
  for (const value of ['spam', 'private evidence', 'opaque', id(99), id(5)]) expect(wire).not.toContain(value);
  expect(api.requests).toHaveLength(3);
  for (const request of api.requests) {
    expect(request.headers.get('authorization')).toBe('Bearer test-only');
    expect(request.cache).toBe('no-store');
  }
  const reads = api.requests.slice(1).map((request) => new URL(request.url));
  for (const url of reads) {
    expect(url.pathname).toBe('/v1/publication-places/' + realmId + '/reports');
    expect(url.searchParams.get('kind')).toBe('discussion');
    expect(url.searchParams.get('limit')).toBe('20');
    expect(url.searchParams.has('cursor')).toBe(false);
  }
  expect(reads.map((url) => url.searchParams.get('status') + '/' + url.searchParams.get('order')).sort()).toEqual([
    'all/newest',
    'pending/oldest',
  ]);
});

test('Global, identity replacement, denied siblings and malformed receipts cannot produce a zero or a partial success', async () => {
  const global = source(() => Response.json({}));
  expect(await global.read({ kind: 'realm', id: PAGE_GLOBAL_CONTEXT })).toEqual({ kind: 'denied' });
  expect(global.requests).toHaveLength(0);
  const wrongRealm = source(() => Response.json({ realm: { ...realm.realm, realmId: id(11) } }));
  expect(await wrongRealm.read(realmScope)).toEqual({ kind: 'unavailable' });
  expect(wrongRealm.requests).toHaveLength(1);
  for (const [bad, kind] of [
    [() => Response.json({ code: 'not_found' }, { status: 404 }), 'denied'],
    [() => Response.json({ reports: [report, report], next: null }), 'unavailable'],
    [() => Response.json({ reports: [{ ...report, outcome: 'dismissed' }], next: null }), 'unavailable'],
    [() => Response.json({ reports: [], next: '' }), 'unavailable'],
  ] as const) {
    const api = source((url) =>
      url.pathname.includes('/realms/')
        ? Response.json(realm)
        : url.searchParams.get('order') === 'oldest'
          ? bad()
          : Response.json({ reports: [report], next: null }),
    );
    expect(await api.read(realmScope)).toEqual({ kind });
  }
});

test('one author history read ignores structures and today, then checks at most four exact first slots', async () => {
  const item = (n: number) => ({ ...revision(n), createdAt: at, isCurrentDraft: false, isCurrentRelease: false });
  const items = [
    { ...item(13), createdAt: now.toISOString() },
    { ...item(6), kind: 'structure', sourceRevisionId: null, isCurrentDraft: true },
    ...[12, 11, 10, 9, 8].map(item),
  ];
  const api = source((url) => {
    if (url.pathname.includes('/accounts/')) return Response.json(owned);
    if (url.pathname.endsWith('/history')) return Response.json({ catalogueId, items, nextCursor: 'more' });
    const n = Number(url.searchParams.get('revisionId')?.slice(-2));
    return Response.json({ ...revision(n), items: n === 10 ? [] : [row], nextCursor: null });
  });
  const result = await api.read(bookScope);
  expect(result.kind).toBe('book');
  if (result.kind !== 'book') return;
  expect(result.changes.map((change) => change.change)).toEqual([
    'release',
    'release',
    'withdrawal',
    'release',
    'unclassified',
  ]);
  expect(result.more).toBe(true);
  expect(JSON.stringify(result)).not.toContain('Arrival');
  expect(JSON.stringify(result)).not.toContain(id(6));
  expect(api.requests).toHaveLength(6);
  expect(new URL(api.requests[0]!.url).pathname).toBe('/v1/accounts/' + subject + '/hostedCatalogues/' + catalogueId);
  for (const request of api.requests.slice(2)) {
    const url = new URL(request.url);
    expect(url.pathname).toBe('/v1/hostedCatalogues/' + catalogueId + '/outline');
    expect(url.searchParams.get('limit')).toBe('1');
    expect(url.searchParams.get('kind')).toBe('publication');
  }
});

test('an author change stops before history and a replaced source cannot become a withdrawal', async () => {
  const api = source(() => Response.json({ ...owned, viewer: { accountId: id(88), authnEpoch: 4 } }));
  expect(await api.read(bookScope)).toEqual({ kind: 'denied' });
  expect(api.requests).toHaveLength(1);
  const swapped = source((url) => {
    if (url.pathname.includes('/accounts/')) return Response.json(owned);
    if (url.pathname.endsWith('/history'))
      return Response.json({
        catalogueId,
        items: [{ ...revision(8), createdAt: at, isCurrentDraft: false, isCurrentRelease: true }],
        nextCursor: null,
      });
    return Response.json({ ...revision(9), items: [], nextCursor: null });
  });
  expect(await swapped.read(bookScope)).toEqual({ kind: 'unavailable' });
});

test('only an empty terminal first outline means withdrawal, and withheld slots never expose targets', async () => {
  const api = source((url) => {
    if (url.pathname.includes('/accounts/')) return Response.json(owned);
    if (!url.pathname.endsWith('/outline')) return Response.json(revision(8));
    const cursor = url.searchParams.get('cursor');
    const items =
      cursor === 'middle'
        ? [{ kind: 'chapter', availability: 'unavailable', occurrenceId: id(99), position: 0, parentId: null }]
        : [];
    return Response.json({ ...revision(8), items, nextCursor: cursor === 'middle' ? 'end' : null });
  });
  expect(await api.read(version)).toMatchObject({ kind: 'version', withdrawn: true });
  expect(await api.read({ ...version, cursor: 'middle' })).toMatchObject({
    kind: 'version',
    withdrawn: false,
    items: [{ kind: 'chapter', title: null }],
    next: 'end',
  });
  expect(await api.read({ ...version, cursor: 'end' })).toMatchObject({ kind: 'version', withdrawn: false });
});

test('sparse author inventory retains the native viewer and scope, then rejects a repeated cursor', async () => {
  const api = source(() => Response.json({ scope: owned.scope, viewer: owned.viewer, items: [], nextCursor: 'next' }));
  const first = await api.read({ kind: 'inventory', page: null });
  expect(first).toMatchObject({
    kind: 'inventory',
    books: [],
    next: 'next',
    binding: { scope: owned.scope, viewer: owned.viewer },
  });
  if (first.kind !== 'inventory') return;
  expect(await api.read({ kind: 'inventory', page: { cursor: 'next', expected: first.binding } })).toEqual({
    kind: 'unavailable',
  });
});

test('retirement before the next native step rejects a late response', async () => {
  const controller = new AbortController();
  const api = source(() => {
    controller.abort();
    return Response.json(realm);
  }, controller.signal);
  await expect(api.read(realmScope)).rejects.toThrow();
  expect(api.requests).toHaveLength(1);
});
