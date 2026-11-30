import type { Pool } from 'pg';
import { readPublicFigureViews, type PublicFigureView } from '../rating/public-figure-http.ts';
import { withReadStatement } from '../semantic/read.ts';
import type { SearchHit } from './hits.ts';

export type PublicSearchHit = SearchHit & { figure: PublicFigureView };

/** Project only kept hits, on the backend that owns their native anchor partitions. */
export async function publicHitFigures<T extends SearchHit>(
  pool: Pool,
  hits: readonly T[],
): Promise<(T & { figure: PublicFigureView })[]> {
  const ids = [...new Set(hits.map((hit) => hit.id))];
  if (ids.length > 256) throw new RangeError('Public hit figures accept at most 256 subjects');
  if (ids.length === 0) return [];
  // The statement shares a caller's Semantic snapshot when one exists.
  const views = await withReadStatement(pool, (client) => readPublicFigureViews(client, ids));
  if (views === null) throw new Error('The standard public figure question is unavailable');
  return hits.map((hit) => {
    const view = views.get(hit.id);
    if (!view) throw new Error('The public figure reader omitted a kept subject');
    return { ...hit, figure: view.figure };
  });
}
