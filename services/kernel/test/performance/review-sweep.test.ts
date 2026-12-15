import { expect, test } from 'bun:test';
import { REVIEW_CENSUS_SCHEDULE } from '../../src/content/review-census-work.ts';
import { createWorkClient } from '../../src/work/client.ts';
import { createSemanticDriver } from '../semantic/outcome-driver.ts';

// Trigger the registered schedule rather than waiting for a chance collision
// with UTC :00. The application and its other scheduled work stay live.
test.skipIf(process.env.REZICS_CENSUS_STUDY !== '1')(
  'price a real hourly Review sweep before and after an empty visit to all homes',
  async () => {
    expect(process.env.KERNEL_CHECK_DURABLE_DATABASE).toBe('1');
    const driver = await createSemanticDriver(undefined, {
      isolatedAuth: true,
      linkProjection: 'external',
      strictCleanup: true,
    });
    try {
      const { fixtures } = driver;
      const { pool, runtime } = fixtures;
      await fixtures.startIdentityWorker();
      const client = await createWorkClient(runtime.databaseUrl);
      try {
        const read = async () => {
          const {
            rows: [row],
          } = await pool.query<{
            homes: number;
            reviews: number;
            installed: number;
            sweeps: number;
            children: number;
            steps: number;
            wal: string;
          }>(`SELECT
            (SELECT count(*)::int FROM core.partition WHERE write_state='active') AS homes,
            (SELECT count(*)::int FROM content.thread WHERE kind='review') AS reviews,
            (SELECT count(*)::int FROM content.review_census_installation) AS installed,
            (SELECT count(*)::int FROM dbos.workflow_status WHERE name='content.review-census.sweep' AND status='SUCCESS') AS sweeps,
            (SELECT count(*)::int FROM dbos.workflow_status WHERE name='content.review-census.partition') AS children,
            (SELECT count(*)::int FROM dbos.operation_outputs o JOIN dbos.workflow_status s USING(workflow_uuid)
             WHERE s.name IN ('content.review-census.sweep','content.review-census.partition')) AS steps,
             pg_current_wal_insert_lsn()::text AS wal`);
          if (!row) throw new Error('Missing Review sweep observation');
          return row;
        };
        for (let index = 0; index < 2; index++) {
          const before = await read();
          expect(before.homes).toBe(4096);
          expect(before.reviews).toBe(0);
          if (!index) expect(before.installed).toBe(0);
          const start = performance.now();
          await (await client.triggerSchedule(REVIEW_CENSUS_SCHEDULE)).getResult();
          const elapsed = performance.now() - start;
          const after = await read();
          const {
            rows: [wal],
          } = await pool.query('SELECT pg_wal_lsn_diff($1,$2)::float8 AS bytes', [after.wal, before.wal]);
          const children = after.children - before.children;
          console.info(
            'Review sweep',
            JSON.stringify({
              index,
              elapsed,
              homes: before.homes,
              children,
              installed: after.installed - before.installed,
              steps: after.steps - before.steps,
              wal: wal.bytes,
            }),
          );
          expect(after.reviews).toBe(0);
          expect(after.sweeps - before.sweeps).toBe(1);
          expect(children).toBe(0);
          expect(after.installed).toBe(0);
        }
      } finally {
        await client.close();
      }
    } finally {
      await driver.close();
    }
  },
  900_000,
);
