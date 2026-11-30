import { DBOS } from '@dbos-inc/dbos-sdk';
import type { CloudEvent } from '../events/log.ts';
import { enqueueWorkIntent, WORK_APPLICATION } from '../work/client.ts';
import type { WorkContext, WorkModule } from '../work/registry.ts';
import {
  createFirstPostBinding,
  openingPublicationEvent,
  openingPublicationLocator,
  type FirstPostBindingPorts,
  type OpeningPublicationLocator,
} from './first-post-binding.ts';

const workflowName = 'incentive.firstPost';

export interface FirstPostTrial {
  ports: FirstPostBindingPorts;
  /** A cheap prefilter using already validated event data. Durable admission is checked separately. */
  selectsPublication(event: CloudEvent): boolean;
}

/** A host without an explicitly configured trial registers no consumer or reward workflow. */
export function firstPostWorkModule(selectTrial: (context: WorkContext) => FirstPostTrial | null): WorkModule {
  return {
    name: 'incentive',
    register(context) {
      const trial = selectTrial(context);
      if (trial === null) return;
      if (!context.addNativeEffects) throw new Error('Incentive requires native effect admission');
      const binding = createFirstPostBinding(context.pool, trial.ports);
      const run = DBOS.registerStep((locator: OpeningPublicationLocator) => binding.run(locator), {
        name: 'incentive.firstPost.step',
        retriesAllowed: true,
        intervalSeconds: 1,
        backoffRate: 2,
        maxAttempts: 10,
      });
      DBOS.registerWorkflow(async (locator: OpeningPublicationLocator) => run(locator), { name: workflowName });
      context.addNativeEffects([
        {
          name: 'incentive_first_post',
          types: [openingPublicationEvent],
          delivery: 'native',
          async admit(tx, event) {
            if (!trial.selectsPublication(event)) return;
            const locator = openingPublicationLocator(event);
            await enqueueWorkIntent(context.client, tx, {
              queue: 'effects',
              workflowName,
              workflowId: `${WORK_APPLICATION}:${workflowName}:${locator.eventId}`,
              queuePartitionKey: String(locator.partition),
              input: { accounts: [] },
              arguments: [locator],
            });
          },
        },
      ]);
    },
  };
}
