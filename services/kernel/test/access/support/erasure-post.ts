import type { Pool } from 'pg';
import { newId } from '../../../src/route/route.ts';
import { deletionBody, insertDeletionThread } from '../../content/support/post-deletion.ts';

/** Leave all authority to the scenario, including whether the author holds a direct grant. */
export async function seedErasurePost(pool: Pool, route: number, authorId: string) {
  const threadId = newId(route);
  const postId = newId(route);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const policyId = await insertDeletionThread(client, route, authorId, threadId, postId);
    await client.query(
      `WITH opening AS (
         INSERT INTO content.post
           (route,thread_id,post_id,author_account_id,head_revision_id,visibility,security_revision,recorded_transaction_id)
         VALUES ($1,$2,$3,$4,$5,'published',1,$2)
         RETURNING route,thread_id,post_id,head_revision_id,recorded_transaction_id
       )
       INSERT INTO content.revision
         (route,thread_id,post_id,revision_id,body,body_sha256,search_text,licence,subject_ids,board_id,
          availability,recorded_transaction_id)
       SELECT route,thread_id,post_id,head_revision_id,$6,sha256($6),'Authored sentinel','CC0-1.0','{}',$7,
              'available',recorded_transaction_id
       FROM opening`,
      [route, threadId, postId, authorId, newId(route), deletionBody, policyId],
    );
    await client.query('COMMIT');
    return { threadId, postId };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
