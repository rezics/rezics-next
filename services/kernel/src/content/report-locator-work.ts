import { PARTITIONS } from '../route/route.ts';
import { startPageService, type WorkContext } from '../work/registry.ts';
import { coordinateContentEffect } from './effect-source.ts';
import {
  createReportLocatorInstallationEffect,
  installReportLocatorPage,
  REPORT_LOCATOR_WINDOW,
  reportLocatorSources,
} from './report-locator-installation.ts';

/** Visit each source once before returning to a failed or unfinished home.
 * Only the sealed cut and its journal own progress. Restarting the walk can
 * repeat an acknowledged home but cannot infer coverage from an empty page. */
export function registerReportLocatorWork(context: Pick<WorkContext, 'pool' | 'addEffects' | 'addService'>): void {
  const { pool } = context;
  context.addEffects([coordinateContentEffect(pool, createReportLocatorInstallationEffect(pool))]);
  context.addService(() => {
    let first = 0;
    let sources: number[] = [];
    let deferred: number[] = [];
    return startPageService(
      pool,
      { consumer: 'content_report_locator_installation', activeMs: 0, idleMs: 30_000, retryMs: 1_000 },
      async () => {
        if (!sources.length) {
          if (first < PARTITIONS) {
            sources = await reportLocatorSources(pool, first);
            first += REPORT_LOCATOR_WINDOW;
            return true;
          }
          if (!deferred.length) return false;
          sources = deferred;
          deferred = [];
        }
        const partition = sources.pop()!;
        let complete = false;
        try {
          complete = (await installReportLocatorPage(pool, partition)).complete;
        } finally {
          if (!complete) deferred.push(partition);
        }
        return true;
      },
    );
  });
}
