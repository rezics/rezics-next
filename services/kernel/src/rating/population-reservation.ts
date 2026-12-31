import type { Pool } from 'pg';
import { noEffect, type runCommand } from '../command/command.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import marker from './erasure-population.sql';
import increment from './population-pending-increment.sql';
import decrement from './population-pending-decrement.sql';

// The target receives only the population and its dispatch token. A committed
// finish remains a witness against a duplicate start after a lost response.
export async function updatePopulation(
  pool: Pool,
  command: typeof runCommand,
  dispatchId: string,
  populationId: string,
  start: boolean,
): Promise<void> {
  const route = routeOf(populationId);
  if (route === null) throw new TypeError('Invalid Rating population');
  const target = { route, population_id: populationId };
  await command(pool, { maintenance: true, partition: partitionOf(route) }, async (tx) => {
    const result = await marker.run(tx, { ...target, dispatch_id: dispatchId, start });
    if (!result?.changed) {
      if (result?.replayed) return noEffect(null);
      throw new Error('Missing Rating population reservation');
    }
    const pending = start ? await increment.run(tx, target) : await decrement.run(tx, target);
    if (!pending) throw new Error('Invalid Rating population pending transition');
    return {
      value: null,
      events: [
        {
          type: 'com.rezics.rating.population.pending.v1',
          data: { populationId, pendingJobs: Number(pending.pending_jobs) },
        },
      ],
    };
  });
}
