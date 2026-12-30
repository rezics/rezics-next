import { erasureEvent } from './erasure-event.ts';
import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import { noEffect, runCommand } from '../command/command.ts';
import { withConnection } from '../database/pool.ts';
import type { Effect } from '../events/effects.ts';
import { readPartition } from '../partition/partition.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { COMMUNITY_EVENTS } from './events.ts';
import realmAuthor from './revision-locator-read-realm.sql';
import insert from './revision-locator-insert.sql';
import eraseRevision from './account-erasure-revisions-realm.sql';
import { lockErasureFence } from './erasure-fence.ts';
import { noteCommunityLate, recoverCommunityLate } from './erasure-late.ts';
import { resolveLateErasureItem } from './domain-ports.ts';

const types = [
  'com.rezics.community.realm.created.v1',
  'com.rezics.community.realm.updated.v1',
  'com.rezics.community.realm.address-changed.v1',
] as const;

/** Resolve one immutable revision on its owner route, release it, then index in its author's partition. */
export function createRevisionLocatorEffect(pool: Pool): Effect {
  return {
    name: 'community_revision_locator',
    types: [...types],
    async run(event) {
      const type = event.type as (typeof types)[number];
      if (!types.includes(type) || !Value.Check(COMMUNITY_EVENTS()[type], event.data))
        throw new TypeError('Invalid revision locator source payload');
      const data = event.data as { realmId: string; revisionId: string };
      const ownerId = data.realmId;
      const ownerRoute = routeOf(ownerId);
      const source = /^urn:rezics:log:(\d+)\.([1-9][0-9]*)$/.exec(event.source);
      if (
        ownerRoute === null ||
        routeOf(data.revisionId) !== ownerRoute ||
        !source ||
        Number(source[1]) !== partitionOf(ownerRoute) ||
        !Number.isSafeInteger(Number(source[2])) ||
        Number(source[2]) > 2147483647 ||
        !/^\d{19}$/.test(event.sequence) ||
        BigInt(event.sequence) < 1n ||
        BigInt(event.sequence) > 9223372036854775807n ||
        event.subject !== ownerId
      )
        throw new TypeError('Invalid revision locator source envelope');
      const kind = 'realm';
      const author = await withConnection(pool, async (client) => {
        const anchor = await readPartition(client, partitionOf(ownerRoute));
        if (!anchor || anchor.writeState === 'moved') throw new Error('Revision partition is unavailable');
        const statement = realmAuthor;
        return statement.run(client, { route: ownerRoute, owner_id: ownerId, revision_id: data.revisionId });
      });
      if (!author) throw new Error('Committed community revision is missing');
      const accountId = author.author;
      const locator = `revision:${data.revisionId}:${event.id}`;
      if (!accountId) return recoverCommunityLate(pool, locator, []);
      const route = routeOf(accountId);
      if (route === null) throw new TypeError('Invalid revision author identity');
      const result = await runCommand<boolean>(
        pool,
        {
          maintenance: true,
          partition: partitionOf(route),
        },
        async (tx) => {
          if (await lockErasureFence(tx, accountId)) {
            await noteCommunityLate(tx, accountId, locator);
            return { value: true, events: [erasureEvent()] };
          }
          const parameters = {
            route,
            account_id: accountId,
            kind,
            owner_route: ownerRoute,
            owner_id: ownerId,
            revision_id: data.revisionId,
          };
          const result = await tx.query(
            insert.sql,
            insert.params.map((name) => parameters[name as keyof typeof parameters]),
          );
          if (result.rowCount === 0) return noEffect(false);
          return {
            value: false,
            events: [erasureEvent()],
          };
        },
      );
      if (!result.value) return;
      await runCommand(pool, { partition: partitionOf(ownerRoute), maintenance: true }, async (tx) => {
        await tx.query("SELECT set_config('community.erasure_account', $1, true)", [accountId]);
        const key = { route: ownerRoute, owner_id: ownerId, revision_id: data.revisionId, account_id: accountId };
        await eraseRevision.run(tx, key);
        const verified = await realmAuthor.run(tx, key);
        if (!verified || verified.author !== null) throw new Error('Late Realm revision remains attributed');
        return { value: null, events: [erasureEvent()] };
      });
      await resolveLateErasureItem({ pool }, { accountId, participant: 'community', locator });
    },
  };
}
