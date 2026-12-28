import { createKernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { expect, test } from 'bun:test';
import { scriptRelease, scriptReleasePath } from '../src/features/pages/script-release.server';

const id = '6c524b78-97e7-4000-830d-000000001200';
const parent = '73a651e5-1252-47ab-92ed-9afbb7b61200';
const release = 'sha256:' + 'f'.repeat(64);
const file = (i: number) => '3bf4f542-7552-43e3-b937-' + String(i).padStart(12, '0');
const url = (holder: string, index: number) => 'https://coast.example/' + holder + '/' + index + '.user.js';
const request = (params = '') => new Request('https://web.invalid' + scriptReleasePath + '?id=' + id + params);

function catalogue({ changed = false, files = 12, direct = 32 } = {}) {
  let reads = 0;
  const linked = Array.from({ length: files }, (_, i) => file(i + 1));
  const fact = (property: string, value: unknown, type: string) => ({
    property: { id: property, data_type: type },
    value: { type: 'value', content: value },
  });
  const statement = (property: string, value: string, type: string) => ({
    ...fact(property, value, type),
    id: property + '-' + value,
    rank: 'normal',
    rezics: { release },
  });
  const fetcher = (async (input, init) => {
    const target = new URL(input instanceof Request ? input.url : String(input));
    expect(target.origin).toBe('https://kernel.invalid');
    expect(init?.method).toBe('GET');
    expect(init?.credentials).toBe('omit');
    expect(new Headers(init?.headers).has('authorization')).toBe(false);
    const [, , , holder, suffix] = target.pathname.split('/');
    if (!holder || (holder !== id && holder !== parent && !linked.includes(holder)))
      throw new Error('Unexpected subject');
    if (suffix === 'relations') {
      const property = target.searchParams.get('property')!;
      const first = holder === id && property === 'rezics:hasFile' && !target.searchParams.has('cursor');
      const targets =
        holder !== id || first
          ? []
          : property === 'rezics:releaseOfPackage'
            ? [parent]
            : property === 'rezics:hasFile'
              ? linked
              : [];
      return Response.json({
        relations: targets.map((target) => ({
          target,
          summary: { id: target },
          statement: statement(property, target, 'wikibase-item'),
        })),
        freshness: { consistency: 'eventual', target_seconds: 10, caught_up: true },
        next: first ? 'after-hidden' : null,
      });
    }
    if (holder === id) reads++;
    const version = statement('rezics:versionLabel', '1.0.0', 'string');
    return Response.json({
      subject: {
        id: holder,
        labels: { en: 'Tides' },
        context: PAGE_GLOBAL_CONTEXT,
        release,
        revision: changed && reads > 1 ? 4 : 3,
        type: holder === id ? 'rezics:PackageRelease' : holder === parent ? 'rezics:Package' : 'schema:MediaObject',
        relationCounts: {},
        statements: {
          ...(holder === id && { 'rezics:versionLabel': [version] }),
          'schema:contentUrl': Array.from({ length: holder === id ? direct : holder === parent ? 0 : 32 }, (_, i) => ({
            ...statement('schema:contentUrl', url(holder, i), 'url'),
            qualifiers: [
              fact('schema:sha256', 'a'.repeat(64), 'string'),
              fact('wdt:P3575', { amount: '+42', unit: 'http://www.wikidata.org/entity/Q8799' }, 'quantity'),
            ],
          })),
        },
      },
    });
  }) as typeof fetch;
  return () => createKernelClient('https://kernel.invalid', { fetch: fetcher });
}

test('script evidence reaches the last disclosed file after an empty relation window, twelve locations at a time', async () => {
  const kernel = catalogue();
  const read = async (params: string) => {
    const response = await scriptRelease(request(params), kernel);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    return response.json() as Promise<{ sources: { url: string }[]; offset: number; next: number | null }>;
  };
  const first = await read('');
  expect(first.sources).toHaveLength(12);
  expect(first).toMatchObject({ offset: 0, next: 12 });
  expect((await read('&offset=12')).sources[0]?.url).toBe(url(id, 12));
  const last = await read('&offset=408');
  expect(last).toMatchObject({ offset: 408, next: null });
  expect(last.sources).toHaveLength(8);
  expect(last.sources.at(-1)?.url).toBe(url(file(12), 31));
});

test('script evidence refuses invalid offsets, incomplete file sets and a changed release on continuation', async () => {
  for (const params of [
    '&offset=-12',
    '&offset=1',
    '&offset=012',
    '&offset=420',
    '&offset=0&offset=12',
    '&offset=',
    '&extra=12',
  ]) {
    expect((await scriptRelease(request(params), catalogue())).status).toBe(400);
  }
  for (const options of [{ changed: true }, { files: 13 }, { direct: 33 }, { files: 0, direct: 12 }]) {
    expect((await scriptRelease(request('&offset=12'), catalogue(options))).status).toBe(404);
  }
});
