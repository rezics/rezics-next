import type { DiscoveryHit, DiscoveryPage } from '../../search/discovery';
import { searchOverlayHref } from '../../search/search-overlay-address';
import type { FakeRoute } from '../fake-modules';
import {
  fixtureAsOf,
  fixtureCursor,
  fixtureId,
  fixtureWindow,
  fixtureWindowLimit,
  fixtureWindowTitle,
  reportFixtureWindow,
} from './collection-search-window';
import { isRecord } from './languages';

const searches = {
  sample: { size: 4, text: 'Fixture estuary notebook' },
  hundreds: { size: 427, text: 'Fixture estuary survey' },
  thousands: { size: 2427, text: 'Fixture regional archive' },
  sparse: { size: 37, text: 'Fixture estuary survey with undisclosed results' },
} as const;

export type SearchWindowDataset = keyof typeof searches;
export const searchWindowGap = 10;
export const searchWindowFinal = 2420;

let heldWindow: { cursor: string; wait: Promise<void>; release: () => void } | undefined;

export function holdSearchResultWindow(cursor: string) {
  heldWindow?.release();
  const gate = Promise.withResolvers<void>();
  const hold = {
    cursor,
    wait: gate.promise,
    release: () => {
      if (heldWindow === hold) heldWindow = undefined;
      gate.resolve();
    },
  };
  heldWindow = hold;
  return hold.release;
}

export function searchWindowKey(dataset: SearchWindowDataset): string {
  return `fixture-search-${dataset}`;
}

export function searchWindowPath(dataset: SearchWindowDataset, offset = 0): string {
  const params = new URLSearchParams({ q: searches[dataset].text });
  if (offset > 0) params.set('cursor', fixtureCursor(searchWindowKey(dataset), offset));
  return searchOverlayHref('/', `?${params}`);
}

const kinds: DiscoveryPage['kinds'] = {
  values: [{ id: 'schema:Book', labels: { en: 'Book' }, icon: 'book' }],
  next: null,
};

function searchHit(index: number): DiscoveryHit {
  const id = fixtureId('search', index);
  const title = fixtureWindowTitle(index);
  return {
    key: { owner: 'semantic', kind: 'schema:Book', route: 0, id },
    matchEvidence: { state: 'unavailable' },
    summary: {
      kind: 'subject',
      value: {
        id,
        type: 'schema:Book',
        types: ['schema:Book', 'schema:CreativeWork'],
        label: { value: title, language: 'en' },
        cover: null,
        creativeWork: true,
      },
    },
    ...(index % 4 === 0
      ? { descriptions: { en: 'A fictional field publication with a foldout map and survey notes.' } }
      : {}),
    ...(index % 5 === 0 ? { aliases: { en: [`Survey copy ${index + 1}`] } } : {}),
  };
}

const byText = new Map<string, SearchWindowDataset>(
  Object.keys(searches).map((key) => {
    const dataset = key as SearchWindowDataset;
    return [searches[dataset].text, dataset] as const;
  }),
);

export const routes: FakeRoute[] = [
  {
    method: 'POST',
    path: '/v1/subjects:search',
    story: async ({ request }) => {
      const body: unknown = await request.json().catch(() => undefined);
      if (!isRecord(body) || body.representation !== 'discovery-v1' || typeof body.text !== 'string') return;
      const dataset = byText.get(body.text);
      if (!dataset) return;
      if (!fixtureWindowLimit(body.limit) || (body.cursor !== undefined && typeof body.cursor !== 'string'))
        return { status: 400, code: 'invalid_request' };
      if (body.filter || body.sort) return { status: 422, code: 'unsupported_query' };
      const key = searchWindowKey(dataset);
      const cursor = body.cursor ?? null;
      const page = fixtureWindow(
        {
          key,
          size: searches[dataset].size,
          ...(dataset === 'sparse' ? { undisclosed: [searchWindowGap, 2 * searchWindowGap] } : {}),
        },
        cursor,
        body.limit,
        searchHit,
      );
      if (!page) return { status: 409, code: 'search_restart_required' };
      if (heldWindow && heldWindow.cursor === cursor) await heldWindow.wait;
      reportFixtureWindow(key, {
        method: request.method,
        path: '/v1/subjects:search',
        cursor,
        limit: body.limit,
        returned: page.rows.length,
        next: page.next,
      });
      return { status: 200, hits: page.rows, kinds, next: page.next, as_of: fixtureAsOf } satisfies DiscoveryPage & {
        status: 200;
      };
    },
  },
];
