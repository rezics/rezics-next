import type { Effect } from '../../../src/events/effects.ts';
import type { Pool } from 'pg';
import { createAuthorItemEffect } from '../../../src/content/author-item-index.ts';
import { readBatch } from '../../../src/events/log.ts';
import { partitionOf, routeOf } from '../../../src/route/route.ts';

// The same registered effect consumes real committed envelopes after releasing
// the source log checkout, as in production. No locator is fixture-seeded.
export async function deliverAuthorItems(id: string, pool: Pool, additional: readonly Effect[] = []) {
  const events: Parameters<ReturnType<typeof createAuthorItemEffect>['run']>[0][] = [];
  const effect = createAuthorItemEffect(pool);
  const effects = [effect, ...additional];
  for (;;) {
    const page = await readBatch(pool, {
      partition: partitionOf(routeOf(id)!),
      consumer: `author_items_${id.replaceAll('-', '')}`,
      apply: async (envelopes) => {
        for (const envelope of envelopes)
          events.push(...envelope.events.filter((event) => effects.some((entry) => entry.types.includes(event.type))));
      },
    });
    if (page.status !== 'read') throw new Error('Native author item source log is unavailable');
    if (page.envelopes < 64) break;
  }
  for (const event of events) for (const entry of effects) if (entry.types.includes(event.type)) await entry.run(event);
  return events.filter((event) => effect.types.includes(event.type));
}
