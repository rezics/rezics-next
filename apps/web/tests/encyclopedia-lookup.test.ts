import { expect, test } from 'bun:test';
import { encyclopediaSearchHref, lookupEntries } from '../src/features/catalogue/encyclopedia-lookup';
import { searchOverlayAt } from '../src/search/search-overlay-address';

const item = (index: number) => ({
  id: `018f0000-0000-7000-8000-${String(index).padStart(12, '0')}`,
  labels: { en: 'Dune', ja: '砂の惑星' },
  type: 'schema:Book',
  facts: { 'schema:datePublished': [{ kind: 'time', year: 1965 }] },
  summary: null,
});
const page = (subjects: unknown[]) => ({
  subjects,
  as_of: '2026-10-31T00:00:00.000Z',
  types: { 'schema:Book': { en: 'Book', ja: '本' } },
});

test('one bounded catalogue lookup uses the current locale, preserves homonyms and rejects malformed pages', async () => {
  const original = globalThis.fetch;
  const rows = Array.from({ length: 10 }, (_, index) => item(index));
  let body = page(rows);
  const requests: { url: string; init: RequestInit | undefined }[] = [];
  globalThis.fetch = (async (input, init) => {
    requests.push({ url: String(input), init });
    return Response.json(body);
  }) as typeof fetch;
  try {
    const read = () => lookupEntries('砂', 'ja', new AbortController().signal, () => true);
    const hits = await read();
    expect(requests).toHaveLength(1);
    expect(requests[0]!.init).toMatchObject({ cache: 'no-store', credentials: 'same-origin' });
    expect(requests[0]!.url).toBe('/api/search/suggestions?q=%E7%A0%82&locale=ja');
    expect(hits.map((hit) => hit.id)).toEqual(rows.slice(0, 8).map((row) => row.id));
    expect(hits[0]).toMatchObject({ title: '砂の惑星', typeLabel: '本', types: ['schema:Book'], year: 1965 });
    for (const malformed of [
      [...rows.slice(0, 8), item(0)],
      [{ ...item(1), id: 'not-a-subject' }],
      [{ ...item(1), labels: {} }],
      [{ ...item(1), labels: { ja: 7 } }],
      [
        {
          ...item(1),
          summary: {
            id: item(2).id,
            type: 'schema:Book',
            types: ['schema:Book'],
            label: null,
            cover: null,
            creativeWork: true,
          },
        },
      ],
    ]) {
      body = page(malformed);
      await expect(read()).rejects.toThrow();
    }
    body = page([]);
    expect(await read()).toEqual([]);
  } finally {
    globalThis.fetch = original;
  }
});

test('a retired reader or cancelled lookup cannot supply a destination even if the request completes', async () => {
  const original = globalThis.fetch;
  let active = true;
  let reads = 0;
  globalThis.fetch = (async () => {
    reads++;
    active = false;
    return Response.json(page([item(1)]));
  }) as typeof fetch;
  try {
    const controller = new AbortController();
    const read = () => lookupEntries('Dune', 'en', controller.signal, () => active);
    expect(await read()).toEqual([]);
    expect(await read()).toEqual([]);
    active = true;
    controller.abort();
    await expect(read()).rejects.toThrow();
    expect(reads).toBe(1);
  } finally {
    globalThis.fetch = original;
  }
});

test('full Search keeps one literal query on the localized catalogue, including text longer than a prefix', () => {
  const query = '砂'.repeat(65) + ' & #?q=another+title';
  const href = encyclopediaSearchHref('zh-Hant', query)!;
  expect(href.startsWith('/zh-Hant/catalogue#search?')).toBe(true);
  expect([...new URLSearchParams(searchOverlayAt(href)?.search)]).toEqual([['q', query]]);
  expect(encyclopediaSearchHref('en', '   ')).toBeUndefined();
  expect(encyclopediaSearchHref('en', '砂'.repeat(171))).toBeUndefined();
});
