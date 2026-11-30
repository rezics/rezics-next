import { accessCheck } from './access-port.ts';
import {
  KNOWLEDGE_OUTLINE_SCAN_LIMIT,
  KNOWLEDGE_PAGE_LIMIT,
  KnowledgeInvalidCursorError,
  KnowledgeInvalidInputError,
  KnowledgeNotFoundError,
  KnowledgeStaleCursorError,
  type KnowledgeDependencies,
  type KnowledgePageInput,
} from './knowledge-model.ts';
import { knowledgeProvenanceOrNull, type KnowledgeReference } from './knowledge-portable.ts';
import { knowledgeNotebookSelection } from './knowledge-store.ts';
import type { ReadContext } from './model.ts';
import { snapshot } from './reads.ts';
import { routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor, type CursorBinding } from '../tokens/cursor.ts';

export type KnowledgeBacklinksQuery = KnowledgePageInput & {
  revisionId: string;
  sourceNotebookId?: string;
};

type Candidate = {
  document_id: string;
  revision_id: string | null;
  title: string | null;
  body_sha256: Buffer | null;
  reference_manifest: KnowledgeReference[] | null;
  copy_provenance: unknown;
};

type Backlink = {
  documentId: string;
  revisionId: string;
  title: string;
  sha256: string;
  references: { referenceId: string; role: KnowledgeReference['role']; sourceBlockId?: string }[];
  copiedFromTarget: boolean;
};

const firstDocument = '00000000-0000-0000-0000-000000000000';

/** Browse current saved heads in one owned notebook. Continue sparse pages from the last examined key. */
export async function readKnowledgeBacklinks(
  deps: KnowledgeDependencies,
  accountId: string,
  notebookId: string,
  documentId: string,
  query: KnowledgeBacklinksQuery,
  context: ReadContext,
) {
  const { revisionId } = query;
  const sourceNotebookId = query.sourceNotebookId ?? notebookId;
  const route = routeOf(accountId);
  if (
    context.actor.kind !== 'account' ||
    context.actor.accountId !== accountId ||
    route === null ||
    [notebookId, sourceNotebookId, documentId, revisionId].some((id) => routeOf(id) !== route)
  )
    throw new KnowledgeNotFoundError();

  const limit = query.limit ?? KNOWLEDGE_PAGE_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > KNOWLEDGE_PAGE_LIMIT) throw new KnowledgeInvalidInputError();
  const binding: CursorBinding = {
    operation: 'knowledge_document.backlinks',
    parameters: { accountId, notebookId, documentId, revisionId, sourceNotebookId, limit },
  };
  const cursor =
    query.cursor === undefined ? null : decodeCursor(deps.tokens, binding, query.cursor, deps.clock().getTime());
  if (
    cursor &&
    (!cursor.ok ||
      cursor.after.length !== 2 ||
      cursor.after.some((key) => typeof key !== 'string' || routeOf(key) !== route))
  )
    throw new KnowledgeInvalidCursorError();
  const after = cursor?.ok ? (cursor.after[1] as string) : firstDocument;

  const check = await accessCheck(
    deps.access,
    context.actor,
    'account:read',
    { route, id: accountId },
    { pool: deps.pool, deadline: context.deadline },
  );
  const result = await snapshot(deps, notebookId, context, async (client) => {
    if (!(await check(client))) return null;
    const sourceNotebook = await knowledgeNotebookSelection(client, route, sourceNotebookId);
    if (!sourceNotebook || sourceNotebook.owner_account_id !== accountId) return null;
    const target = (
      await client.query<{ body_sha256: Buffer; block_ids: string[] }>(
        `SELECT r.body_sha256,r.block_ids
         FROM content.knowledge_document d
         JOIN content.knowledge_notebook n ON n.route=d.route AND n.notebook_id=d.notebook_id
         JOIN content.knowledge_revision r ON r.route=d.route AND r.document_id=d.document_id AND r.revision_id=$5
         WHERE d.route=$1 AND d.notebook_id=$2 AND d.document_id=$3 AND n.owner_account_id=$4
           AND d.head_revision_id IS NOT NULL AND NOT d.account_erased AND NOT n.account_erased
           AND content.knowledge_document_eligible(d.route,d.document_id)`,
        [route, notebookId, documentId, accountId, revisionId],
      )
    ).rows[0];
    if (!target) return null;
    if (cursor?.ok && cursor.after[0] !== sourceNotebook.structure_revision_id) throw new KnowledgeStaleCursorError();

    const sha256 = target.body_sha256.toString('hex');
    const citation = JSON.stringify([{ target: { kind: 'revision', documentId, revisionId, sha256 } }]);
    // Seek the notebook's indexed document keys before inspecting any manifests or ancestor paths.
    const candidates = (
      await client.query<Candidate>(
        `WITH candidates AS MATERIALIZED (
           SELECT d.document_id,d.head_revision_id,d.account_erased
           FROM content.knowledge_document d
           WHERE d.route=$1 AND d.notebook_id=$2 AND d.document_id>$3
           ORDER BY d.document_id LIMIT $4
         )
         SELECT c.document_id,source.*
         FROM candidates c
         LEFT JOIN LATERAL (
           SELECT r.revision_id,r.title,r.body_sha256,r.reference_manifest,r.copy_provenance
           FROM content.knowledge_revision r
           WHERE r.route=$1 AND r.document_id=c.document_id AND r.revision_id=c.head_revision_id
             AND NOT c.account_erased
             AND (r.reference_manifest @> $5::jsonb
               OR (r.copy_provenance->>'documentId'=$6 AND r.copy_provenance->>'revisionId'=$7))
             AND content.knowledge_document_eligible(r.route,r.document_id)
           LIMIT 1
         ) source ON true
         ORDER BY c.document_id`,
        [route, sourceNotebookId, after, KNOWLEDGE_OUTLINE_SCAN_LIMIT + 1, citation, documentId, revisionId],
      )
    ).rows;
    const examined = candidates.slice(0, KNOWLEDGE_OUTLINE_SCAN_LIMIT);
    const items: Backlink[] = [];
    const blocks = new Set(target.block_ids);
    let nextAfter = candidates.length > KNOWLEDGE_OUTLINE_SCAN_LIMIT ? examined.at(-1)!.document_id : null;

    for (const candidate of examined) {
      if (!candidate.revision_id || !candidate.title || !candidate.body_sha256) continue;
      const references: Backlink['references'] = [];
      for (const reference of candidate.reference_manifest ?? []) {
        const locator = reference.target;
        if (
          locator?.kind !== 'revision' ||
          locator.documentId !== documentId ||
          locator.revisionId !== revisionId ||
          locator.sha256 !== sha256 ||
          (locator.blockId !== undefined && !blocks.has(locator.blockId))
        )
          continue;
        references.push({
          referenceId: reference.id,
          role: reference.role,
          ...(reference.sourceBlockId === undefined ? {} : { sourceBlockId: reference.sourceBlockId }),
        });
      }
      const provenance = knowledgeProvenanceOrNull(candidate.copy_provenance);
      const copiedFromTarget =
        provenance !== null &&
        provenance.documentId === documentId &&
        provenance.revisionId === revisionId &&
        (provenance.representation === 'public' ? provenance.sourceSha256 : provenance.sha256) === sha256;
      if (references.length === 0 && !copiedFromTarget) continue;
      if (items.length === limit) {
        nextAfter = items.at(-1)!.documentId;
        break;
      }
      items.push({
        documentId: candidate.document_id,
        revisionId: candidate.revision_id,
        title: candidate.title,
        sha256: candidate.body_sha256.toString('hex'),
        references,
        copiedFromTarget,
      });
    }
    return { targetSha256: sha256, structureRevisionId: sourceNotebook.structure_revision_id, items, nextAfter };
  });
  if (!result.value) throw new KnowledgeNotFoundError();
  if (cursor?.ok && cursor.epoch !== result.anchor.epoch) throw new KnowledgeStaleCursorError();

  const { targetSha256, structureRevisionId, items, nextAfter } = result.value;
  const next =
    nextAfter === null
      ? null
      : encodeCursor(
          deps.tokens,
          binding,
          { epoch: result.anchor.epoch, after: [structureRevisionId, nextAfter] },
          deps.clock().getTime(),
        );
  return {
    value: { target: { documentId, revisionId, sha256: targetSha256 }, sourceNotebookId, items, next },
    anchors: [result.anchor],
  };
}
