import { createHash, randomUUID } from 'node:crypto';
import type { GrowthDatabase } from '../../support/growth.ts';

/** Keep full-key and active-actor permit probes on their declared indexes as history grows. */
export async function seedSlowPermits(database: GrowthDatabase, count: number, policyId?: string): Promise<void> {
  const boardResult = await database.admin.query<{ route: number; board_id: string }>(
    `SELECT route,board_id::text AS board_id FROM content.publication_policy WHERE purpose='discussion' AND ($1::uuid IS NULL OR board_id=$1)
     ORDER BY created_at DESC,board_id LIMIT 1`,
    [policyId ?? null],
  );
  const board = boardResult.rows[0];
  if (!board) throw new Error('Thread create growth board is missing');

  const actorKeys = Array.from({ length: count }, () => createHash('sha256').update(randomUUID()).digest());
  const commandKeys = Array.from({ length: count }, () => createHash('sha256').update(randomUUID()).digest());
  const requestDigests = Array.from({ length: count }, () => createHash('sha256').update(randomUUID()).digest());
  await database.admin.query(
    `INSERT INTO content.publication_slow_actor(route,board_id,actor_key)
     SELECT $1,$2,actor_key FROM unnest($3::bytea[]) AS row(actor_key)`,
    [board.route, board.board_id, actorKeys],
  );
  await database.admin.query(
    `INSERT INTO content.publication_slow_permit
       (route,board_id,actor_key,command_key,request_digest,thread_route,command_kind,generation,
        security_episode,interval_seconds,state)
     SELECT $1,$2,actor_key,command_key,request_digest,$1,'content.thread.create',1,1,0,'reserved'
     FROM unnest($3::bytea[],$4::bytea[],$5::bytea[])
       AS row(actor_key,command_key,request_digest)`,
    [board.route, board.board_id, actorKeys, commandKeys, requestDigests],
  );
}

