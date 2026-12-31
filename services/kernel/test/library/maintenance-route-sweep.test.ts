import { expect, test } from 'bun:test';
import { bindExecutionContract } from '../../src/command/execution-contract.ts';
import { composeLibraryDomain } from '../../src/composition/library.ts';
import { installNativeHistoryPreload } from '../../src/composition/preload.ts';
import { createPool } from '../../src/database/pool.ts';
import { historyExecutionPort } from '../../src/history/application/index.ts';
import { maintenancePartitionPage } from '../../src/library/maintenance-route-sweep.ts';
import { runLibrarySweep } from './support/native-maintenance.ts';
import { observeRetentionQueries } from './support/native-query-observer.ts';
import { libraryWorkModule } from '../../src/library/work-module.ts';
import { newId, ROUTES } from '../../src/route/route.ts';
import { createWorkClient } from '../../src/work/client.ts';
import { composeWork } from '../../src/composition/work.ts';
import { workExecutionPort } from '../../src/work/selected-runtime.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';
import { workerTestEnv } from '../support/worker-env.ts';

test('empty Library lanes settle at the next UTC slot without SDK copies and sparse expiry retries the same page', async () => {
  const database = await openIsolatedDatabase();
  const pool = createPool(database.url);
  installNativeHistoryPreload();
  composeLibraryDomain();
  const client = bindExecutionContract(
    await createWorkClient(database.url, pool),
    workExecutionPort(),
    historyExecutionPort,
  );
  const clock = () => new Date('2026-01-01T12:05:15Z');
  const routes: number[] = [];
  let failNext = false;
  await observeRetentionQueries(pool, ({ sql, values }) => {
    if (!sql.includes('SELECT route FROM library.bulk_operation WHERE route >= ')) return;
    routes.push(Number(values[0]));
    if (failNext) {
      failNext = false;
      throw Object.assign(new Error('Retry a transient read'), { code: '40001' });
    }
  });
  await client.applySchedules([
    {
      scheduleName: 'library.collectionBulk.expiry.every-10-minutes',
      workflowName: 'library.collectionBulkExpirySweep',
      queueName: 'maintenance',
      schedule: '*/10 * * * *',
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
  ]);
  const work = await composeWork([libraryWorkModule], {
    pool,
    client,
    clock,
    databaseUrl: database.url,
    env: workerTestEnv(),
    executorId: crypto.randomUUID(),
  });
  const run = (schedule: string) => runLibrarySweep({ pool, clock }, schedule);
  const bulk = 'library.collectionBulk.expiry.every-10-minutes';
  const lanes = [
    bulk,
    'library.entryIncarnationCutover.every-10-minutes',
    'library.labelConsolidationRetention.every-10-minutes',
    'library.entryAnnotationCorrectionRetention.every-10-minutes',
    'library.canonicalSource.every-10-minutes',
    'library.canonicalSource.shared.every-minute',
    'library.canonicalSource.shared.recovery',
    'library.membersPreparation.every-10-minutes',
    'library.typePreparation.every-minute',
    'library.shelfMaintenance.every-10-minutes',
  ];
  try {
    await work.launch();
    await Promise.all(
      lanes.map(async (schedule) => {
        expect(await client.getSchedule(schedule)).toBeFalsy();
        const next = await run(schedule);
        const minute = schedule.endsWith('every-minute') ? '06' : schedule.endsWith('recovery') ? '13' : '10';
        expect(next).toEqual(new Date(`2026-01-01T12:${minute}:00Z`));
      }),
    );
    expect(routes).toEqual([0]);
    routes.length = 0;
    const route = ROUTES - 7,
      operation = newId(route);
    await pool.query(
      `INSERT INTO library.bulk_operation(route, operation_id, account_id, request, initiator, creation_receipt,
         source_digest, target_count, phase, admitted_at, expires_at, results_expire_at)
       VALUES ($1, $2, $3, '{}', '{}', '{}', repeat('a', 64), 0, 'preview', now(), now() + interval '5 min', now() + interval '1 day')`,
      [route, operation, newId(route)],
    );
    failNext = true;
    await run(bulk);
    expect(routes).toEqual([0, 0, route + 1]);
    expect((await pool.query("SELECT name FROM dbos.workflow_status WHERE name LIKE 'library.%'")).rows).toEqual([]);
    expect(
      (
        await pool.query('SELECT 1 FROM library.bulk_operation WHERE route = $1 AND operation_id = $2', [
          route,
          operation,
        ])
      ).rowCount,
    ).toBe(1);
  } finally {
    try {
      await work.shutdown();
      await client.close();
    } finally {
      await pool.end();
      await database.close();
    }
  }
}, 120_000);

test('a retained local cursor is read before any sparse route seek', async () => {
  const result = await maintenancePartitionPage(
    {
      connect: () => {
        throw new Error('Unexpected route discovery');
      },
    } as never,
    'entry',
    8,
    'retained',
    async (partition, after) => {
      expect([partition, after]).toEqual([8, 'retained']);
      return { next: null };
    },
  );
  expect(result).toEqual({ nextPartition: 9, next: null });
});
