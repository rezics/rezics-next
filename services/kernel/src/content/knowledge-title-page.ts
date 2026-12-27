import type { CommandTransaction } from '../command/command.ts';
import { KNOWLEDGE_ANCESTOR_LIMIT, KnowledgeStaleCursorError } from './knowledge-model.ts';
import { knowledgeTitleKey } from './knowledge-title-key.ts';

type TitleCandidate = {
  document_id: string;
  placement_id: string | null;
  parent_id: string | null;
  position: string;
  title: string | null;
  ancestors: string[] | null;
};

/** Seek the current head index first. Never refill a short page by walking an unbounded hidden subtree. */
export async function knowledgeTitlePage(
  tx: CommandTransaction,
  route: number,
  notebookId: string,
  prefix: string,
  after: string | undefined,
  limit: number,
) {
  const lower = knowledgeTitleKey(prefix);
  // FF is greater than every valid UTF-8 continuation or leading byte.
  const upper = Buffer.concat([lower, Buffer.from([255])]);
  const seek = after
    ? `AND (d.title_key,d.document_id) > (
         (SELECT prev.title_key FROM content.knowledge_document prev
          WHERE prev.route=$1 AND prev.notebook_id=$2 AND prev.document_id=$7),$7::uuid)`
    : '';
  const { rows } = await tx.query<TitleCandidate>(
    `WITH candidates AS MATERIALIZED (
       SELECT d.document_id,d.title_key
       FROM content.knowledge_document d
       WHERE d.route=$1 AND d.notebook_id=$2 AND d.title_key >= $3 AND d.title_key < $4
         AND d.deleted_at IS NULL AND d.purge_started_at IS NULL AND NOT d.purge_completed AND NOT d.account_erased
         ${seek}
       ORDER BY d.title_key,d.document_id LIMIT $5
     )
     SELECT c.document_id,live.placement_id,live.parent_id,live.position,live.title,live.ancestors
     FROM candidates c LEFT JOIN LATERAL (
       WITH RECURSIVE path AS (
         SELECT p.placement_id,p.parent_id,p.position,r.title,0 AS depth
         FROM content.knowledge_placement p
         JOIN content.knowledge_document d ON d.route=p.route AND d.document_id=p.document_id AND d.notebook_id=p.notebook_id
         JOIN content.knowledge_revision r ON r.route=d.route AND r.document_id=d.document_id AND r.revision_id=d.head_revision_id
         WHERE p.route=$1 AND p.notebook_id=$2 AND p.document_id=c.document_id
         UNION ALL
         SELECT p.placement_id,p.parent_id,p.position,r.title,child.depth+1
         FROM path child
         JOIN content.knowledge_placement p ON p.route=$1 AND p.notebook_id=$2 AND p.placement_id=child.parent_id
         JOIN content.knowledge_document d ON d.route=p.route AND d.document_id=p.document_id AND d.notebook_id=p.notebook_id
         JOIN content.knowledge_revision r ON r.route=d.route AND r.document_id=d.document_id AND r.revision_id=d.head_revision_id
         WHERE child.depth < $6 AND d.deleted_at IS NULL AND d.purge_started_at IS NULL AND NOT d.purge_completed AND NOT d.account_erased
       )
       SELECT placement_id,parent_id,position::text,title,
              ARRAY(SELECT title FROM path WHERE depth>0 ORDER BY depth DESC) AS ancestors
       FROM path WHERE depth=0 AND EXISTS (SELECT FROM path WHERE parent_id IS NULL)
     ) live ON true
     ORDER BY c.title_key,c.document_id`,
    [route, notebookId, lower, upper, limit + 1, KNOWLEDGE_ANCESTOR_LIMIT, ...(after ? [after] : [])],
  );
  const examined = rows.slice(0, limit);
  const placements = examined.flatMap((row) => {
    if (!row.placement_id || !row.title || !row.ancestors) return [];
    if (!knowledgeTitleKey(row.title).subarray(0, lower.length).equals(lower)) throw new KnowledgeStaleCursorError();
    return [
      {
        documentId: row.document_id,
        placementId: row.placement_id,
        parentPlacementId: row.parent_id,
        title: row.title,
        position: row.position,
        ancestors: row.ancestors,
      },
    ];
  });
  return { placements, last: rows.length > limit ? examined.at(-1)?.document_id : undefined };
}
