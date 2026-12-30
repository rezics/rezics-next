import { expect } from 'bun:test';
import { composeWork } from '../../src/composition/work.ts';
import { KERNEL_WORK_MODULES } from '../support/default-work-modules.ts';
import { advanceSelectedHistoryOriginal } from '../../src/history/adapters/work.ts';
import { advanceDueAccountCopy } from '../../src/history/adapters/account-copy-work.ts';
import { routeOf } from '../../src/route/route.ts';
import type { HistoryRegistry } from '../../src/history/contract/index.ts';
import type { WorkClient } from '../../src/work/client.ts';
import type { CustodyFixture } from './command-custody-fixture.ts';

/** Use the installed owner registry and native admission. Drive individual
 * units synchronously so the fixture can interpose a real rollback. */
export async function accountCopyFixture(f: CustodyFixture, client: WorkClient) {
  const module = KERNEL_WORK_MODULES.find(({ name }) => name === 'shared_history');
  if (!module) throw new Error('Default shared History registration missing');
  const { pool, url: databaseUrl } = f.db;
  const installed: HistoryRegistry[] = [];
  const work = await composeWork(
    [
      module,
      {
        name: 'custody_registry_observer',
        register(context) {
          if (context.history) installed.push(context.history);
        },
      },
    ],
    { pool, client, databaseUrl },
  );
  const registry = installed[0];
  if (!registry) throw new Error('Native History registry missing');
  const clock = () => new Date();
  const digest = registry.digest();
  await pool.query(
    `INSERT INTO core.history_registry(singleton,digest,gaps) VALUES(true,$1,$2)
     ON CONFLICT(singleton) DO UPDATE SET digest=EXCLUDED.digest,gaps=EXCLUDED.gaps,
       generation=core.history_registry.generation+CASE WHEN core.history_registry.digest<>EXCLUDED.digest THEN 1 ELSE 0 END`,
    [digest, JSON.stringify(registry.gaps())],
  );
  const select = () => advanceSelectedHistoryOriginal({ pool, client, registry, clock, env: {} });
  return {
    ...work,
    select,
    receive: () => advanceDueAccountCopy(pool, registry, clock),
    async admitted(accountId: string, home: number) {
      const job = (
        await pool.query<{ job_id: string }>(
          `UPDATE core.preference_history_job j SET registry_digest=r.digest,registry_generation=r.generation
         FROM core.history_registry r WHERE r.singleton AND r.digest=$1 AND j.account_route=$2 AND j.account_id=$3
           AND j.barrier_id=j.account_id AND j.scan_partition=0 AND j.phase='scan' RETURNING job_id`,
          [digest, routeOf(accountId), accountId],
        )
      ).rows[0];
      if (!job) throw new Error('Native History admission missing');
      for (let partition = 0; partition < home; partition++)
        expect(await select()).toEqual({ state: 'more', gap: null });
      return job.job_id;
    },
  };
}
