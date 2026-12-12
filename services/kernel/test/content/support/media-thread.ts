import type { Pool } from 'pg';
import { routeOf } from '../../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../../src/semantic/contract/global-context.ts';
import { globalPolicyId } from './global-publication-policy.ts';

/** A published Global container for tests concerned with the media commands themselves. */
export async function seedMediaThread(pool: Pool, threadId: string, author: string, uploaders: readonly string[] = []) {
  const route = routeOf(threadId)!;
  const policyId = await globalPolicyId(pool);
  await pool.query(
    `INSERT INTO content.thread
       (route,thread_id,author_account_id,board_id,title,visibility,security_revision,recorded_transaction_id,
        publication_place_id,published_at)
     VALUES ($1,$2,$3,$4,'Media thread','published',1,$2,$5,transaction_timestamp())`,
    [route, threadId, author, policyId, GLOBAL_CONTEXT],
  );
  if (uploaders.length) {
    await pool.query(
      `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
       SELECT $1,$2,user_id,'media:create','(,)',user_id FROM unnest($3::uuid[]) AS user_id`,
      [route, threadId, uploaders],
    );
  }
  return policyId;
}
