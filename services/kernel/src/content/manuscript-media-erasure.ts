import type { CommandTransaction } from '../command/command.ts';

const pageSize = 25;

/** An explicit erasure outlives the revision arrays. Follow only permanent
 * claims of this terminal document, even after a crash during redaction. */
export async function eraseManuscriptMediaPage(
  tx: CommandTransaction,
  route: number,
  catalogueId: string,
  documentId: string,
) {
  const result = await tx.query<{ media_id: string }>(
    `WITH page AS MATERIALIZED (
       SELECT m.media_id
       FROM content.manuscript d JOIN content.media m
         ON m.route=d.route AND m.container_id=d.catalogue_id
           AND m.claimed_document_id=d.document_id AND m.uploader_id=d.author_account_id
       WHERE d.route=$1 AND d.catalogue_id=$2 AND d.document_id=$3 AND d.availability='erased'
         AND m.purpose='manuscript-image' AND NOT m.erased
       ORDER BY m.media_id LIMIT $4 FOR UPDATE OF m
     )
     UPDATE content.media m SET erased=true,security_revision=security_revision+1
     FROM page WHERE m.route=$1 AND m.media_id=page.media_id AND NOT m.erased
     RETURNING m.media_id`,
    [route, catalogueId, documentId, pageSize],
  );
  return {
    more: result.rows.length === pageSize,
    events: result.rows.map(({ media_id }) => ({
      type: 'com.rezics.content.media.erased.v1' as const,
      data: { mediaId: media_id, containerId: catalogueId },
    })),
  };
}
