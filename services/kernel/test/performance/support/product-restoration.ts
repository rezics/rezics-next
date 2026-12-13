import { Pool } from 'pg';
import { createOpenSearch, type OpenSearch } from '../../../src/search/opensearch.ts';
import { freezeCommunityTemplate } from '../../community/community-driver.ts';
import { closeDatabaseResources } from '../../support/drop-test-database.ts';
import { openIsolatedDatabase } from '../../support/isolated-database.ts';

async function deleteProductIndices(search: OpenSearch, prefix: string) {
  const owned = await search.request<{ indices: { name: string }[] }>(
    'GET',
    '/_resolve/index/' + prefix + '*',
    undefined,
    { query: { expand_wildcards: 'all' } },
  );
  await closeDatabaseResources(
    ...owned.body.indices.map(({ name }) => () => {
      if (!name.startsWith(prefix) || !/^[a-z0-9._-]+$/.test(name))
        throw new Error('Product cleanup escaped its owned prefix');
      return search.request('DELETE', '/' + name);
    }),
  );
}

/** Restore the identical settled population before each arm. Stop its listener before closing the arm. */
export async function freezeProductTemplate() {
  const template = await freezeCommunityTemplate();
  return {
    async restore(url: string) {
      const prefix = 'product-' + crypto.randomUUID().replaceAll('-', '').slice(0, 20) + '-';
      const search = createOpenSearch(url);
      const database = await openIsolatedDatabase(template.source);
      let worker: Awaited<ReturnType<typeof template.startWorker>> | undefined;
      let pool: Pool | undefined;
      let closing: Promise<void> | undefined;
      const close = () =>
        (closing ??= closeDatabaseResources(
          () => worker?.stop(),
          () => pool?.end(),
          () => database.close(),
          () => deleteProductIndices(search, prefix),
        ));
      try {
        pool = new Pool({ connectionString: database.url, max: 1, idleTimeoutMillis: 0 });
        worker = await template.startWorker(database.url, { url, prefix });
        return { pool, databaseUrl: database.url, prefix, close };
      } catch (error) {
        try {
          await close();
        } catch (cleanup) {
          throw new AggregateError([error, cleanup], 'Product arm restoration and cleanup failed');
        }
        throw error;
      }
    },
  };
}
