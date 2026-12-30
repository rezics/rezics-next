import { expect, test } from 'bun:test';
import { bundledDigest } from '@rezics/definitions/bundled';
import { createSubjectIndex, subjectAlias, subjectIndexName } from '../../src/search/indices.ts';
import { createOpenSearch, type OpenSearch } from '../../src/search/opensearch.ts';
import { HIT_TEMPLATE } from '../../src/search/query.ts';
import { scopeAllowance } from '../../src/search/scope-work.ts';
import { readCompleteBookWindow } from '../../src/search/service-scope.ts';
import { createSearchService, type SearchServiceOptions } from '../../src/search/service.ts';

// Isolate the cold NAME query from worker timing. The empty rank and terminal
// observation are fixture inputs. Index metadata, stored scripts and hits are native.
const pool = {
  connect: async () => ({
    release() {},
    async query(statement: string | { name?: string; text?: string }) {
      if (typeof statement !== 'string') {
        if (statement.name === 'search_single_type_publication_v1')
          return {
            rows: [
              {
                id: null,
                ready: true,
                job: 'test',
                digest: bundledDigest,
                revision: '1',
                head: 1,
                now: new Date(),
                behind: 0,
                oldest: null,
                last_value: '1',
                is_called: true,
              },
            ],
          };
        if (statement.text?.startsWith('/* semantic.terminal-population */'))
          return { rows: [{ generation: '1' }], rowCount: 1 };
      }
      return { rows: [] };
    },
  }),
};

test('Books installs the hit template once per service and recovers from failed installation or lost scripts on a later read', async () => {
  if (!process.env.OPENSEARCH_URL) throw new Error('The native Books query requires OPENSEARCH_URL');
  const native = createOpenSearch(process.env.OPENSEARCH_URL);
  const prefix = 'test-books-' + crypto.randomUUID().slice(0, 12) + '-';
  const index = subjectIndexName(prefix, 1);
  const script = '/_scripts/' + prefix + HIT_TEMPLATE;
  const installed = new Set<string>();
  let refuse = true;
  let writes = 0;
  let searches = 0;
  let unmetered = 0;
  const client: OpenSearch = {
    ...native,
    async request<T>(...args: Parameters<OpenSearch['request']>) {
      const [method, path, , options] = args;
      if (!options?.work) unmetered++;
      if (method === 'POST' && path === '/' + index + '/_search/template') searches++;
      if (method === 'PUT' && path.startsWith('/_scripts/' + prefix)) {
        if (refuse) throw new Error('Unavailable stored script writer');
        writes++;
        const response = await native.request<T>(...args);
        installed.add(path);
        return response;
      }
      return native.request<T>(...args);
    },
  };
  const service = createSearchService({
    pool,
    client,
    prefix,
    publicFilters: () => ({ publication: {} }),
    source: { readBookAnchorsOnSnapshot: async () => new Map() },
  } as unknown as SearchServiceOptions);
  const read = () =>
    readCompleteBookWindow(
      service,
      {
        actor: { kind: 'anonymous' },
        routeKey: new Uint8Array(32),
        deadline: Date.now() + 10000,
        access: {} as never,
      },
      bundledDigest,
      2,
      scopeAllowance(15, crypto.randomUUID()),
    );
  await createSubjectIndex(native, prefix, 1);
  try {
    await native.request('POST', '/_aliases', { actions: [{ add: { index, alias: subjectAlias(prefix) } }] });
    await expect(read()).rejects.toMatchObject({ code: 'index_not_ready' });
    expect(searches).toBe(0);
    refuse = false;
    const cold = await read();
    expect(cold).toMatchObject({ rows: [] });
    expect(installed.has(script)).toBe(true);
    const count = writes;
    const warm = await read();
    expect(warm).toMatchObject({ rows: [] });
    expect(writes).toBe(count);
    expect(cold.work.used.nativePoints).toBe(warm.work.used.nativePoints + 2 * count);
    expect(cold.work.used.bytes).toBeGreaterThan(warm.work.used.bytes);
    await native.request('DELETE', script);
    installed.delete(script);
    await expect(read()).rejects.toMatchObject({ code: 'index_not_ready' });
    expect(searches).toBe(3);
    expect(writes).toBe(count);
    expect(await read()).toMatchObject({ rows: [] });
    expect(installed.has(script)).toBe(true);
    expect(unmetered).toBe(0);
  } finally {
    await native.request('DELETE', '/' + index);
    for (const path of installed) await native.request('DELETE', path);
  }
}, 30000);
