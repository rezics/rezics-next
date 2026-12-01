import { Value } from 'typebox/value';
import { ACCESS_EVENTS } from '../access/events.ts';
import { withBoundedCommandConnection } from '../database/pool.ts';
import type { WorkModule } from '../work/registry.ts';
import { purgeAchievementAccountPage } from './erasure.ts';

const accountTombstoned = 'com.rezics.access.account-tombstoned.v1';

/** Accounts tracks this durable effect until every native page has committed. */
export const achievementErasureWorkModule: WorkModule = {
  name: 'achievement-erasure',
  register(context) {
    context.addEffects([
      {
        name: 'achievement_erasure',
        types: [accountTombstoned],
        async run(event) {
          if (
            event.type !== accountTombstoned ||
            !Value.Check(ACCESS_EVENTS()[accountTombstoned], event.data) ||
            event.subject !== event.data.accountId
          )
            throw new TypeError('Invalid Achievement erasure tombstone event');
          const { accountId } = event.data;
          while (true) {
            const page = await withBoundedCommandConnection(context.pool, Date.now() + 30_000, (client) =>
              purgeAchievementAccountPage(client, accountId),
            );
            if (page.status === 'complete') return;
          }
        },
      },
    ]);
  },
};
