import { DBOS } from '@dbos-inc/dbos-sdk';
import { readExplicitExposureGrant } from '../access/gates/catalogue.ts';
import { readMembershipWorkConfig } from '../access/membership-work-config.ts';
import { enqueueWorkIntent, WORK_APPLICATION } from '../work/client.ts';
import type { WorkContext, WorkModule } from '../work/registry.ts';
import { defaultAchievementNode } from './account-admission.ts';
import {
  createNativeAchievementPostObservation,
  type NativeAchievementFirstPostClaim,
} from './post-observation-native.ts';
import {
  achievementPostPublished,
  achievementPostSource,
  type AchievementPostPublicationLocator,
} from './post-observation.ts';

const workflowName = 'achievement.observePostPublication';

/** The host registers this worker for the private pilot. Incentive owns its independent opening workflow. */
export function achievementPostWorkModule(
  createFirstPostClaimReader: (context: WorkContext) => NativeAchievementFirstPostClaim,
  node = defaultAchievementNode,
): WorkModule {
  return {
    name: 'achievement-post-observation',
    register(context) {
      if (!context.addNativeEffects) throw new Error('Achievement requires native effect admission');
      const { pool, clock } = context;
      const { access } = context.getAuthorization();
      const { referenceKeys: tokens } = readMembershipWorkConfig(context.env);
      const observation = createNativeAchievementPostObservation(
        { pool, access, tokens, clock },
        createFirstPostClaimReader(context),
        node,
      );
      const step = DBOS.registerStep(
        async (locator: AchievementPostPublicationLocator) => {
          await observation.runPublication(locator, { deadline: Date.now() + 30_000 });
        },
        {
          name: `${workflowName}.step`,
          retriesAllowed: true,
          intervalSeconds: 1,
          backoffRate: 2,
          maxAttempts: 10,
        },
      );
      DBOS.registerWorkflow((locator: AchievementPostPublicationLocator) => step(locator), { name: workflowName });

      context.addNativeEffects([
        {
          name: 'achievement_post_observation',
          types: [achievementPostPublished],
          delivery: 'native',
          async admit(tx, event) {
            const source = achievementPostSource(event);
            if (!source) return;
            const { key, occurredAt, locator } = source;
            if (!(await readExplicitExposureGrant(tx, 'achievements', key.accountId, occurredAt))) return;
            await enqueueWorkIntent(context.client, tx, {
              queue: 'effects',
              workflowName,
              workflowId: `${WORK_APPLICATION}:${workflowName}:${locator.eventId}`,
              queuePartitionKey: `achievement-post:${locator.partition}`,
              input: { accounts: [] },
              arguments: [locator],
            });
          },
        },
      ]);
    },
  };
}
