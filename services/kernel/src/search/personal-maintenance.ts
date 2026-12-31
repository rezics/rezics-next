import { nativeSourceQuery } from '../database/native-source-query.ts';
import { noEffect, runCommand } from '../command/command.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { cappedDeadlineFor } from '../request/deadline.ts';
import { startPageService, type WorkContext } from '../work/registry.ts';
import { trendingSearchStore } from './trending-searches.ts';
import { searchHandoff } from './native-handoff.ts';
import due from './recent-due.sql';
import prune from './recent-prune.sql';
import admit from './trending-admit.sql';
import claim from './trending-claim.sql';
import advance from './trending-advance.sql';

const lifetime = {
  deadlineError: () => new Error('Search personal maintenance expired'),
  isUncertainSettledQueryError: () => true,
};

export async function pruneRecentPage(context: Pick<WorkContext, 'pool' | 'clock'>) {
  // The UTC hour is a stable cutoff across workers. A lost reply just leaves the
  // first unremoved key at the head of the expiry index, including on restart.
  const cutoff = new Date(Math.floor(context.clock().getTime() / 3600000) * 3600000).toISOString();
  const deadline = cappedDeadlineFor(5000);
  const owner = await withBoundedReadConnection(
    context.pool,
    deadline,
    (client) => due.run(client, { cutoff }),
    lifetime,
  );
  if (!owner) return false;
  await runCommand(context.pool, { maintenance: true, partition: owner.partition_no, deadline }, async (tx) => {
    await nativeSourceQuery(tx, prune, { home: owner.partition_no, cutoff });
    return noEffect(null);
  });
  return true;
}

export function registerPersonalMaintenance(context: WorkContext) {
  if (!context.addNativeEffects) throw new Error('Search requires native withdrawal admission');
  const trends = trendingSearchStore(context.pool, context.clock);
  context.addNativeEffects([
    searchHandoff({
      name: 'search_trending_withdrawal',
      types: ['com.rezics.subject.visibility_changed.v1'],
      delivery: 'native',
      async admit(client, event) {
        const { id, visibility } = event.data as { id: string; visibility: string };
        if (visibility !== 'visible') await admit.run(client, { source_id: id });
      },
    }),
  ]);
  context.addService(() =>
    startPageService(context.pool, { consumer: 'search_trending_withdrawal', activeMs: 10, idleMs: 1000 }, async () => {
      const deadline = cappedDeadlineFor(5000);
      const next = await withBoundedReadConnection(context.pool, deadline, (client) => claim.run(client, {}), lifetime);
      if (!next) return false;
      const { source_id, attempt } = next;
      if (!attempt) throw new Error('Missing trending withdrawal claim');
      const result = await trends.withdraw('source', source_id, deadline);
      await withBoundedReadConnection(
        context.pool,
        deadline,
        (client) =>
          advance.run(client, {
            source_id,
            attempt,
            complete: result.value === 'complete',
          }),
        lifetime,
      );
      return true;
    }),
  );
  context.addService(() =>
    startPageService(context.pool, { consumer: 'search_recent_retention', activeMs: 5, idleMs: 15000 }, () =>
      pruneRecentPage(context),
    ),
  );
}
