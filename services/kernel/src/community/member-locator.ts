import { waitForCommunitySource } from './effect-wait.ts';
import { noteCommunityLate, recoverCommunityLate } from './erasure-late.ts';
import { lockErasureFence } from './erasure-fence.ts';
import remaining from './account-erasure-memberships-remaining.sql';
import readJob from './account-erasure-job.sql';
import { erasureEvent } from './erasure-event.ts';
import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import { noEffect, runCommand } from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import type { Effect } from '../events/effects.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { COMMUNITY_EVENTS } from './events.ts';
import { memberLocatorQuery } from './member-locator-query.ts';
import pending from './member-locator-pending.sql';
import upsert from './member-locator-upsert.sql';
import settle from './member-locator-settle.sql';

const sourceType = 'com.rezics.community.realm.membership.v1';
const terminalType = 'com.rezics.community.realm.membership.terminalized.v1';

/** Source checkouts end before the account command; source acknowledgement is a third checkout. */
export function createMemberLocatorEffect(pool: Pool): Effect {
  return {
    name: 'community_member_locator',
    types: [sourceType, terminalType],
    async run(event) {
      if (
        (event.type !== sourceType && event.type !== terminalType) ||
        !Value.Check(COMMUNITY_EVENTS()[event.type], event.data)
      )
        throw new TypeError('Invalid member locator source event');
      const data = event.data as {
        realmId: string;
        accountId: string;
        transactionId: string;
      };
      const realmRoute = routeOf(data.realmId)!;
      const accountRoute = routeOf(data.accountId)!;
      const source = /^urn:rezics:log:(\d+)\.([1-9][0-9]*)$/.exec(event.source);
      if (!source || Number(source[1]) !== partitionOf(realmRoute) || event.subject !== data.realmId)
        throw new TypeError('Invalid member locator source envelope');
      const args = {
        route: realmRoute,
        account_id: data.accountId,
        realm_id: data.realmId,
        transaction_id: data.transactionId,
      };
      const outstanding = await withConnection(pool, async (client) => {
        const anchor = await readPartition(client, partitionOf(realmRoute));
        if (!anchor || anchor.writeState === 'moved') throw new Error('Membership partition is unavailable');
        return (await memberLocatorQuery(client, pending, args)).rowCount;
      });
      const locator = `member:${data.transactionId}:${event.id}`;
      const finishLate = async () => {
        // A source intent precedes the account cursor. The native participant
        // still owns succession and every interval for this exact member.
        const remainingSource = async () => withConnection(pool, async (client) => {
          const anchor = await readPartition(client, partitionOf(realmRoute));
          if (!anchor || anchor.writeState === 'moved') throw new Error('Membership partition is unavailable');
          const status = await remaining.run(client, args);
          if (!status) throw new Error('Missing late membership evidence');
          return status.remaining;
        });
        while (await remainingSource()) await waitForCommunitySource(5);
        await recoverCommunityLate(pool, locator, []);
      };
      if (!outstanding) {
        const closed = await withConnection(pool, (tx) => readJob.run(tx, {
          route: accountRoute, account_id: data.accountId,
        }));
        if (closed) await finishLate();
        return;
      }
      const delivery = await runCommand<boolean>(
        pool,
        {
          maintenance: true,
          partition: partitionOf(accountRoute),
        },
        async (tx) => {
          const closed = !!(await lockErasureFence(tx, data.accountId));
          if (closed) {
            await noteCommunityLate(tx, data.accountId, locator);
            const job = await readJob.run(tx, { route: accountRoute, account_id: data.accountId });
            if (!job || job.phase === 'complete') return { value: true, events: [erasureEvent()] };
          }
          const written = await memberLocatorQuery(tx, upsert, {
            route: accountRoute,
            account_id: data.accountId,
            realm_route: realmRoute,
            realm_id: data.realmId,
          });
          if (!written.rowCount && !closed) return noEffect(false);
          return {
            value: closed,
            events: [erasureEvent()],
          };
        },
      );
      await runCommand(pool, { maintenance: true, partition: partitionOf(realmRoute) }, async (tx) => {
        const removed = await memberLocatorQuery(tx, settle, args);
        if (!removed.rowCount) return noEffect(null);
        return {
          value: null,
          events: [erasureEvent()],
        };
      });
      if (delivery.value) await finishLate();
    },
  };
}
