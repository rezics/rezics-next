import type { Pool } from 'pg';
import { newId } from '../../../src/route/route.ts';

export async function seedActivityFrontiers(pool: Pool, route: number, ids: string[], complete: boolean) {
  await pool.query(
    `INSERT INTO content.conversation_activity_board_frontier
       (route, board_id, generation, source_epoch, source_position, source_event_seq, complete)
     SELECT $1, id, 1, 1, 1, 0, $3 FROM unnest($2::uuid[]) AS id`,
    [route, ids, complete],
  );
}

// A nearly empty frontier fits in a few blocks and PostgreSQL can correctly
// prefer a scan. Keep completed work on a different route constant so that
// the first 256 pending policies already exercise a meaningful index choice.
export const completedFrontiers = 1024;
export async function seedRetiredFrontiers(pool: Pool, selectedRoute: number) {
  const route = (selectedRoute + 1) % 65536;
  await seedActivityFrontiers(
    pool,
    route,
    Array.from({ length: completedFrontiers }, () => newId(route)),
    true,
  );
}
