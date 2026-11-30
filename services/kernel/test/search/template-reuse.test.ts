import { expect, test } from 'bun:test';
import { createOpenSearch, SearchUnavailableError, type OpenSearch } from '../../src/search/opensearch.ts';
import { ensureTemplates, EVIDENCE_HIT_TEMPLATE } from '../../src/search/query.ts';

test('a new API client verifies the exact released native scripts and repairs a missing or altered version', async () => {
  const native = createOpenSearch(process.env.OPENSEARCH_URL!);
  const prefix = 'template-reuse-' + crypto.randomUUID().slice(0, 8) + '-';
  const paths = new Set<string>();
  const steps: string[] = [];
  const recording: OpenSearch = {
    ...native,
    async request<T>(...args: Parameters<OpenSearch['request']>) {
      const [method, path] = args;
      paths.add(path);
      steps.push(method);
      return native.request<T>(...args);
    },
  };
  try {
    await ensureTemplates(recording, prefix);
    const count = paths.size;
    expect(count).toBeGreaterThan(1);
    expect(steps.filter((m) => m === 'PUT')).toHaveLength(count);
    steps.length = 0;
    await ensureTemplates(recording, prefix);
    expect(steps).toEqual(Array(count).fill('GET'));
    const path = '/_scripts/' + prefix + EVIDENCE_HIT_TEMPLATE;
    const original = await native.request('GET', path);
    await native.request('PUT', path, { script: { lang: 'mustache', source: '{"size":0}' } });
    steps.length = 0;
    await ensureTemplates(recording, prefix);
    expect(steps.filter((m) => m === 'PUT')).toHaveLength(count);
    expect(await native.request('GET', path)).toEqual(original);
    await native.request('DELETE', path);
    steps.length = 0;
    await ensureTemplates(recording, prefix);
    expect(steps.filter((m) => m === 'PUT')).toHaveLength(count);
    expect(await native.request('GET', path)).toEqual(original);
    const failed: OpenSearch = {
      ...recording,
      async request<T>(...args: Parameters<OpenSearch['request']>) {
        const r = await recording.request<T>(...args);
        return args[0] === 'GET' ? { ...r, body: { _id: 'another-id', found: false } as T } : r;
      },
    };
    steps.length = 0;
    await expect(ensureTemplates(failed, prefix)).rejects.toBeInstanceOf(SearchUnavailableError);
    expect(steps).toEqual(['GET']);
  } finally {
    for (const path of paths) await native.request('DELETE', path);
  }
}, 30_000);
