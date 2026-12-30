import type { Pool } from 'pg';
import { noEffect, runCommand, type CommandTransaction } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { closeErasureFence, lockErasureFence } from './erasure-fence.ts';
import { erasureEvent } from './erasure-event.ts';
import closure from './account-erasure-closure.sql';
import sources from './account-erasure-native.sql';
import placement from './erasure-placement.sql';
import observed from './account-erasure-observed.sql';
import releasePrincipal from './account-erasure-proof-principal.sql';
import upsertMember from './member-locator-upsert.sql';
import upsertParty from './party-locator-upsert.sql';
import upsertRevision from './revision-locator-insert.sql';

type Key = { route: number; account_id: string };
const unavailable = () => Object.assign(new Error('Community owner proof is unavailable'), {
  name: 'CommunityErasureProducerUnavailableError',
});

export async function communityEvidence(tx: CommandTransaction, key: Key) {
  if (!(await placement.run(tx, {})) || !(await lockErasureFence(tx, key.account_id))) throw unavailable();
  const status = await closure.run(tx, key);
  if (!status) throw unavailable();
  const roles = await sources.run(tx, key);
  const applicable = !!(roles.length || status.memberships || status.revisions || status.records || status.notices ||
    status.late || status.earliest);
  return { ...status, roles, applicable };
}

/** Authoritative reverse seeks also recover a missed effect. Stage exact keys
 * under the closed account fence before entering any owner transaction.
 * If this page commits and the reply is lost, the sticky observation survives. */
export async function captureCommunitySources(pool: Pool, key: Key, clock: () => Date) {
  const { route, account_id } = key;
  const { value: principals } = await runCommand(
    pool,
    { partition: partitionOf(route), maintenance: true, clock },
    async (tx) => {
      await closeErasureFence(tx, account_id);
      const { roles, applicable } = await communityEvidence(tx, key);
      if (applicable) await observed.run(tx, key);
      for (const row of roles) {
        const { owner_route, owner_id, kind } = row;
        if (!row.key || !owner_id || !kind || routeOf(owner_id) !== owner_route || !row.due_at)
          throw unavailable();
        if (kind === 'membership') {
          await upsertMember.run(tx, { ...key, realm_route: owner_route, realm_id: owner_id });
        } else if (kind === 'revision') {
          await upsertRevision.run(tx, { ...key, owner_route, owner_id, kind: 'realm', revision_id: row.key });
        } else if (kind !== 'principal') {
          await upsertParty.run(tx, { ...key, kind, owner_route, owner_id, due_at: row.due_at, key: row.key });
        }
      }
      return {
        value: roles.filter((row) => row.kind === 'principal' && row.related !== account_id),
        events: [erasureEvent()],
      };
    },
  );
  for (const row of principals) {
    if (!row.owner_id || !row.related || !row.key || routeOf(row.owner_id) !== row.owner_route) throw unavailable();
    const input = { ...row, account_id, owner_id: row.owner_id, key: row.key, related: row.related };
    await runCommand(pool, { partition: partitionOf(row.owner_route), maintenance: true, clock }, async (tx) => {
      await tx.query("SELECT set_config('community.erasure_account', $1, true)", [account_id]);
      const changed = await releasePrincipal.run(tx, input);
      return changed ? { value: null, events: [erasureEvent()] } : noEffect(null);
    });
  }
}
