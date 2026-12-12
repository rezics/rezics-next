import { fromPlainText, serializeDocument } from '@rezics/document';
import type { Pool, PoolClient } from 'pg';
import { publicationPolicyParameters } from '../../../src/content/publication-policy.ts';
import readPolicy from '../../../src/content/read-publication-policy.sql';
import { newId } from '../../../src/route/route.ts';
import { GLOBAL_CONTEXT } from '../../../src/semantic/contract/global-context.ts';

type Subject = { kind: 'review' | 'discussion'; id: string };

export const deletionBody = Buffer.from(serializeDocument(fromPlainText('Authored sentinel')));

/** The policy lookup and the opening Post share the fixture transaction. */
export async function insertDeletionThread(
  client: PoolClient,
  route: number,
  owner: string,
  thread: string,
  post: string,
  subject?: Subject,
) {
  const kind = subject?.kind ?? 'discussion';
  const parameters = publicationPolicyParameters({ placeId: GLOBAL_CONTEXT, kind })!;
  const policy = await readPolicy.run(client, parameters);
  if (!policy) throw new Error(`Missing Global ${kind} policy`);
  await client.query(
    `INSERT INTO content.thread(route,thread_id,author_account_id,board_id,title,visibility,security_revision,
      recorded_transaction_id,first_post_id,kind,review_subject_id,discussion_subject_id,publication_place_id,published_at)
     VALUES ($1,$2,$3,$4,'Opening title','published',1,$2,$5,$6,$7,$8,$9,transaction_timestamp())`,
    [
      route,
      thread,
      owner,
      policy.board_id,
      post,
      kind,
      subject?.kind === 'review' ? subject.id : null,
      subject?.kind === 'discussion' ? subject.id : null,
      GLOBAL_CONTEXT,
    ],
  );
  return policy.board_id;
}

export function deletionPosts(admin: Pool, route: number, author: string, moderator: string) {
  return async function fixture(
    owner = author,
    count = 1,
    parent?: { board: string; thread: string; post: string },
    subject?: Subject,
  ) {
    const thread = parent?.thread ?? newId(route);
    const post = newId(route);
    const revision = newId(route);
    const client = await admin.connect();
    try {
      await client.query('BEGIN');
      const board = parent?.board ?? (await insertDeletionThread(client, route, owner, thread, post, subject));
      await client.query(
        `INSERT INTO content.post(route,thread_id,post_id,reply_to_post_id,author_account_id,head_revision_id,visibility,security_revision,recorded_transaction_id)
      VALUES ($1,$2,$3,$4,$5,$6,'published',1,$6)`,
        [route, thread, post, parent?.post ?? null, owner, revision],
      );
      await client.query(
        `INSERT INTO content.revision(route,thread_id,post_id,revision_id,body,body_sha256,search_text,licence,subject_ids,board_id,availability,recorded_transaction_id)
      SELECT $1,$2,$3,r.revision_id,$5,sha256($5),'Authored sentinel','CC-BY-4.0',$8::uuid[],$6,'available',$4
      FROM unnest($7::uuid[]) AS r(revision_id)`,
        [
          route,
          thread,
          post,
          revision,
          deletionBody,
          board,
          Array.from({ length: count }, (_, index) => (index === 0 ? revision : newId(route))),
          subject ? [subject.id] : [],
        ],
      );
      await client.query(
        `INSERT INTO access.resource_role_grant(route,resource_id,subject_id,grant_role,valid,transaction_id)
      VALUES ($1,$2,$3,'content.post.owner','(,)',$2)`,
        [route, post, owner],
      );
      await client.query(
        `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
      VALUES ($1,$2,$3,'moderation:takedown','(,)',$2)`,
        [route, post, moderator],
      );
      await client.query('COMMIT');
      return { board, thread, post, revision };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
}
