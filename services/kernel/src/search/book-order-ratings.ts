import type { Pool } from 'pg';
import { withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { readPublicFigureViews } from '../rating/public-figure-http.ts';
import { createPublicRatingSource, readBookIndexCohortPublicRatings } from '../rating/public-rating-source.ts';
import type { BookOrderRatings } from './book-orders.ts';
import { SearchOperationError } from './operation-outcomes.ts';

/** The published score and its display projection must come from the same owner snapshot. */
export async function readBookOrderRatings(
  pool: Pool,
  ids: readonly string[],
  deadline: number,
): Promise<BookOrderRatings> {
  const source = createPublicRatingSource(pool);
  const epoch = await source.epoch();
  const observation = await withBoundedReadOnlyTransaction(pool, deadline, async (client) => {
    const figures = await readBookIndexCohortPublicRatings(client, ids);
    const views = await readPublicFigureViews(client, ids);
    if (!views) throw new SearchOperationError('semantic_not_ready');
    return { epoch, figures, views };
  });
  if ((await source.epoch()).priorEpoch !== epoch.priorEpoch) throw new SearchOperationError('search_restart_required');
  return observation;
}
