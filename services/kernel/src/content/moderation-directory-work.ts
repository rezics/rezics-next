import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Pool } from 'pg';
import { startPageService, type WorkContext } from '../work/registry.ts';
import { maintainModerationDirectoryPage } from './moderation-directory-projection.ts';
import { registerContentPage } from './scheduled-page.ts';

export const MODERATION_DIRECTORY_WORKFLOW = 'content.moderation-directory.install';
const pageLimit = 16;

async function advance(pool: Pool) {
  return (await maintainModerationDirectoryPage(pool)).state === 'progress';
}

/** Startup and scheduled passes lock the same native cursor. An interrupted
 * attempt keeps its page budget until the database acknowledges the page. */
export function startModerationDirectoryInstallation(pool: Pool) {
  let remaining = pageLimit;
  return startPageService(
    pool,
    { consumer: 'content_moderation_directory_bootstrap', activeMs: 0, idleMs: 30_000, retryMs: 1_000 },
    async () => {
      if (remaining === 0) return false;
      remaining = (await advance(pool)) ? remaining - 1 : 0;
      return remaining > 0;
    },
  );
}

export function registerModerationDirectoryWork(context: WorkContext): void {
  const page = registerContentPage(() => advance(context.pool), {
    name: 'content.moderation-directory.install-page',
    retriesAllowed: true,
    intervalSeconds: 1,
    backoffRate: 2,
    maxAttempts: 11,
  });
  DBOS.registerWorkflow(
    async () => {
      for (let pages = 0; pages < pageLimit; pages++) if (!(await page())) return;
    },
    { name: MODERATION_DIRECTORY_WORKFLOW },
  );
  context.addService(async () => {
    await context.client.applySchedules([
      {
        scheduleName: 'content.moderation-directory.each-minute',
        workflowName: MODERATION_DIRECTORY_WORKFLOW,
        schedule: '* * * * *',
        queueName: 'maintenance',
        cronTimezone: 'UTC',
        automaticBackfill: false,
      },
    ]);
    return startModerationDirectoryInstallation(context.pool);
  });
}
