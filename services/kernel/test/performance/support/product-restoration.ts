import { Pool } from 'pg';
import { recoverRestoredBook } from '../../../scripts/book-recovery.ts';
import { subjectConsumer } from '../../../src/search/consumer-name.ts';
import { readBookReadiness } from '../../../src/search/book-readiness.ts';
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

// Setup only. Verify the initial publication before measuring the single new birth.
async function caughtUp(pool: Pool, consumer: string) {
  const result = await pool.query(
    `SELECT 1 FROM core.partition h
     LEFT JOIN core.consumer_checkpoint c ON c.partition_no=h.partition_no AND c.consumer=$1
     WHERE h.position>0 AND (c.epoch IS DISTINCT FROM h.epoch OR c.position IS DISTINCT FROM h.position)
     LIMIT 1`,
    [consumer],
  );
  return result.rowCount === 0;
}

// Generic Discovery can return 200 before the named Book cut can certify a reader.
export async function waitForBookView(
  databaseUrl: string,
  pool: Pool,
  search: OpenSearch,
  prefix: string,
  timeoutMs = 360000,
) {
  const started = Date.now();
  const deadline = started + timeoutMs;
  let previousStall: number | undefined;
  let attempted = false;
  let reportAt = started;
  for (;;) {
    const state = await readBookReadiness(pool, search, prefix, Math.min(deadline, Date.now() + 5000));
    const {
      rows: [job],
    } = await pool.query<{ generation: number; phase: string; fenced: boolean }>(
      `SELECT generation::float8,phase,fence IS NOT NULL AS fenced FROM search.generation_publication
       WHERE partition_no=0 AND prefix=$1 AND family='subjects' ORDER BY generation DESC LIMIT 1`,
      [prefix],
    );
    const elapsedMs = Date.now() - started;
    const settled =
      (state.status === 'ready' || state.reason === 'current-proof') &&
      job?.phase === 'active' &&
      !job.fenced &&
      (await caughtUp(pool, subjectConsumer(prefix, job.generation)));
    // A ranked page also reads the independently checkpointed Link view.
    // Check the actual relay instead of accepting a prepared index alone.
    const links = await caughtUp(pool, 'semantic_links');
    if (state.status === 'ready' && settled && links) {
      console.info('Product Book ready', { generation: state.generation, elapsedMs });
      return;
    }
    // A settled clone can need explicit recovery. Only a fresh passive check can admit the arm.
    const stall = settled && state.status === 'waiting' ? job.generation : undefined;
    if (!attempted && stall !== undefined && previousStall === stall) {
      attempted = true;
      const recoveryDeadline = Math.min(deadline, Date.now() + 15000);
      const result = await recoverRestoredBook(databaseUrl, pool, search, prefix, recoveryDeadline);
      console.info(
        'Product Book recovery',
        JSON.stringify({
          elapsedMs: Date.now() - started,
          result: result.status === 'ready' ? 'ready' : result.reason,
        }),
      );
      continue;
    }
    previousStall = stall;
    const reason = state.status !== 'ready' ? state.reason : !settled ? 'subject' : 'semantic_links';
    if (Date.now() >= reportAt) {
      const { rows } = await pool.query(
        'SELECT after_home FROM search.public_filter_coverage_preparation ORDER BY after_home',
      );
      console.info(
        'Product Book preparation',
        JSON.stringify({
          elapsedMs,
          subject: job?.phase,
          reason,
          links,
          homes: rows.map((row) => row.after_home),
        }),
      );
      reportAt = Date.now() + 30000;
    }
    if (Date.now() + 500 >= deadline)
      throw new Error('Publisher preparation failed: ' + reason + (links ? '' : ' (Links behind)'));
    await Bun.sleep(500);
  }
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
        await waitForBookView(database.url, pool, search, prefix);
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
