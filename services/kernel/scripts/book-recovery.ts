import type { Pool } from 'pg';
import { recoverBookReadiness } from '../src/search/book-readiness.ts';
import type { OpenSearch } from '../src/search/opensearch.ts';

/** Explicit restore admission only. Keep the original cut pinned through any durable repair. */
export function recoverRestoredBook(
  databaseUrl: string,
  pool: Pool,
  search: OpenSearch,
  prefix: string,
  deadline: number,
) {
  return recoverBookReadiness(pool, search, prefix, deadline, async (job) => {
    const { createWorkClient } = await import('../src/work/client.ts');
    const { createPublicPreparationStore } = await import('../src/search/public-preparation-store.ts');
    const work = await createWorkClient(databaseUrl, pool);
    try {
      const store = createPublicPreparationStore(pool, work, prefix);
      await store.retain({ kind: 'repair', key: JSON.stringify(job), job }, Date.now() + 24 * 60 * 60 * 1000, deadline);
    } finally {
      await work.close();
    }
  });
}
