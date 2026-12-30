import type { Pool } from 'pg';
import { mainReconciliation, hasUnsettledMain } from '../command/main-reconciliation.ts';
import { verifyMainDatabase } from '../command/main-stage.ts';
import { verifyPlatformDecisions, platformMainAuthority } from './main-authority.ts';

/** Only after independent latest-WAL verification with both stores isolated.
 * Always start at the head. An uninstalled acceptance with missing Main evidence
 * stays pending even if Main has no prepared transactions or visible deliveries. */
export async function reconcileRestoredMain(
  main: Pool,
  platform: Pool,
  deadline: number,
): Promise<{ state: 'pending' | 'complete' }> {
  await verifyMainDatabase(main, deadline);
  const state = await verifyPlatformDecisions(platform, deadline);
  if (!state.enrolled) {
    // A never-enrolled issuer may have no decisions. It cannot safely answer
    // a first-attempt recovery for a Main restored from another installation.
    if (state.pending || (await hasUnsettledMain(main, deadline)))
      throw new Error('Main recovery requires the enrolled Platform issuer');
    return { state: 'complete' };
  }
  const recovery = mainReconciliation(main, platformMainAuthority(platform));
  if ((await recovery.settle(deadline, true)) || (await recovery.acknowledge(deadline))) return { state: 'pending' };
  return { state: !state.pending ? 'complete' : 'pending' };
}
