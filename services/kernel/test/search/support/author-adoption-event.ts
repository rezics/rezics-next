import type { Pool } from 'pg';
import { partitionOf, routeOf } from '../../../src/route/route.ts';
import { LINKS_CHANGED } from '../../../src/semantic/events.ts';

export async function hasAuthorAdoptionEvent(
  pool: Pick<Pool, 'query'>,
  book: string,
  revision: number,
  candidate: string,
  target: string,
): Promise<boolean> {
  const { rowCount } = await pool.query(
    `SELECT 1 FROM core.outbox
     WHERE partition_no=$1 AND type=$2 AND subject=$3 AND data @> $4::jsonb
     LIMIT 1`,
    [
      partitionOf(routeOf(book)!),
      LINKS_CHANGED,
      book,
      JSON.stringify({
        revision,
        changes: [{ property: 'schema:author', statement: candidate, target, present: true }],
      }),
    ],
  );
  return rowCount === 1;
}
