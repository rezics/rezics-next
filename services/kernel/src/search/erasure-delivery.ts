import { nativeSourceQuery } from '../database/native-source-query.ts';
import { readErasureStatus } from '../access/erasure.ts';
import { noEffect, runCommand } from '../command/command.ts';
import { jsonParameter } from '../database/json.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import type { NativeEffect } from '../events/effects.ts';
import { cappedDeadlineFor } from '../request/deadline.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { startPageService, type WorkContext } from '../work/registry.ts';
import { searchHandoff } from './native-handoff.ts';
import admit from './erasure-admit.sql';
import claim from './erasure-claim.sql';
import personal from './erasure-personal.sql';
import finishPersonal from './erasure-personal-complete.sql';
import schedule from './erasure-reschedule.sql';
import type { SearchErasureProgress } from './erasure.ts';
import { trendingSearchStore } from './trending-searches.ts';

const tombstone = 'com.rezics.access.account-tombstoned.v1';
const lifetime = {
  deadlineError: () => new Error('Search erasure delivery expired'),
  isUncertainSettledQueryError: () => true,
};

function effect(name: 'search_account_erasure' | 'search_erasure'): NativeEffect {
  return searchHandoff({
    name,
    types: [tombstone],
    delivery: 'native',
    async admit(client, event, slot) {
      if (!slot) throw new Error('Search erasure requires the original event slot');
      const data = event.data;
      const account = data && typeof data === 'object' && 'accountId' in data ? data.accountId : null;
      const route = typeof account === 'string' ? routeOf(account) : null;
      const { envelope, eventSeq } = slot;
      if (
        event.type !== tombstone ||
        typeof account !== 'string' ||
        route === null ||
        account !== event.subject ||
        envelope.partition !== partitionOf(route) ||
        !Number.isInteger(envelope.epoch) ||
        envelope.epoch < 1 ||
        envelope.epoch > 2147483647 ||
        envelope.position < 1n ||
        envelope.position > 9223372036854775807n ||
        event.source !== `urn:rezics:log:${envelope.partition}.${envelope.epoch}` ||
        event.specversion !== '1.0' ||
        event.datacontenttype !== 'application/json' ||
        routeOf(event.id) === null ||
        event.sequence !== envelope.position.toString().padStart(19, '0') ||
        !Number.isFinite(Date.parse(event.time))
      )
        throw new TypeError('Invalid Search erasure envelope');
      const received = await admit.run(client, {
        home: envelope.partition,
        account_id: account,
        route,
        epoch: envelope.epoch,
        sequence: eventSeq,
        position: envelope.position,
        event_id: event.id,
        time: event.time,
        data: jsonParameter(data),
        personal: name === 'search_account_erasure',
      });
      if (!received?.received) throw new Error('Search requires the original committed account tombstone');
    },
  });
}

type Turn = NonNullable<Awaited<ReturnType<typeof claim.run>>> & { attempt: string };

async function erasePersonal(context: WorkContext, job: Turn, deadline: number) {
  const { home, account_id, version, at, attempt } = job;
  const route = routeOf(account_id);
  if (route === null || home !== partitionOf(route)) throw new Error('Search erasure home changed');
  const key = { home, account_id, version, at, attempt, route };
  const options = { maintenance: true, partition: home, deadline } as const;
  const owner = await runCommand(context.pool, options, async (tx) => {
    const status = await readErasureStatus(tx, account_id);
    if (!status || !status.participants.search || status.version !== version)
      throw new Error('Search erasure requires its committed obligation');
    return noEffect(!!(await nativeSourceQuery(tx, personal, key)));
  });
  if (!owner.value) return;
  // Removing the first indexed page leaves the next one at the same lower bound.
  // The permanent barrier and term recount commit before personal completion.
  const trends = trendingSearchStore(context.pool, context.clock);
  if ((await trends.withdraw('account', account_id, deadline)).value !== 'complete') return;
  await runCommand(context.pool, options, async (tx) => {
    await nativeSourceQuery(tx, finishPersonal, key);
    return noEffect(null);
  });
}

/** The existing header is the only job. A lost process leaves an expiring lease and
 * the original Source cursor. Neither its attempt nor a timer can authorize an ACK. */
export function registerSearchErasureDelivery(
  context: WorkContext,
  actions: {
    advance(account: string, deadline: number): Promise<SearchErasureProgress>;
    acknowledge(account: string, deadline: number): Promise<'complete' | 'retry'>;
  },
) {
  if (!context.addNativeEffects) throw new Error('Search requires native tombstone admission');
  context.addNativeEffects([effect('search_account_erasure'), effect('search_erasure')]);
  context.addService(() =>
    startPageService(context.pool, { consumer: 'search_erasure', activeMs: 5, idleMs: 250 }, async () => {
      const deadline = cappedDeadlineFor(5000);
      const next = await withBoundedReadConnection(context.pool, deadline, (client) => claim.run(client, {}), lifetime);
      if (!next) return false;
      if (!next.attempt) throw new Error('Search erasure lease is missing');
      const job = { ...next, attempt: next.attempt };
      let delay = 0;
      if (job.personal) {
        await erasePersonal(context, job, deadline);
      } else if (job.copies) {
        for (let page = 0; page < 8 && Date.now() < deadline; page++) {
          const { state, reason } = await actions.advance(job.account_id, deadline);
          if (state === 'complete') {
            if ((await actions.acknowledge(job.account_id, deadline)) === 'complete') return true;
            delay = 1;
            break;
          }
          if (state === 'pending') {
            delay =
              reason === 'source-unavailable' ||
              reason === 'population-unknown' ||
              reason === 'copies-pending' ||
              reason === 'personal-pending'
                ? 1
                : 30;
            break;
          }
        }
      }
      // A newer claim or a committed ACK supersedes this scheduling decision.
      const { home, account_id, version, at, attempt } = job;
      await withBoundedReadConnection(
        context.pool,
        deadline,
        (client) => schedule.run(client, { home, account_id, version, at, attempt, delay }),
        lifetime,
      );
      return true;
    }),
  );
}
