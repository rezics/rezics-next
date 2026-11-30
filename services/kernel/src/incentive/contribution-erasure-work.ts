import { Value } from 'typebox/value';
import { ACCESS_EVENTS } from '../access/events.ts';
import { eraseContributionTrackV1 } from '../progression/contribution-erasure.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { WorkContext, WorkModule } from '../work/registry.ts';

const tombstone = 'com.rezics.access.account-tombstoned.v1';

/** Finish this bounded owner purge before the Account erasure frontier can pass the tombstone. */
export const contributionErasureWorkModule = {
  name: 'contribution_erasure',
  register({ addNativeEffects }: Pick<WorkContext, 'addNativeEffects'>) {
    if (!addNativeEffects) throw new Error('Contribution erasure requires native effect admission');
    addNativeEffects([
      {
        name: 'contribution_erasure',
        types: [tombstone],
        delivery: 'native',
        async admit(tx, event) {
          if (event.type !== tombstone || !Value.Check(ACCESS_EVENTS()[tombstone], event.data))
            throw new TypeError('Invalid contribution erasure tombstone');
          const { accountId } = event.data;
          const route = routeOf(accountId);
          const origin = /^urn:rezics:log:(0|[1-9][0-9]{0,3})\.([1-9][0-9]{0,9})$/.exec(event.source);
          const partition = Number(origin?.[1]);
          const epoch = Number(origin?.[2]);
          if (
            route === null ||
            partition !== partitionOf(route) ||
            epoch > 2147483647 ||
            event.subject !== accountId ||
            event.specversion !== '1.0' ||
            event.datacontenttype !== 'application/json' ||
            routeOf(event.id) === null ||
            !/^[0-9]{19}$/.test(event.sequence) ||
            BigInt(event.sequence) < 1n ||
            BigInt(event.sequence) > 9223372036854775807n
          )
            throw new TypeError('Invalid contribution erasure envelope');

          const terminal = await tx.query(
            `SELECT 1 FROM access.account a JOIN access.erasure e USING (route, account_id)
             WHERE a.route = $1 AND a.account_id = $2 AND a.state = 'deleted' AND a.authn_fenced
               AND EXISTS (
                 SELECT 1 FROM core.outbox o
                 WHERE o.partition_no = $3 AND o.position = $4 AND o.epoch = $5 AND o.id = $6
                   AND o.type = 'com.rezics.access.account-tombstoned.v1' AND o.payload_state = 'present'
                   AND o.subject = a.account_id::text AND o.data = $7::jsonb
               )
             FOR SHARE OF a`,
            [route, accountId, partition, event.sequence, epoch, event.id, JSON.stringify(event.data)],
          );
          if (terminal.rowCount !== 1) return;

          await tx.query('DELETE FROM incentive.first_post WHERE account_id = $1', [accountId]);
          await eraseContributionTrackV1(tx, accountId);
        },
      },
    ]);
  },
} satisfies WorkModule;
