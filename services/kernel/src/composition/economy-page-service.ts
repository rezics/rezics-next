import { retireWorkSchedule, startPageService, type WorkContext } from '../work/registry.ts';

export type EconomyPage = () => Promise<boolean>;

export async function retireEconomySchedules(
  context: WorkContext,
  schedules: readonly (readonly [name: string, workflow: string])[],
) {
  for (const [scheduleName, workflowName] of schedules)
    await retireWorkSchedule(context, {
      scheduleName,
      workflowName,
      schedule: '*/10 * * * * *',
      queueName: 'maintenance',
    });
}

export function registerEconomyPage(context: WorkContext, consumer: string, step: EconomyPage, idleMs = 10_000) {
  context.addService(() => startPageService(context.pool, { consumer, idleMs, activeMs: 10, retryMs: 1000 }, step));
}
