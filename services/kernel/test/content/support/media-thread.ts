import { fromPlainText } from '@rezics/document';
import type { Pool } from 'pg';
import { newId, routeOf } from '../../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../../src/semantic/contract/global-context.ts';
import type { NativeDiscussionPlace } from './native-board-host.ts';
import { globalPolicyId } from './global-publication-policy.ts';

/** Media command tests use Global unless the scenario needs an independent Realm. */
export async function seedMediaThread(
  pool: Pool,
  threadId: string,
  author: string,
  uploaders: readonly string[] = [],
  place?: NativeDiscussionPlace,
) {
  const route = routeOf(threadId)!;
  const policyId = place?.policyId ?? (await globalPolicyId(pool));
  await pool.query(
    `INSERT INTO content.thread
       (route,thread_id,author_account_id,board_id,title,visibility,security_revision,recorded_transaction_id,
        publication_place_id,published_at)
     VALUES ($1,$2,$3,$4,'Media thread','published',1,$2,$5,transaction_timestamp())`,
    [route, threadId, author, policyId, place?.realmId ?? GLOBAL_CONTEXT],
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

export async function seedMediaPost(
  pool: Pool,
  author: string,
  { thread, policyId }: { thread: string; policyId: string },
  parent: string | null = null,
) {
  const route = routeOf(thread)!;
  const post = newId(route);
  await pool.query(
    `WITH inserted AS (
       INSERT INTO content.post
         (route,thread_id,post_id,reply_to_post_id,author_account_id,head_revision_id,visibility,security_revision,recorded_transaction_id)
       VALUES ($1,$2,$3,$4,$5,$6,'published',1,$3)
       RETURNING route,thread_id,post_id,head_revision_id
     )
     INSERT INTO content.revision
       (route,thread_id,post_id,revision_id,body,body_sha256,search_text,licence,subject_ids,board_id,availability,recorded_transaction_id)
     SELECT route,thread_id,post_id,head_revision_id,$7::bytea,sha256($7::bytea),'','CC0-1.0','{}',$8,'available',post_id
     FROM inserted`,
    [route, thread, post, parent, author, newId(route), Buffer.from(JSON.stringify(fromPlainText(''))), policyId],
  );
  return post;
}

export async function setMediaRealmState(pool: Pool, realmId: string, state: 'active' | 'removed') {
  const result = await pool.query(
    `UPDATE community.realm SET state=$3, lifecycle_version=lifecycle_version+1,
       removed_at=CASE WHEN $3='removed' THEN transaction_timestamp() END,
       removed_by=CASE WHEN $3='removed' THEN creator END,
       remover_role=CASE WHEN $3='removed' THEN 'owner' END,
       removal_reason=CASE WHEN $3='removed' THEN 'Media fixture' END
     WHERE route=$1 AND realm_id=$2 AND state<>$3`,
    [routeOf(realmId), realmId, state],
  );
  if (result.rowCount !== 1) throw new Error('Expected one media Realm transition');
}

/** Set up the full, independently routed ancestry outside media growth measurements. */
export async function seedMediaAncestors(
  pool: Pool,
  author: string,
  { from, to }: { from: number; to: number },
  routes: (ordinal: number) => readonly [thread: number, realm: number],
) {
  const { seedDiscussionThreads } = await import('./discussion-place-seed.ts');
  const threads: string[] = [];
  const policies: string[] = [];
  for (let ordinal = from; ordinal < to; ordinal++) {
    const [threadRoute, realmRoute] = routes(ordinal);
    threads.push(newId(threadRoute));
    policies.push(newId(realmRoute));
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await seedDiscussionThreads(client, author, threads, policies);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return (ordinal: number) => threads[ordinal - from]!;
}
