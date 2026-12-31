import type { Pool } from 'pg';
import { systemClock } from '../../clock.ts';
import type { WorkClient } from '../../work/client.ts';
import type { HistoryRegistry } from '../contract/index.ts';
import { advanceDueAccountCopy } from './account-copy-work.ts';
import { advanceInstalledHistoryCoverage, installHistoryRegistry } from './installed.ts';
import { admitSharedHistory, advanceHistoryAcknowledgement } from './shared-history.ts';
import { advanceSelectedHistoryOriginal } from './work.ts';

/** The issuer never selects a Main family or registers a Kernel workflow. */
export function installPlatformHistory(pool: Pool) {
  return installHistoryRegistry(pool, 'platform');
}

export function createPlatformHistoryPages(
  pool: Pool,
  env: Readonly<Record<string, string | undefined>>,
  registry: () => Promise<HistoryRegistry>,
  client: () => Promise<WorkClient>,
) {
  return {
    admitSharedHistory,
    coverage: async () => advanceInstalledHistoryCoverage(pool, await registry()),
    accountCopy: async () => advanceDueAccountCopy(pool, await registry(), systemClock),
    async original() {
      const installed = await registry();
      const result = await advanceSelectedHistoryOriginal({
        pool,
        env,
        registry: installed,
        client: await client(),
        clock: systemClock,
      });
      return result !== null;
    },
    acknowledge: async () => advanceHistoryAcknowledgement(pool, await registry()),
  };
}
