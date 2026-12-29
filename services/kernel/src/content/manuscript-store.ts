import type { ManuscriptByline } from './manuscript-model.ts';
import type { CommandTransaction } from '../command/command.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import copyOpening from './manuscript-copy-opening.sql';
import { openingTitle, type OpeningChange } from './manuscript-title-source.ts';
import advance from './manuscript-advance.sql';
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
  byline?: ManuscriptByline | null;
  titleFromRevisionId?: string;
  replaceErasedTitle?: true;
}>;

export type ManuscriptSnapshot = Readonly<{
  characterCount: number | null;
  wordCount: number | null;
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
              AND r.revision_id IN (d.head_revision_id,$5,$6,CASE WHEN $7 THEN d.copy_source_revision_id END)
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
  if (documentId === catalogueId && expectedRevisionId !== null)
    return saveOpening(tx, write, recording, { kind: 'revise', snapshot });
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
        recorded_transaction_id,recorded_at,character_count_v1,word_count_v1,byline_claim_id,byline_subject_id,byline_label)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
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
      snapshot.characterCount,
      snapshot.wordCount,
      write.byline?.claimId ?? null,
      write.byline?.subjectId ?? null,
      write.byline?.label ?? null,
    ],
  );
  if (expectedRevisionId !== null) await advanceHead(tx, write, recording.recordedAt);
  return { sha256: snapshot.sha256, mediaIds: snapshot.mediaIds, previousPublishedRevisionId: null };
}

export function copyManuscriptOpening(
  tx: CommandTransaction,
  write: ManuscriptWrite,
  recording: Recording,
  editor?: { title: string; accountId: string },
) {
  return saveOpening(tx, write, recording, editor ? { kind: 'edit', ...editor } : { kind: 'visibility' });
}

async function saveOpening(
  tx: CommandTransaction,
  write: ManuscriptWrite,
  recording: Recording,
  change: OpeningChange,
) {
  const title = await openingTitle(tx, write, change);
  const snapshot = change.kind === 'revise' ? change.snapshot : null;
  const result = await tx.query<{ sha256: string; media_ids: string[] }>(
    copyOpening.sql,
    nativeQueryValues(copyOpening, {
      ...title,
      replace_byline: change.kind === 'revise' && write.byline !== undefined,
      claim: write.byline?.claimId ?? null,
      subject: write.byline?.subjectId ?? null,
      label: write.byline?.label ?? null,
      route: write.route,
      catalogue_id: write.catalogueId,
      expected: write.expectedRevisionId!,
      revision_id: write.revisionId,
      transaction_id: recording.transactionId,
      at: recording.recordedAt,
      revise: snapshot !== null,
      body: snapshot ? Buffer.from(snapshot.body) : null,
      sha: snapshot ? Buffer.from(snapshot.sha256, 'hex') : null,
      licence: snapshot?.licence ?? null,
      subject_ids: [...(snapshot?.subjectIds ?? [])],
      media_ids: [...(snapshot?.mediaIds ?? [])],
    }),
  );
  const copy = result.rows[0];
  if (!copy) throw new RevisionPreconditionError();
  const previousPublishedRevisionId = await advanceHead(tx, write, recording.recordedAt);
  return { sha256: copy.sha256, mediaIds: copy.media_ids, previousPublishedRevisionId };
}

async function advanceHead(tx: CommandTransaction, write: ManuscriptWrite, recordedAt: string) {
  const result = await tx.query<{ previous_published_revision_id: string | null }>(
    advance.sql,
    nativeQueryValues(advance, {
      route: write.route,
      catalogue_id: write.catalogueId,
      document_id: write.documentId,
      expected_revision_id: write.expectedRevisionId,
      revision_id: write.revisionId,
      at: recordedAt,
      visibility: write.visibility,
      author_id: write.authorId,
    }),
  );
  const head = result.rows[0];
  if (!head) throw new RevisionPreconditionError();
  return head.previous_published_revision_id;
}
