import type { CommandTransaction } from '../command/command.ts';
import { RevisionPreconditionError } from './commands.ts';
import { ContentNotFoundError } from './reads.ts';

export type ManuscriptWrite = Readonly<{
  route: number;
  authorId: string;
  catalogueId: string;
  documentId: string;
  revisionId: string;
  expectedRevisionId: string | null;
  visibility: 'draft' | 'published' | null;
}>;

export type ManuscriptSnapshot = Readonly<{
  title: string;
  body: Uint8Array;
  sha256: string;
  licence: string;
  subjectIds: readonly string[];
  mediaIds: readonly string[];
}>;

/** Check the exact saved revision even after subsequent edits. The expected head
 * is a write precondition only and must not prevent an authorized exact replay. */
export async function lockManuscript(tx: CommandTransaction, write: ManuscriptWrite): Promise<boolean> {
  const result = await tx.query<{ allowed: boolean }>(
    `SELECT d.author_account_id=$4 AND d.availability='available' AND NOT d.author_erased
         AND d.visibility<>'taken_down' AND h.availability='available'
         AND NOT EXISTS (
           SELECT FROM content.manuscript_revision_restriction r
            WHERE r.route=d.route AND r.catalogue_id=d.catalogue_id AND r.document_id=d.document_id
              AND r.lifted_at IS NULL AND (r.mode='hard' OR $7)
              AND r.revision_id IN (d.head_revision_id,$5,$6,CASE WHEN $7 THEN d.withdrawn_revision_id END)
         ) AS allowed
       FROM content.manuscript d
       JOIN content.manuscript_revision h ON h.route=d.route AND h.catalogue_id=d.catalogue_id
         AND h.document_id=d.document_id AND h.revision_id=d.head_revision_id
      WHERE d.route=$1 AND d.catalogue_id=$2 AND d.document_id=$3
      FOR UPDATE OF d`,
    [
      write.route,
      write.catalogueId,
      write.documentId,
      write.authorId,
      write.revisionId,
      write.expectedRevisionId,
      write.visibility === 'published',
    ],
  );
  const document = result.rows[0];
  if (!document && write.expectedRevisionId === null) return false;
  if (!document?.allowed) throw new ContentNotFoundError();
  return true;
}

type Recording = Readonly<{ transactionId: string; recordedAt: string }>;

/** Store immutable bytes under the document's deferred head constraint. */
export async function saveManuscript(
  tx: CommandTransaction,
  write: ManuscriptWrite,
  snapshot: ManuscriptSnapshot,
  recording: Recording,
) {
  const { route, catalogueId, documentId, authorId, revisionId, expectedRevisionId } = write;
  if (expectedRevisionId === null) {
    // A competing process can commit the same key after this serializable
    // snapshot. Let PostgreSQL request a fresh attempt on an invisible conflict.
    const inserted = await tx.query(
      `INSERT INTO content.manuscript
         (route,catalogue_id,document_id,author_account_id,head_revision_id,created_at,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$6) ON CONFLICT DO NOTHING`,
      [route, catalogueId, documentId, authorId, revisionId, recording.recordedAt],
    );
    if (inserted.rowCount !== 1) throw new RevisionPreconditionError();
  }
  await tx.query(
    `INSERT INTO content.manuscript_revision
       (route,catalogue_id,document_id,revision_id,title,body,body_sha256,licence,subject_ids,media_ids,
        recorded_transaction_id,recorded_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [
      route,
      catalogueId,
      documentId,
      revisionId,
      snapshot.title,
      Buffer.from(snapshot.body),
      Buffer.from(snapshot.sha256, 'hex'),
      snapshot.licence,
      snapshot.subjectIds,
      snapshot.mediaIds,
      recording.transactionId,
      recording.recordedAt,
    ],
  );
  if (expectedRevisionId !== null) await advanceHead(tx, write, recording.recordedAt);
  return { sha256: snapshot.sha256, mediaIds: snapshot.mediaIds, projectVisibility: false };
}

/** Copy only the observed opening. This gives even a publish/withdraw/publish
 * sequence distinct If-Match validators without moving a chapter or a release. */
export async function copyManuscriptOpening(tx: CommandTransaction, write: ManuscriptWrite, recording: Recording) {
  const result = await tx.query<{ sha256: string; media_ids: string[] }>(
    `INSERT INTO content.manuscript_revision
       (route,catalogue_id,document_id,revision_id,title,body,body_sha256,licence,subject_ids,media_ids,
        recorded_transaction_id,recorded_at)
     SELECT r.route,r.catalogue_id,r.document_id,$4,r.title,r.body,r.body_sha256,r.licence,r.subject_ids,r.media_ids,$5,$6
       FROM content.manuscript d JOIN content.manuscript_revision r USING (route,catalogue_id,document_id)
      WHERE d.route=$1 AND d.catalogue_id=$2 AND d.document_id=$2 AND d.head_revision_id=$3
        AND r.revision_id=d.head_revision_id AND r.availability='available'
     RETURNING encode(body_sha256,'hex') AS sha256,media_ids`,
    [
      write.route,
      write.catalogueId,
      write.expectedRevisionId,
      write.revisionId,
      recording.transactionId,
      recording.recordedAt,
    ],
  );
  const copy = result.rows[0];
  if (!copy) throw new RevisionPreconditionError();
  const projectVisibility = await advanceHead(tx, write, recording.recordedAt);
  return { sha256: copy.sha256, mediaIds: copy.media_ids, projectVisibility };
}

async function advanceHead(tx: CommandTransaction, write: ManuscriptWrite, recordedAt: string): Promise<boolean> {
  // A withdrawal must supersede delayed publication events. Later private copies
  // can retain withdrawn_revision_id for moderation without needing another notice.
  const result = await tx.query<{ project_visibility: boolean }>(
    `UPDATE content.manuscript
        SET head_revision_id=$5,security_revision=security_revision+1,updated_at=$6,
            visibility=coalesce($7::text,visibility)
      WHERE route=$1 AND catalogue_id=$2 AND document_id=$3 AND head_revision_id=$4
        AND author_account_id=$8 AND availability='available' AND NOT author_erased
        AND (visibility='draft' OR (visibility='published' AND $7::text IS NOT NULL))
     RETURNING 'published' IN (old.visibility,new.visibility) AS project_visibility`,
    [
      write.route,
      write.catalogueId,
      write.documentId,
      write.expectedRevisionId,
      write.revisionId,
      recordedAt,
      write.visibility,
      write.authorId,
    ],
  );
  const head = result.rows[0];
  if (!head) throw new RevisionPreconditionError();
  return head.project_visibility;
}
