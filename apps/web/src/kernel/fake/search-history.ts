import { recentHistoryKey } from '../../search/recent-history';
import type { RecentNativeItem } from '../../search/recent-contract';
import type { FakeRoute } from '../fake-modules';
import { storySubjects } from '../story-subjects';

export const searchHistoryAccount = 'story-search-history';
export const historyQuery = storySubjects[2].labels.en;
export const otherHistoryQuery = storySubjects[1].labels.en;
const historyId = '019f0000-0000-7000-8000-734100000011';
const otherId = '019f0000-0000-7000-8000-734100000012';

type Change = { id: string; revision: number; lastUsed: string };
type HistoryFixture = { rows: RecentNativeItem[]; revision: number; reads: number; receipts: Map<string, Change> };
let active: HistoryFixture | undefined;

function item(id: string, text: string, lastUsed: string): RecentNativeItem {
  return {
    id,
    lastUsed,
    revision: 1,
    entry: { kind: 'query', text },
    display: { name: text, href: `/search?q=${encodeURIComponent(text)}`, avatar: null },
  };
}

export function prepareSearchHistory(empty = false) {
  return () => {
    const key = recentHistoryKey(`account:${searchHistoryAccount}`);
    window.localStorage.removeItem(key);
    const now = Date.now();
    const fixture: HistoryFixture = {
      rows: empty
        ? []
        : [
            item(historyId, historyQuery, new Date(now).toISOString()),
            item(otherId, otherHistoryQuery, new Date(now - 60_000).toISOString()),
          ],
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

export function committedHistoryRemovals() {
  return active?.receipts.size;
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
