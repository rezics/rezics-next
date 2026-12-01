import { Value } from 'typebox/value';
import { ACCESS_EVENTS } from '../access/events.ts';
import { withBoundedCommandConnection } from '../database/pool.ts';
import { CHECK_IN_ERASURE_PAGE_SIZE, purgeCheckInXpPage } from '../progression/check-in-erasure.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import type { WorkModule } from '../work/registry.ts';

const accountTombstoned = 'com.rezics.access.account-tombstoned.v1';

/** Purge one committed page after the native Account fence. A replay starts at the remaining prefix. */
export async function purgeCheckInAccountPage(
  client: AccessClient,
  accountId: string,
): Promise<{ status: 'pending' | 'complete'; changed: number }> {
  const route = routeOf(accountId);
  if (route === null) throw new TypeError('Invalid Check-in erasure account');

  await client.query('BEGIN');
  try {
    const terminal = await client.query(
      `SELECT 1 FROM access.erasure e JOIN access.account a USING (route, account_id)
       WHERE e.route = $1 AND e.account_id = $2 AND a.state = 'deleted' AND a.authn_fenced
       FOR UPDATE OF e`,
      [route, accountId],
    );
    if (terminal.rowCount !== 1) throw new Error('Check-in erasure requires a committed Account tombstone');

    const attendance = await client.query(
      `DELETE FROM incentive.scope_check_in AS attendance USING (
         SELECT account_id, scope_id FROM incentive.scope_check_in
         WHERE account_id = $1 ORDER BY scope_id LIMIT $2 FOR UPDATE
       ) AS page
       WHERE (attendance.account_id, attendance.scope_id) = (page.account_id, page.scope_id)`,
      [accountId, CHECK_IN_ERASURE_PAGE_SIZE],
    );
    const checkedIn = attendance.rowCount ?? 0;
    const { entries, totals } = await purgeCheckInXpPage(client, accountId);
    await client.query('COMMIT');
    return {
      status: Math.max(checkedIn, entries, totals) === CHECK_IN_ERASURE_PAGE_SIZE ? 'pending' : 'complete',
      changed: checkedIn + entries + totals,
    };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

/** The Account frontier tracks the effect until all Check-in and XP pages commit. */
export const checkInErasureWorkModule: WorkModule = {
  name: 'check-in-erasure',
  register(context) {
    context.addEffects([
      {
        name: 'check_in_erasure',
        types: [accountTombstoned],
        async run(event) {
          if (
            event.type !== accountTombstoned ||
            !Value.Check(ACCESS_EVENTS()[accountTombstoned], event.data) ||
            event.subject !== event.data.accountId
          )
            throw new TypeError('Invalid Check-in erasure tombstone');

          const { accountId } = event.data;
          while (true) {
            const page = await withBoundedCommandConnection(context.pool, Date.now() + 30_000, (client) =>
              purgeCheckInAccountPage(client, accountId),
            );
            if (page.status === 'complete') return;
          }
        },
      },
    ]);
  },
};
