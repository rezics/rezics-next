import { DBOS } from '@dbos-inc/dbos-sdk';
import type { PoolClient } from 'pg';
import type { CloudEvent } from '../events/log.ts';
import { enqueueWorkIntent, WORK_APPLICATION } from '../work/client.ts';
import type { WorkContext, WorkModule } from '../work/registry.ts';
import {
  createFirstPostBinding,
  openingPublicationEvent,
  openingPublicationLocator,
  openingTakedownEvent,
  openingTakedownLocator,
  type FirstPostBindingPorts,
  type OpeningPublicationLocator,
} from './first-post-binding.ts';

const workflowName = 'incentive.firstPost';
const correctionWorkflowName = 'incentive.firstPostCorrection';
const retry = { retriesAllowed: true, intervalSeconds: 1, backoffRate: 2, maxAttempts: 10 };

export interface FirstPostTrial {
  ports: FirstPostBindingPorts;
  /** A cheap prefilter using already validated event data. Durable admission is checked separately. */
  selectsPublication(event: CloudEvent): boolean;
  correction?: {
    selects(client: PoolClient, event: CloudEvent): Promise<boolean>;
    run(locator: OpeningPublicationLocator): Promise<void>;
  };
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
        ...retry,
      });
      DBOS.registerWorkflow(async (locator: OpeningPublicationLocator) => run(locator), { name: workflowName });
      const correction = trial.correction;
      if (correction) {
        const withdraw = DBOS.registerStep((locator: OpeningPublicationLocator) => correction.run(locator), {
          name: 'incentive.firstPostCorrection.step',
          ...retry,
        });
        DBOS.registerWorkflow(async (locator: OpeningPublicationLocator) => withdraw(locator), {
          name: correctionWorkflowName,
        });
      }
      context.addNativeEffects([
        {
          name: 'incentive_first_post',
          types: correction ? [openingPublicationEvent, openingTakedownEvent] : [openingPublicationEvent],
          delivery: 'native',
          async admit(tx, event) {
            const isPublication = event.type === openingPublicationEvent;
            const selected = isPublication ? trial.selectsPublication(event) : await correction?.selects(tx, event);
            if (!selected) return;
            const locator = isPublication ? openingPublicationLocator(event) : openingTakedownLocator(event);
            const workflow = isPublication ? workflowName : correctionWorkflowName;
            await enqueueWorkIntent(context.client, tx, {
              queue: 'effects',
              workflowName: workflow,
              workflowId: `${WORK_APPLICATION}:${workflow}:${locator.eventId}`,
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
