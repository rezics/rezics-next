import type { Pool } from 'pg';
import { recoverBookReadiness } from '../src/search/book-readiness.ts';
import type { OpenSearch } from '../src/search/opensearch.ts';

/** Explicit restore admission only. Keep the original cut pinned through any durable repair. */
export function recoverRestoredBook(pool: Pool, search: OpenSearch, prefix: string, deadline: number) {
  return recoverBookReadiness(pool, search, prefix, deadline, async (job) => {
    const { retainPublicFilterRepair } = await import('../src/search/public-preparation-store.ts');
    await retainPublicFilterRepair(pool, prefix, job, deadline);
  });
}
