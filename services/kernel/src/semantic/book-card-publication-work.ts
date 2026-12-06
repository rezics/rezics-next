import { DBOS } from '@dbos-inc/dbos-sdk';
import type { WorkContext } from '../work/registry.ts';
import { warmBookCardPublicationPage } from './book-card-publication-store.ts';

const workflowName = 'semantic.bookCards.warm';

export async function registerBookCardPublicationWork(
  context: WorkContext,
  ...publication: Parameters<typeof warmBookCardPublicationPage>
) {
  const page = DBOS.registerStep(() => warmBookCardPublicationPage(...publication), {
    name: 'semantic.bookCards.warmPage',
  });
  DBOS.registerWorkflow(async () => page(), { name: workflowName });
  if (context.drainOriginals) return;
  await context.client.applySchedules([
    {
      scheduleName: 'semantic.bookCards.every-10-seconds',
      workflowName,
      schedule: '*/10 * * * * *',
      queueName: 'maintenance',
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
  ]);
}
