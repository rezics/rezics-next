import { expect, test } from 'bun:test';
import { searchMarketplace } from '../src/extensions/marketplace.ts';

const repository = {
  id: 12,
  full_name: 'studio/shelves',
  archived: false,
  disabled: false,
  private: false,
  description: 'Local\u202e shelves',
  topics: ['rezics-launcher-extension'],
  html_url: 'https://example.invalid/',
};

function client(response: () => Response) {
  const calls: { url: URL; options?: RequestInit }[] = [];
  const fetcher = (async (input, options) => {
    calls.push({ url: new URL(input instanceof Request ? input.url : String(input)), options });
    return response();
  }) as typeof fetch;
  return { fetch: fetcher, calls };
}

test('GitHub search transmits only keywords and paging, projects public topic matches and ignores supplied URLs', async () => {
  const api = client(() =>
    Response.json({
      total_count: 51,
      incomplete_results: false,
      items: [
        repository,
        repository,
        { ...repository, id: 20, private: true },
        { ...repository, id: 21, archived: true },
        { ...repository, id: 22, disabled: true },
        { ...repository, id: 23, full_name: 'other/..' },
        { ...repository, id: 24, full_name: 'other/project?url=example' },
        { ...repository, id: 25, topics: ['unrelated'] },
        { ...repository, id: 26, topics: undefined, description: null, full_name: 'person/guide' },
      ],
    }),
  );
  expect(await searchMarketplace('  游戏  shelves ', 2, api)).toEqual({
    items: [
      { id: 12, repository: 'studio/shelves', description: 'Local  shelves' },
      { id: 26, repository: 'person/guide', description: '' },
    ],
    incomplete: true,
    more: true,
  });
  expect(api.calls.length).toBe(1);
  const { url, options } = api.calls[0]!;
  expect(url.origin + url.pathname).toBe('https://api.github.com/search/repositories');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    q: '游戏 shelves topic:rezics-launcher-extension archived:false is:public',
    per_page: '20',
    page: '2',
  });
  expect(options).toMatchObject({ credentials: 'omit', redirect: 'error', cache: 'no-store' });
  expect(new Headers(options?.headers).has('authorization')).toBe(false);
  expect(options?.signal).toBeDefined();
});

test('empty topic browse is explicit and bounded, including final page and partial results', async () => {
  const api = client(() => Response.json({ total_count: 3000, incomplete_results: true, items: [] }));
  expect(await searchMarketplace('', 50, api)).toEqual({ items: [], more: false, incomplete: true });
  expect(api.calls[0]!.url.searchParams.get('sort')).toBe('updated');
  for (const query of ['x'.repeat(81), 'game OR steam', 'is:private', 'a&secret', 'local/file', '-topic']) {
    await expect(searchMarketplace(query, 1, api)).rejects.toThrow();
  }
  for (const page of [0, 51, 1.2, NaN]) await expect(searchMarketplace('', page, api)).rejects.toThrow();
  const controller = new AbortController();
  controller.abort();
  await expect(searchMarketplace('', 1, { ...api, signal: controller.signal })).rejects.toThrow();
  expect(api.calls.length).toBe(1);
});

test('GitHub search reports a bounded UTC reset and never retries or mislabels a denial', async () => {
  const reset = Math.floor(Date.now() / 1000) + 300;
  const utc = new Date(reset * 1000).toISOString().replace('T', ' ').replace('.000Z', ' UTC');
  for (const [status, headers, message] of [
    [403, { 'x-ratelimit-remaining': '0' }, `rate limiting searches. Try again after ${utc}`],
    [429, {}, `rate limiting searches. Try again after ${utc}`],
    [403, {}, 'denied this search (HTTP 403)'],
    [403, { 'x-ratelimit-remaining': '1', 'retry-after': '15' }, 'denied this search (HTTP 403)'],
    [404, { 'x-ratelimit-remaining': '0' }, 'HTTP 404'],
  ] as const) {
    const api = client(
      () => new Response(null, { status, headers: { 'x-ratelimit-reset': String(reset), ...headers } }),
    );
    await expect(searchMarketplace('', 1, api)).rejects.toThrow(message);
    expect(api.calls).toHaveLength(1);
  }
});

test('search ignores malformed, stale and excessive timing hints without reflecting untrusted values', async () => {
  const now = Math.floor(Date.now() / 1000);
  for (const reset of ['secret', '-1', '1e9', '9'.repeat(2048), String(now - 60), String(now + 90_000)]) {
    const api = client(
      () =>
        new Response('private', {
          status: 429,
          headers: { 'x-ratelimit-reset': reset, 'retry-after': '99999' },
        }),
    );
    const result = searchMarketplace('', 1, api);
    await expect(result).rejects.toThrow('Try again later or open a local .rezext file.');
    await expect(result).rejects.not.toThrow(/secret|private|99999/u);
    expect(api.calls).toHaveLength(1);
  }
});

test('a secondary 429 with remaining quota uses Retry-After seconds, not the primary reset', async () => {
  const now = Date.now();
  const api = client(
    () =>
      new Response(null, {
        status: 429,
        headers: {
          'x-ratelimit-remaining': '5',
          'x-ratelimit-reset': String(Math.floor(now / 1000) + 3600),
          'retry-after': '60',
        },
      }),
  );
  const message = await searchMarketplace('', 1, api).then(
    () => '',
    (error: Error) => error.message,
  );
  const time = /Try again after (\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) UTC/u.exec(message);
  expect(time).not.toBeNull();
  const retryAt = Date.parse(`${time![1]}T${time![2]}Z`);
  expect(retryAt).toBeGreaterThanOrEqual(now + 60_000);
  expect(retryAt).toBeLessThanOrEqual(Date.now() + 61_000);
  expect(api.calls).toHaveLength(1);
});

test('search rejects excessive, malformed and non-success responses without echoing upstream messages', async () => {
  for (const [response, message] of [
    [() => new Response('private', { status: 429 }), 'rate limiting'],
    [() => new Response('private', { status: 403, headers: { 'x-ratelimit-remaining': '0' } }), 'rate limiting'],
    [() => new Response('private', { status: 503 }), 'HTTP 503'],
    [() => new Response('private', { headers: { 'content-length': '1048577' } }), 'oversized'],
    [() => new Response('x'.repeat(1048577)), 'too large'],
    [() => new Response('private'), 'invalid search'],
    [() => Response.json({ items: [] }), 'invalid search'],
    [
      () => Response.json({ total_count: 21, incomplete_results: false, items: Array(21).fill(repository) }),
      'invalid search',
    ],
    [
      () => {
        throw new Error('private');
      },
      'Check your connection',
    ],
  ] as const) {
    const result = searchMarketplace('shelves', 1, client(response));
    await expect(result).rejects.toThrow(message);
    await expect(result).rejects.not.toThrow('private');
  }
});
