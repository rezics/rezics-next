import type { Pool } from 'pg';
import { withConnection } from '../database/pool.ts';
import { retireWorkSchedule, startPageService, type WorkContext } from '../work/registry.ts';
import claimSlot from './maintenance-slot.sql';

const schedules = {
  book_cards: {
    scheduleName: 'semantic.bookCards.every-10-seconds',
    workflowName: 'semantic.bookCards.warm',
    seconds: 10,
    pages: 1,
    attempts: 1,
  },
  context_directory: {
    scheduleName: 'semantic.contextDirectory.prepare',
    workflowName: 'semantic.contextDirectory.prepare',
    seconds: 60,
    pages: 100,
    attempts: 3,
  },
  identity_scopes: {
    scheduleName: 'semantic.identityScopes.every-minute',
    workflowName: 'semantic.identityScopes.repair',
    seconds: 60,
    pages: 16,
    attempts: 3,
  },
} as const;
type Task = keyof typeof schedules;
type Page = () => Promise<boolean>;

/** A page returning true can spend the next page in this interval. Failures
 * retain the current page until its attempts are spent. Only native cursors
 * survive a worker exit, including partial work at the end of an interval. */
export function createSemanticMaintenancePoll(
  pool: Pool,
  task: Task,
  nextPage: () => Page,
  now: () => number,
): Page {
  const { seconds, pages, attempts } = schedules[task];
  const period = seconds * 1_000;
  const nextTick = () => (Math.floor(now() / period) + 1) * period;
  let due = nextTick();
  let remaining = 0;
  let page: Page | undefined;
  let failed = 0;
  let retryAt = 0;
  return async () => {
    if (!remaining) {
      if (now() < due) return false;
      // Release the claim connection before any local or cross-home command.
      const row = await withConnection(pool, (client) => claimSlot.run(client, { task, seconds }));
      due = nextTick();
      if (!row?.claimed) return false;
      remaining = pages;
    }
    if (now() < retryAt) return false;
    retryAt = 0;
    page ??= nextPage();
    try {
      remaining = (await page()) ? remaining - 1 : 0;
    } catch (error) {
      if (++failed < attempts) retryAt = now() + failed * 1_000;
      else {
        remaining = 0;
        page = undefined;
        failed = 0;
      }
      throw error;
    }
    page = undefined;
    failed = 0;
    return remaining > 0;
  };
}

export async function registerSemanticMaintenance(context: WorkContext, task: Task, nextPage: () => Page) {
  const { scheduleName, workflowName, seconds } = schedules[task];
  await retireWorkSchedule(context, {
    scheduleName,
    workflowName,
    schedule: seconds === 10 ? '*/10 * * * * *' : '* * * * *',
    queueName: 'maintenance',
  });
  if (context.drainOriginals || context.client.preserveSchedules) return;
  context.addService(() =>
    startPageService(
      context.pool,
      { consumer: 'semantic_' + task, activeMs: 1, idleMs: 1_000, retryMs: 1_000 },
      createSemanticMaintenancePoll(context.pool, task, nextPage, Date.now),
    ),
  );
}
