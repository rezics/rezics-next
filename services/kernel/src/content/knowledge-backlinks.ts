import { nativeQueryValues } from '../database/native-source-query.ts';
import backlinkTarget from './knowledge-backlink-target.sql';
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
  revisionId?: string;
  scope?: 'live';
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
  const live = query.scope === 'live';
  if (live === (revisionId !== undefined)) throw new KnowledgeInvalidInputError();
  const sourceNotebookId = query.sourceNotebookId ?? notebookId;
  const route = routeOf(accountId);
  if (
    context.actor.kind !== 'account' ||
    context.actor.accountId !== accountId ||
    route === null ||
    [notebookId, sourceNotebookId, documentId].some((id) => routeOf(id) !== route) ||
    (revisionId !== undefined && routeOf(revisionId) !== route)
  )
    throw new KnowledgeNotFoundError();

  const limit = query.limit ?? KNOWLEDGE_PAGE_LIMIT;
  if (!Number.isInteger(limit) || limit < 1 || limit > KNOWLEDGE_PAGE_LIMIT) throw new KnowledgeInvalidInputError();
  const binding: CursorBinding = {
    operation: 'knowledge_document.backlinks',
    parameters: {
      accountId,
      notebookId,
      documentId,
      sourceNotebookId,
      limit,
      ...(revisionId === undefined ? { scope: 'live' } : { revisionId }),
    },
  };
  const cursor =
    query.cursor === undefined ? null : decodeCursor(deps.tokens, binding, query.cursor, deps.clock().getTime());
  if (
    cursor &&
    (!cursor.ok ||
      cursor.after.length !== (live ? 3 : 2) ||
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
      await client.query<{ revision_id: string; body_sha256: Buffer; block_ids: string[] }>(
        backlinkTarget.sql,
        nativeQueryValues(backlinkTarget, {
          route,
          notebook_id: notebookId,
          document_id: documentId,
          account_id: accountId,
          revision_id: revisionId ?? null,
        }),
      )
    ).rows[0];
    if (!target) return null;
    if (
      cursor?.ok &&
      (cursor.after[0] !== sourceNotebook.structure_revision_id || (live && cursor.after[2] !== target.revision_id))
    )
      throw new KnowledgeStaleCursorError();

    const sha256 = target.body_sha256.toString('hex');
    const citation = JSON.stringify([
      { target: live ? { kind: 'document', documentId } : { kind: 'revision', documentId, revisionId, sha256 } },
    ]);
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
        [route, sourceNotebookId, after, KNOWLEDGE_OUTLINE_SCAN_LIMIT + 1, citation, documentId, revisionId ?? null],
      )
    ).rows;
    const examined = candidates.slice(0, KNOWLEDGE_OUTLINE_SCAN_LIMIT);
    const items: Backlink[] = [];
    const blocks = new Set(live ? [] : target.block_ids);
    let nextAfter = candidates.length > KNOWLEDGE_OUTLINE_SCAN_LIMIT ? examined.at(-1)!.document_id : null;

    for (const candidate of examined) {
      if (!candidate.revision_id || !candidate.title || !candidate.body_sha256) continue;
      const references: Backlink['references'] = [];
      for (const reference of candidate.reference_manifest ?? []) {
        const locator = reference.target;
        if (locator?.kind !== 'document' && locator?.kind !== 'revision') continue;
        if (locator.documentId !== documentId) continue;
        if (live) {
          if (locator.kind !== 'document') continue;
        } else if (
          locator.kind !== 'revision' ||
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
      const provenance = live ? null : knowledgeProvenanceOrNull(candidate.copy_provenance);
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
    return {
      selectedRevisionId: target.revision_id,
      targetSha256: sha256,
      structureRevisionId: sourceNotebook.structure_revision_id,
      items,
      nextAfter,
    };
  });
  if (!result.value) throw new KnowledgeNotFoundError();
  if (cursor?.ok && cursor.epoch !== result.anchor.epoch) throw new KnowledgeStaleCursorError();

  const { selectedRevisionId, targetSha256, structureRevisionId, items, nextAfter } = result.value;
  const next =
    nextAfter === null
      ? null
      : encodeCursor(
          deps.tokens,
          binding,
          {
            epoch: result.anchor.epoch,
            after: live ? [structureRevisionId, nextAfter, selectedRevisionId] : [structureRevisionId, nextAfter],
          },
          deps.clock().getTime(),
        );
  return {
    value: {
      target: {
        documentId,
        revisionId: selectedRevisionId,
        sha256: targetSha256,
        ...(live ? { scope: 'live' as const } : {}),
      },
      sourceNotebookId,
      items,
      next,
    },
    anchors: [result.anchor],
  };
}
