import type { Pool } from 'pg';
import { Value } from 'typebox/value';
import type { Effect } from '../events/effects.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { retireWorkSchedule, startPageService, type WorkContext } from '../work/registry.ts';
import { communityDeclaredEffects } from './adapters/effects.ts';
import type { CommunityAmbient } from './ambient.ts';
import { nativeCommunityEffect } from './effect-source.ts';
import { COMMUNITY_EVENTS } from './events.ts';
import { createRealmDiscoveryFrontierEffect } from './realm-discovery-frontier.ts';
import open from './worker-open.sql';
import { advanceCommunityWork } from './worker-pages.ts';
import wake from './worker-wake.sql';

const CHANGED = 'com.rezics.community.realm-discovery.changed.v1';

/** An event wakes the genuine log reader. The producer's contribution and
 * access checks are repeated by that reader on every subsequent page. */
function projectionEffect(pool: Pool): Effect {
  return {
    name: 'community_realm_discovery',
    types: [CHANGED],
    async run(event) {
      if (event.type !== CHANGED || !Value.Check(COMMUNITY_EVENTS()[CHANGED], event.data))
        throw new TypeError('Invalid Realm discovery wake');
      const { realmId } = event.data;
      const route = routeOf(realmId);
      if (
        route === null ||
        event.subject !== realmId ||
        !event.source.startsWith(`urn:rezics:log:${partitionOf(route)}.`)
      )
        throw new TypeError('Invalid Realm discovery wake identity');
      await wake.run(pool, { task: 'project', partition_no: partitionOf(route), locator: realmId });
    },
  };
}

export async function registerDiscoveryWork(context: WorkContext, ambient: CommunityAmbient): Promise<void> {
  const { pool, clock, client } = context;
  const effects = [
    ...(communityDeclaredEffects({ pool, clock, client }) as readonly Effect[]),
    projectionEffect(pool),
    createRealmDiscoveryFrontierEffect(pool, async ({ partition, obligation }) => {
      await wake.run(pool, { task: 'frontier', partition_no: partition, locator: obligation });
    }),
  ];
  if (!context.addNativeEffects) throw new Error('Community requires native admission');
  context.addNativeEffects(effects.map(nativeCommunityEffect));
  if (!context.drainOriginals) {
    await open.run(pool, {});
    await retireWorkSchedule(context, {
      scheduleName: 'community.member-count.every-10-minutes',
      workflowName: 'community.member-count.upkeep',
      schedule: '*/10 * * * *',
      queueName: 'maintenance',
    });
    await retireWorkSchedule(context, {
      scheduleName: 'community.realm-dependencies.every-minute',
      workflowName: 'community.realm-dependencies.upkeep',
      schedule: '* * * * *',
      queueName: 'maintenance',
    });
    await retireWorkSchedule(context, {
      scheduleName: 'community.discovery.expiry',
      workflowName: 'community.discovery.expire',
      schedule: '* * * * *',
      queueName: 'maintenance',
    });
  }
  const worker = {
    pool,
    clock,
    deadlineNow: ambient.deadlineNow,
    drain: !!context.drainOriginals,
    effects: new Map(effects.map((effect) => [effect.name, effect])),
  };
  context.addService(
    () =>
      startPageService(pool, { consumer: 'community_pages', activeMs: 0, idleMs: 250, retryMs: 1000 }, () =>
        advanceCommunityWork(worker),
      ),
    { servesOriginals: true },
  );
}
