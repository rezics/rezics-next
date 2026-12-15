import { DBOS } from '@dbos-inc/dbos-sdk';
import { PARTITIONS } from '../route/route.ts';
import { WORK_APPLICATION } from '../work/client.ts';
import type { WorkContext } from '../work/registry.ts';
import {
  createReportLocatorInstallationEffect,
  installReportLocatorPage,
  REPORT_LOCATOR_WINDOW,
  reportLocatorSources,
} from './report-locator-installation.ts';

export const REPORT_LOCATOR_INSTALL_WORKFLOW = 'content.report-locator.install';

/** The default supervisor resumes a single finite migration journal. Runtime
 * history requests never scan historical reports or drive maintenance themselves. */
export function registerReportLocatorWork(context: WorkContext): void {
  const retry = { retriesAllowed: true, maxAttempts: 11, intervalSeconds: 1, backoffRate: 2 };
  const window = DBOS.registerStep((first: number) => reportLocatorSources(context.pool, first), {
    name: 'content.report-locator.install-window',
    ...retry,
  });
  const page = DBOS.registerStep((partition: number) => installReportLocatorPage(context.pool, partition), {
    name: 'content.report-locator.install-page',
    ...retry,
  });
  DBOS.registerWorkflow(
    async () => {
      // DBOS addresses prior results by step number. An in-flight page result
      // cannot replay as a list of homes, so keep its full original sequence.
      const useCut = await DBOS.patch('content.report-locator.certified-empty');
      for (let first = 0; first < PARTITIONS; first += REPORT_LOCATOR_WINDOW) {
        const sources = useCut
          ? await window(first)
          : Array.from({ length: Math.min(REPORT_LOCATOR_WINDOW, PARTITIONS - first) }, (_, i) => first + i);
        for (const partition of sources) {
          while (!(await page(partition)).complete) {
            /* Each step checkpoints one acknowledged journal page. */
          }
        }
      }
    },
    { name: REPORT_LOCATOR_INSTALL_WORKFLOW },
  );
  context.addEffects([createReportLocatorInstallationEffect(context.pool)]);
  context.addService(async () => {
    await context.client.enqueue({
      applicationName: WORK_APPLICATION,
      workflowName: REPORT_LOCATOR_INSTALL_WORKFLOW,
      workflowID: `${REPORT_LOCATOR_INSTALL_WORKFLOW}:v1`,
      workflowIDReusePolicy: 'return-existing',
      queueName: 'maintenance',
    });
    return { async stop() {} };
  });
}
