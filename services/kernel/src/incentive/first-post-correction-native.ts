import type { Pool } from 'pg';
import { LifecycleDeniedError } from '../access/contract/errors.ts';
import type { KernelClock } from '../clock.ts';
import { runOperationalTransaction } from '../command/operational.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { WorkClient } from '../work/client.ts';
import type { FirstPostCorrectionWriter } from './first-post-correction.ts';

/** Hold the native active-account fence for each correction write, independently of reward grants. */
export function createNativeFirstPostCorrectionWriter(
  pool: Pool,
  workClient: WorkClient,
  deadline: number,
  clock: KernelClock,
): FirstPostCorrectionWriter {
  return async (accountId, apply) => {
    const route = routeOf(accountId);
    if (route === null) throw new TypeError('Invalid first-post correction recipient');
    try {
      return await runOperationalTransaction(
        pool,
        {
          partition: partitionOf(route),
          kind: 'incentive.firstPostCorrection',
          accounts: [accountId],
          mode: 'work-step',
          workClient,
          deadline,
          clock,
        },
        apply,
      );
    } catch (error) {
      if (error instanceof LifecycleDeniedError) return null;
      throw error;
    }
  };
}
