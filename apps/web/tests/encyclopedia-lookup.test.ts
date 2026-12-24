import { expect, test } from 'bun:test';
import { readHeaderSuggestions } from '../src/search/header-search/suggestions';
import { encyclopediaSearchHref, lookupEntries } from '../src/features/catalogue/encyclopedia-lookup';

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
    const read = async () =>
      (await readHeaderSuggestions(lookupEntries, '砂', 'ja', new AbortController().signal)).subjects;
    const hits = await read();
    expect(requests).toHaveLength(1);
    expect(requests[0]!.init).toMatchObject({ cache: 'no-store', credentials: 'same-origin' });
    expect(requests[0]!.url).toBe('/api/search/suggestions?q=%E7%A0%82&locale=ja');
    expect(hits.map((hit) => hit.id)).toEqual(rows.slice(0, 8).map((row) => row.id));
    expect(hits[0]).toMatchObject({ labels: { ja: '砂の惑星' }, type: 'schema:Book' });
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

test('full Search hands one literal query to the localized results page, including text longer than a prefix', () => {
  const query = '砂'.repeat(65) + ' & #?q=another+title';
  const href = encyclopediaSearchHref('zh-Hant', query)!;
  const address = new URL(href, 'https://site.test');
  expect(address.pathname).toBe('/zh-Hant/search');
  expect(address.hash).toBe('');
  expect([...address.searchParams]).toEqual([['q', query]]);
  expect(encyclopediaSearchHref('en', '   ')).toBeUndefined();
  expect(encyclopediaSearchHref('en', '砂'.repeat(171))).toBeUndefined();
});
