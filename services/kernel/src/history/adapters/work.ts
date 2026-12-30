import type { Pool } from 'pg';
import { registerHistoryFamilyCoverage } from './family-coverage-work.ts';
import type { WorkModule } from '../../work/registry.ts';
import type { WorkClient } from '../../work/client.ts';
import { withSelectedHistoryOriginal } from '../../access/identity-original-admission.ts';
import { sharedHistoryWorkModule as localHistoryWorkModule } from './shared-history-work.ts';
import { advanceSharedHistory } from '../application/shared.ts';
import { HistoryRegistry, type SharedHistoryResult } from '../contract/index.ts';

/** Preserve the delivered local minimizers and add the independent selected-family aggregate. */
export const sharedHistoryWorkModule: WorkModule = {
  name: 'shared_history',
  async register(context) {
    await localHistoryWorkModule.register(context);
    registerHistoryFamilyCoverage(context);
  },
};
export { sharedHistoryWorkModule as preferenceHistoryWorkModule };

/** The default worker's actual selected caller, independently of Source callback allocation. */
export function advanceSelectedHistoryOriginal(
  deps: Readonly<{
    pool: Pool;
    client: WorkClient;
    registry: HistoryRegistry;
    env: Readonly<Record<string, string | undefined>>;
    clock: () => Date;
  }>,
): Promise<SharedHistoryResult | null> {
  return withSelectedHistoryOriginal(deps, (jobId) => advanceSharedHistory(deps, jobId));
}
