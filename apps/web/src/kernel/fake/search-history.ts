import { recentReplayDestination } from '../../search/recent-replay';
import { recentHistoryKey } from '../../search/recent-history';
import type { RecentNativeItem } from '../../search/recent-contract';
import type { FakeRoute } from '../fake-modules';
import bookSearch from '../recorded/search.json';

export const searchHistoryAccount = '019f0000-0000-7000-8000-734100000010';
export const historyQuery = bookSearch.query;
export const otherHistoryQuery = 'Mira';
const historyId = '019f0000-0000-7000-8000-734100000011';
export const secondHistoryId = '019f0000-0000-7000-8000-734100000012';

type Change = { id: string | null; revision: number; lastUsed: string };
type HistoryFixture = { rows: RecentNativeItem[]; revision: number; reads: number; receipts: Map<string, Change> };
let active: HistoryFixture | undefined;

function item(id: string, text: string, lastUsed: string, languages?: string[]): RecentNativeItem {
  const entry = { kind: 'query' as const, text, ...(languages ? { languages } : {}) };
  return {
    id,
    lastUsed,
    revision: 1,
    entry,
    display: { name: text, href: recentReplayDestination(entry)!, avatar: null },
  };
}

function resource(
  id: string,
  name: string,
  lastUsed: string,
  scope: { kind: 'collection' | 'realm'; id: string },
  query?: string,
): RecentNativeItem {
  const entry: RecentNativeItem['entry'] = query ? { kind: 'query', text: query, scope } : { kind: 'scope', scope };
  return {
    id,
    lastUsed,
    revision: 1,
    entry,
    display: { name, href: recentReplayDestination(entry)!, avatar: null },
  };
}

export function prepareSearchHistory(
  mode: 'queries' | 'empty' | 'scopes' | 'languages' | { collection: { id: string; title: string } } = 'queries',
) {
  return () => {
    const key = recentHistoryKey(`account:${searchHistoryAccount}`);
    window.localStorage.removeItem(key);
    const now = Date.now();
    const first = new Date(now).toISOString();
    const second = new Date(now - 60_000).toISOString();
    const fixture: HistoryFixture = {
      rows:
        mode === 'empty'
          ? []
          : mode === 'scopes'
            ? [
                resource(historyId, 'Winter reading', first, {
                  kind: 'collection',
                  id: '438cb7b1-e7a2-4a40-831e-a90b1b143264',
                }),
                resource(
                  secondHistoryId,
                  'Readers Across Languages',
                  second,
                  {
                    kind: 'realm',
                    id: '5a522c45-d94f-4d36-8b2a-3af80d988cff',
                  },
                  otherHistoryQuery,
                ),
              ]
            : mode === 'languages'
              ? [
                  item(historyId, otherHistoryQuery, first, ['en', 'ja']),
                  item(secondHistoryId, otherHistoryQuery, second, ['ja', 'en']),
                ]
              : typeof mode === 'object'
                ? [resource(historyId, mode.collection.title, first, { kind: 'collection', id: mode.collection.id })]
                : [item(historyId, historyQuery, first), item(secondHistoryId, otherHistoryQuery, second)],
      revision: 1,
      reads: 0,
      receipts: new Map(),
    };
    active = fixture;
    return () => {
      if (active === fixture) {
        active = undefined;
        window.localStorage.removeItem(key);
      }
    };
  };
}

export function searchHistoryReads() {
  return active?.reads;
}

export function committedHistoryIds() {
  return active && Array.from(active.receipts.values(), ({ id }) => id);
}

function historyFor(request: Request) {
  return request.headers.get('authorization') === 'Bearer recorded-story-token' ? active : undefined;
}

export const routes: FakeRoute[] = [
  {
    method: 'GET',
    path: '/v1/recentSearches',
    story: ({ request }) => {
      const fixture = historyFor(request);
      if (!fixture) return;
      fixture.reads++;
      return { status: 200, recentSearches: fixture.rows, next: null, revision: fixture.revision };
    },
  },
  {
    method: 'POST',
    path: /^\/v1\/recentSearches(:clear)?$/,
    story: async ({ request, match }) => {
      const fixture = historyFor(request);
      if (!fixture) return;
      const key = request.headers.get('idempotency-key');
      if (!key) return { status: 400, code: 'invalid_request' };
      const body = (await request.json()) as { expectedRevision?: number; entry?: RecentNativeItem['entry'] };
      const clear = Boolean(match?.[1]);
      const row = clear
        ? undefined
        : fixture.rows.find((item) => JSON.stringify(item.entry) === JSON.stringify(body.entry));
      if (!clear && !row) return;
      const id = row?.id ?? null;
      const receipt = fixture.receipts.get(key);
      if (receipt) return receipt.id === id ? { status: 200, ...receipt } : { status: 409, code: 'conflict' };
      if (body.expectedRevision !== fixture.revision) return { status: 409, code: 'conflict' };
      const result = { id, revision: ++fixture.revision, lastUsed: new Date().toISOString() };
      fixture.rows = row
        ? [
            { ...row, revision: result.revision, lastUsed: result.lastUsed },
            ...fixture.rows.filter((item) => item !== row),
          ]
        : [];
      fixture.receipts.set(key, result);
      return { status: 200, ...result };
    },
  },
  {
    method: 'DELETE',
    path: /^\/v1\/recentSearches\/([^/]+)$/,
    story: ({ request, match }) => {
      const fixture = historyFor(request);
      const id = match?.[1];
      if (!fixture || !id) return;
      const key = request.headers.get('idempotency-key');
      if (!key) return { status: 400, code: 'invalid_request' };
      const receipt = fixture.receipts.get(key);
      if (receipt) return receipt.id === id ? { status: 200, ...receipt } : { status: 409, code: 'conflict' };
      const expectedRevision = new URL(request.url).searchParams.get('expectedRevision');
      if (expectedRevision !== String(fixture.revision)) return { status: 409, code: 'conflict' };
      const row = fixture.rows.find((entry) => entry.id === id);
      if (!row) return { status: 404, code: 'not_found' };
      fixture.rows = fixture.rows.filter((entry) => entry.id !== id);
      const result = { id, revision: ++fixture.revision, lastUsed: row.lastUsed };
      fixture.receipts.set(key, result);
      return { status: 200, ...result };
    },
  },
];
