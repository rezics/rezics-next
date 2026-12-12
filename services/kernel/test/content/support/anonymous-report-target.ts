import { fromPlainText, serializeDocument } from '@rezics/document';
import { createHash, randomUUID } from 'node:crypto';
import { ANONYMOUS_PRINCIPAL_ID, normalizeCommandKey } from '../../../src/command/key.ts';
import { encodeReceiptKey } from '../../../src/command/receipt-key.ts';
import { testReceiptKeys } from '../../support/receipt-keys.ts';
import type { GrowthDatabase } from '../../support/growth.ts';
import { GLOBAL_CONTEXT } from '../../../src/semantic/contract/global-context.ts';
import { newId, routeOf } from '../../../src/route/route.ts';
import { globalPolicyId } from './global-publication-policy.ts';

export function anonymousReportReceiptKey(key: string) {
  const principal = { kind: 'anonymous', id: ANONYMOUS_PRINCIPAL_ID } as const;
  return encodeReceiptKey(testReceiptKeys(), 'content.report.create', principal, normalizeCommandKey(principal, key));
}

/** Report admission discloses a real public opening post before it accepts proof. */
export async function seedAnonymousReportTarget(db: GrowthDatabase, threadId: string) {
  const boardId = await globalPolicyId(db.pool);
  const route = routeOf(threadId)!;
  const postId = newId(route);
  const revisionId = newId(route);
  const actorId = newId(route);
  const transactionId = randomUUID();
  const subjectId = newId(route);
  const document = Buffer.from(serializeDocument(fromPlainText('Anonymous report target body')));
  const digest = createHash('sha256').update(document).digest();
  const client = await db.admin.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO content.thread
           (route, thread_id, author_account_id, board_id, title, visibility, security_revision,
            recorded_transaction_id, first_post_id, publication_place_id, published_at)
         VALUES ($1,$2,$3,$4,'Anonymous report thread','published',1,$5,$6,$7,transaction_timestamp())`,
      [route, threadId, actorId, boardId, transactionId, postId, GLOBAL_CONTEXT],
    );
    await client.query(
      `INSERT INTO content.post
           (route, thread_id, post_id, author_account_id, head_revision_id, visibility, security_revision,
            recorded_transaction_id)
         VALUES ($1, $2, $3, $4, $5, 'published', 1, $6)`,
      [route, threadId, postId, actorId, revisionId, transactionId],
    );
    await client.query(
      `INSERT INTO content.revision
           (route, thread_id, post_id, revision_id, body, body_sha256, search_text, licence,
            subject_ids, board_id, availability, recorded_transaction_id)
         VALUES ($1, $2, $3, $4, $5, $6, 'Anonymous report target body', 'MIT', $7, $8, 'available', $9)`,
      [route, threadId, postId, revisionId, document, digest, [subjectId], boardId, transactionId],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
