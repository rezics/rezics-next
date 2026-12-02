import type { PoolClient } from 'pg';
import { Value } from 'typebox/value';
import { ACCESS_EVENTS } from '../access/events.ts';
import { preferMessagingOwner } from '../access/gates/messaging-admission.ts';
import { withBoundedCommandConnection } from '../database/pool.ts';
import { purgeMessagingAccountPage, purgeRetiredConversationPage } from '../messaging/retention.ts';
import { routeOf } from '../route/route.ts';
import type { WorkModule } from '../work/registry.ts';

const tombstoned = 'com.rezics.access.account-tombstoned.v1';

export const messagingRetentionWorkModule: WorkModule = {
  name: 'messaging-retention',
  register(context) {
    const page = <T>(work: (client: PoolClient) => Promise<T>) =>
      withBoundedCommandConnection(context.pool, Date.now() + 10_000, async (client) => {
        await client.query('BEGIN');
        const value = await work(client);
        await client.query('COMMIT');
        return value;
      });

    context.addEffects([
      {
        name: 'messaging_erasure',
        types: [tombstoned],
        async run(event) {
          if (
            event.type !== tombstoned ||
            !Value.Check(ACCESS_EVENTS()[tombstoned], event.data) ||
            event.subject !== event.data.accountId
          )
            throw new TypeError('Invalid Messaging erasure tombstone event');
          const { accountId } = event.data;
          const route = routeOf(accountId);
          if (route === null) throw new TypeError('Invalid Messaging erasure account');
          while (
            !(await page((client) =>
              purgeMessagingAccountPage(client, route, accountId, (candidates) =>
                preferMessagingOwner(client, candidates),
              ),
            ))
          ) {
            // Each page commits before this tracked Account effect is allowed to settle.
          }
        },
      },
    ]);

    context.addService(() => {
      let stopped = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let active: Promise<void> = Promise.resolve();
      const tick = () => {
        active = (async () => {
          let delay = 30_000;
          try {
            if (await page(purgeRetiredConversationPage)) delay = 25;
          } catch (error) {
            console.error('Messaging retention page failed', error);
          } finally {
            if (!stopped) timer = setTimeout(tick, delay);
          }
        })();
      };
      timer = setTimeout(tick, 30_000);
      return {
        async stop() {
          stopped = true;
          clearTimeout(timer);
          await active;
        },
      };
    });
  },
};
