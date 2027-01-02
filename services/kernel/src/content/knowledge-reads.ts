import { parseDocument, serializeDocument } from '@rezics/document';
import { projectKnowledgePublicBody, projectKnowledgePublicProvenance } from './knowledge-disclosure.ts';
import {
  canonicalKnowledgeJson,
  knowledgeDigest,
  knowledgeProvenanceOrNull,
  type KnowledgeReference,
  type KnowledgeProvenance,
} from './knowledge-portable.ts';
import { createHash } from 'node:crypto';
import { accessCheck, isKnowledgeNotebookUnshared } from './access-port.ts';
import { prepareKnowledgeSubjectDisclosure } from './knowledge-subject-disclosure.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor, type CursorBinding } from '../tokens/cursor.ts';
import { ContentNotFoundError } from './reads.ts';
import { snapshot } from './reads.ts';
import type { Anchored, AnchoredPosition, ReadContext } from './model.ts';
import {
  KNOWLEDGE_ANCESTOR_LIMIT,
  KNOWLEDGE_OUTLINE_SCAN_LIMIT,
  KNOWLEDGE_PAGE_LIMIT,
  KnowledgeInvalidCursorError,
  KnowledgeInvalidInputError,
  KnowledgeNotFoundError,
  KnowledgeStaleCursorError,
  knowledgeSubjectTargets,
  type KnowledgeOutlinePageInput,
  type KnowledgeOwnedNotebookPageInput,
  type KnowledgePageInput,
  type KnowledgeReadContext,
  type KnowledgeStructureHistoryInput,
  type KnowledgeStructureChangeAction,
  type KnowledgeStructureChangeKind,
  type KnowledgeDependencies,
} from './knowledge-model.ts';
import {
  knowledgeAncestorPath,
  knowledgeNotebookSelection,
  knowledgeOutlineChildrenPage,
  knowledgeOwnedNotebookPage,
  knowledgePrivateRow,
  knowledgePublicRow,
  knowledgePublicSelection,
  type KnowledgeOwnedNotebookRow,
} from './knowledge-store.ts';
import { admitsKnowledgeAncestorPath } from './knowledge-tree.ts';
import { knowledgeTitlePage } from './knowledge-title-page.ts';
import { readKnowledgeOrderPage } from './knowledge-order.ts';
import { readKnowledgeOwnedSubjectNotebookPage } from './knowledge-subject-notebooks.ts';

/** Prepared for one viewer and one addressed notebook by the gated collaboration routes. */
export type KnowledgeNotebookReadCheck = (client: AccessClient) => Promise<boolean>;

function route(id: string): number {
  const value = routeOf(id);
  if (value === null) throw new ContentNotFoundError();
  return value;
}

function documentMetadata(row: {
  document_id: string;
  revision_id: string;
  title: string;
  language: string | null;
  licence: string;
  subject_ids: string[];
}) {
  return {
    documentId: row.document_id,
    revisionId: row.revision_id,
    title: row.title,
    language: row.language,
    licence: row.licence,
    subjectIds: [...row.subject_ids],
  };
}

function baseDocument(
  row: Parameters<typeof documentMetadata>[0] & {
    canonical_bytes: Buffer;
    body_sha256: Buffer;
    reference_manifest: readonly KnowledgeReference[];
    copy_provenance: KnowledgeProvenance | null;
  },
) {
  return {
    ...documentMetadata(row),
    canonicalBytes: row.canonical_bytes.toString('base64'),
    sha256: row.body_sha256.toString('hex'),
    references: [...row.reference_manifest],
    provenance: knowledgeProvenanceOrNull(row.copy_provenance),
  };
}

function currentBytesAreSound(row: { canonical_bytes: Buffer; body_sha256: Buffer; publication_sha256: Buffer }) {
  const digest = createHash('sha256').update(row.canonical_bytes).digest();
  if (!digest.equals(row.body_sha256) || !digest.equals(row.publication_sha256))
    throw new Error('Knowledge publication digest does not match its immutable revision');
}

function knowledgeCursorBinding(
  path: string,
  accountId: string,
  query: Readonly<Record<string, string | number | boolean | null>>,
): CursorBinding {
  return { operation: path, parameters: { accountId, ...query } };
}

async function readCursor(deps: KnowledgeDependencies, binding: CursorBinding, token?: string) {
  if (token === undefined) return null;
  const cursor = decodeCursor(deps.tokens, binding, token, deps.clock().getTime());
  if (!cursor.ok) throw new KnowledgeInvalidCursorError();
  return cursor;
}

function invalidCursor(): never {
  throw new KnowledgeInvalidCursorError();
}

function validRoutedKey(value: unknown, expectedRoute: number): value is string {
  return typeof value === 'string' && routeOf(value) === expectedRoute;
}

function validCursorPosition(value: unknown): value is string {
  return typeof value === 'string' && /^(?:0|[1-9][0-9]{0,37})$/.test(value) && BigInt(value) < 10n ** 38n;
}

function validStructureRevisionNumber(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= 9_223_372_036_854_775_807n;
}

/** A public read selects the live pointer or an exact revision retained in the current publication generation.
 * Search may be behind or paused; its candidate is never authority to return an unselected revision. */
export async function readKnowledgePublicDocument(
  deps: KnowledgeDependencies,
  documentId: string,
  selection: Readonly<{ revisionId?: string }>,
  context: ReadContext,
) {
  const revisionId = selection.revisionId;
  const readContext = { actor: context.actor, deadline: context.deadline };
  const sourceRoute = route(documentId);
  if (revisionId !== undefined && route(revisionId) !== sourceRoute) throw new KnowledgeNotFoundError();
  const initial = await snapshot(deps, documentId, readContext, (client) =>
    knowledgePublicSelection(client, sourceRoute, documentId, revisionId),
  );
  const selected = initial.value;
  if (!selected || (revisionId !== undefined && revisionId !== selected.revision_id))
    throw new KnowledgeNotFoundError();
  const subjects = knowledgeSubjectTargets(selected.subject_id, selected.subject_ids);

  const visible = await prepareKnowledgeSubjectDisclosure(deps, subjects, {
    actor: { kind: 'anonymous' },
    deadline: readContext.deadline,
  });
  if (!(await visible())) throw new KnowledgeNotFoundError();

  const final = await snapshot(deps, documentId, readContext, async (client) => {
    const row = await knowledgePublicRow(client, sourceRoute, documentId, selected.publication_id);
    if (
      !row ||
      row.publication_id !== selected.publication_id ||
      row.lifecycle_generation !== selected.lifecycle_generation ||
      row.revision_id !== selected.revision_id ||
      row.subject_id !== selected.subject_id ||
      !row.publication_sha256.equals(selected.publication_sha256) ||
      (revisionId === undefined && row.current_publication_id !== selected.publication_id) ||
      (revisionId !== undefined && revisionId !== row.revision_id)
    )
      return null;
    currentBytesAreSound(row);
    return row;
  });
  if (!final.value || !(await visible())) throw new KnowledgeNotFoundError();
  const projection = await projectKnowledgePublicBody(
    deps,
    parseDocument(JSON.parse(final.value.canonical_bytes.toString('utf8'))),
    final.value.reference_manifest,
    readContext.deadline,
    {
      representation: 'public',
      documentId,
      revisionId: final.value.revision_id,
      sourceSha256: final.value.publication_sha256.toString('hex'),
      publicationId: final.value.publication_id,
    },
  );
  const canonical = serializeDocument(projection.snapshot);
  const provenance = await projectKnowledgePublicProvenance(deps, final.value.copy_provenance, readContext.deadline);
  const current = await snapshot(deps, documentId, readContext, (client) =>
    knowledgePublicSelection(client, sourceRoute, documentId, revisionId),
  );
  if (
    current.value?.publication_id !== selected.publication_id ||
    current.value?.lifecycle_generation !== selected.lifecycle_generation ||
    !(await visible())
  )
    throw new KnowledgeNotFoundError();
  // Reference and provenance disclosure can change even when the visible body stays identical.
  // Bind those fields together with the body digest, without hashing another copy of the body.
  const disclosure = {
    ...documentMetadata(final.value),
    sha256: knowledgeDigest(canonical),
    sourceSha256: final.value.publication_sha256.toString('hex'),
    references: [...projection.references],
    provenance,
    publicationId: final.value.publication_id,
    subjectId: final.value.subject_id,
    publishedAt: final.value.published_at.toISOString(),
    // Account erasure can retain an eligible selected revision without exposing an account identity.
    authorId: null,
  };
  const value = {
    document: {
      ...disclosure,
      projectionSha256: knowledgeDigest(canonicalKnowledgeJson(disclosure)),
      canonicalBytes: Buffer.from(canonical).toString('base64'),
    },
  };
  const anchors: AnchoredPosition[] = [initial.anchor, final.anchor, current.anchor];
  return { value, anchors };
}

/** Select an exact same-owner revision under the complete active ancestry and account authority. */
export async function readKnowledgePrivateRevision(
  deps: KnowledgeDependencies,
  accountId: string,
  notebookId: string,
  documentId: string,
  context: ReadContext,
  revisionId?: string,
  action: 'account:read' | 'account:update' = 'account:read',
  notebookRead?: KnowledgeNotebookReadCheck,
) {
  const readContext = { actor: context.actor, deadline: context.deadline };
  const sourceRoute = route(documentId);
  if (
    (revisionId !== undefined && route(revisionId) !== sourceRoute) ||
    readContext.actor.kind !== 'account' ||
    (!notebookRead && readContext.actor.accountId !== accountId) ||
    route(accountId) !== sourceRoute ||
    route(notebookId) !== sourceRoute
  )
    throw new KnowledgeNotFoundError();

  const check =
    notebookRead ??
    (await accessCheck(
      deps.access,
      readContext.actor,
      action,
      { route: sourceRoute, id: accountId },
      { pool: deps.pool, deadline: readContext.deadline },
    ));
  const result = await snapshot(deps, documentId, readContext, async (client) => {
    if (!(await check(client))) return null;
    const row = await knowledgePrivateRow(client, sourceRoute, notebookId, documentId, revisionId ?? null);
    if (!row || row.owner_account_id !== accountId) return null;
    const path = await knowledgeAncestorPath(client, sourceRoute, notebookId, row.placement_id);
    const stablePath = path.map(({ placement_id, parent_id }) => ({ placementId: placement_id, parentId: parent_id }));
    if (path.length > KNOWLEDGE_ANCESTOR_LIMIT + 1 || !admitsKnowledgeAncestorPath(stablePath)) return null;
    return row;
  });
  if (!result.value) throw new KnowledgeNotFoundError();
  return { value: result.value, anchor: result.anchor, check };
}

/** The private route is same-home only. Full ancestry and account authority are rechecked in the
 * notebook partition snapshot before exact current-head bytes are disclosed. */
export async function readKnowledgePrivateDocument(
  deps: KnowledgeDependencies,
  accountId: string,
  notebookId: string,
  documentId: string,
  context: ReadContext,
  revisionId?: string,
  notebookRead?: KnowledgeNotebookReadCheck,
) {
  const result = await readKnowledgePrivateRevision(
    deps,
    accountId,
    notebookId,
    documentId,
    context,
    revisionId,
    'account:read',
    notebookRead,
  );
  return {
    value: {
      document: {
        ...baseDocument(result.value),
        ...(notebookRead ? { provenance: null } : {}),
        notebookId: result.value.notebook_id,
        publicationId: result.value.current_publication_id,
        placement: {
          placementId: result.value.placement_id,
          structureRevisionId: result.value.structure_revision_id,
          notebookSubjectId: result.value.subject_id,
          notebookTitle: result.value.notebook_title,
        },
      },
    },
    anchors: [result.anchor],
  };
}

/** Reloads an owner's notebook directory with the native encrypted keyset cursor. */
export async function readKnowledgeOwnedNotebooks(
  deps: KnowledgeDependencies,
  accountId: string,
  query: KnowledgeOwnedNotebookPageInput,
  context: ReadContext,
) {
  const request = { limit: query.limit ?? KNOWLEDGE_PAGE_LIMIT, cursor: query.cursor, subjectId: query.subjectId };
  const readContext = { actor: context.actor, deadline: context.deadline };
  const sourceRoute = route(accountId);
  const limit = request.limit;
  if (readContext.actor.kind !== 'account' || readContext.actor.accountId !== accountId)
    throw new KnowledgeNotFoundError();
  if (query.view && !request.subjectId) throw new KnowledgeInvalidInputError();
  if (request.subjectId !== undefined) {
    const result = await readKnowledgeOwnedSubjectNotebookPage(deps, readContext.actor, readContext.deadline, {
      subjectId: request.subjectId,
      documents: query.view === 'documents',
      limit,
      ...(request.cursor === undefined ? {} : { cursor: request.cursor }),
    });
    return {
      value: {
        notebooks: result.rows.map(ownedNotebookView),
        ...(result.documents && { documents: result.documents }),
        next: result.next,
      },
      anchors: [result.anchor],
    };
  }
  const binding = knowledgeCursorBinding('GET /v1/accounts/:accountId/knowledge/notebooks', accountId, {
    limit,
    route: sourceRoute,
  });
  const cursor = await readCursor(deps, binding, request.cursor);
  if (
    cursor &&
    (cursor.after.length !== 2 ||
      typeof cursor.after[0] !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(cursor.after[0]) ||
      !Number.isFinite(Date.parse(cursor.after[0])) ||
      !validRoutedKey(cursor.after[1], sourceRoute))
  )
    invalidCursor();
  const after = cursor?.after as readonly string[] | undefined;
  const check = await accessCheck(
    deps.access,
    readContext.actor,
    'account:read',
    { route: sourceRoute, id: accountId },
    { pool: deps.pool, deadline: readContext.deadline },
  );
  const result = await snapshot(deps, accountId, readContext, async (client) => {
    if (!(await check(client))) return null;
    return knowledgeOwnedNotebookPage(
      client,
      sourceRoute,
      accountId,
      after ? { createdAt: after[0]!, notebookId: after[1]! } : null,
      limit + 1,
    );
  });
  if (!result.value) throw new KnowledgeNotFoundError();
  if (cursor && cursor.epoch !== result.anchor.epoch) throw new KnowledgeStaleCursorError();
  const hasMore = result.value.length > limit;
  const page = result.value.slice(0, limit);
  const last = page.at(-1);
  const next =
    hasMore && last
      ? encodeCursor(
          deps.tokens,
          binding,
          {
            epoch: result.anchor.epoch,
            after: [last.created_at_key, last.notebook_id],
          },
          deps.clock().getTime(),
        )
      : null;
  return {
    value: {
      notebooks: page.map(ownedNotebookView),
      next,
    },
    anchors: [result.anchor],
  };
}

function ownedNotebookView(row: KnowledgeOwnedNotebookRow) {
  return {
    notebookId: row.notebook_id,
    subjectId: row.subject_id,
    title: row.title,
    structureRevisionId: row.structure_revision_id,
    createdAt: row.created_at.toISOString(),
  };
}

/** Only the account owner route observes grant presence, after checking the exact live notebook. */
export function readKnowledgeOwnedNotebookMetadata(
  deps: KnowledgeDependencies,
  accountId: string,
  notebookId: string,
  context: KnowledgeReadContext,
) {
  return notebookMetadata(deps, accountId, notebookId, context, undefined, async (client, route) => ({
    unshared: await isKnowledgeNotebookUnshared(client, { route, id: notebookId }),
  }));
}

/** The collaboration route serves the same fields to all roles, including its owner. */
export function readKnowledgeNotebookMetadata(
  deps: KnowledgeDependencies,
  accountId: string,
  notebookId: string,
  context: KnowledgeReadContext,
  notebookRead?: KnowledgeNotebookReadCheck,
) {
  return notebookMetadata(deps, accountId, notebookId, context, notebookRead, () => ({}));
}

async function notebookMetadata<Extra extends object>(
  deps: KnowledgeDependencies,
  accountId: string,
  notebookId: string,
  context: KnowledgeReadContext,
  notebookRead: KnowledgeNotebookReadCheck | undefined,
  extra: (client: AccessClient, route: number) => Extra | Promise<Extra>,
) {
  const { actor, deadline } = context;
  const sourceRoute = routeOf(notebookId);
  if (
    sourceRoute === null ||
    actor.kind !== 'account' ||
    (!notebookRead && actor.accountId !== accountId) ||
    routeOf(accountId) !== sourceRoute
  )
    throw new KnowledgeNotFoundError();
  const check =
    notebookRead ??
    (await accessCheck(
      deps.access,
      actor,
      'account:read',
      { route: sourceRoute, id: accountId },
      { pool: deps.pool, deadline },
    ));
  const result = await snapshot(deps, notebookId, context, async (client) => {
    if (!(await check(client))) return null;
    const metadata = await client.query<{ title: string; subject_id: string; metadata_revision_id: string }>(
      `SELECT title,subject_id,metadata_revision_id FROM content.knowledge_notebook
       WHERE route=$1 AND notebook_id=$2 AND owner_account_id=$3 AND NOT account_erased`,
      [sourceRoute, notebookId, accountId],
    );
    const row = metadata.rows[0];
    if (!row) return null;
    return {
      notebookId,
      title: row.title,
      subjectId: row.subject_id,
      metadataRevisionId: row.metadata_revision_id,
      ...(await extra(client, sourceRoute)),
    };
  });
  if (!result.value) throw new KnowledgeNotFoundError();
  return { value: result.value, anchors: [result.anchor] };
}

/** Pages the immediate children of the current selected outline. Each request examines at most
 * 128 indexed siblings and resumes from the last eligible or examined key when rows are sparse. */
export async function readKnowledgeOutline(
  deps: KnowledgeDependencies,
  accountId: string,
  notebookId: string,
  query: KnowledgeOutlinePageInput,
  context: ReadContext,
  notebookRead?: KnowledgeNotebookReadCheck,
) {
  const page = {
    limit: query.limit ?? KNOWLEDGE_PAGE_LIMIT,
    cursor: query.cursor,
    parentPlacementId: query.parentPlacementId,
  };
  const readContext = { actor: context.actor, deadline: context.deadline };
  const sourceRoute = route(notebookId);
  const accountRoute = route(accountId);
  if (
    readContext.actor.kind !== 'account' ||
    (!notebookRead && readContext.actor.accountId !== accountId) ||
    accountRoute !== sourceRoute ||
    (page.parentPlacementId !== undefined && route(page.parentPlacementId) !== sourceRoute)
  )
    throw new KnowledgeNotFoundError();
  const parentId = page.parentPlacementId ?? null;
  const limit = page.limit;
  const appliedSubjectId = query.appliedSubjectId;
  const prefix = query.titlePrefix?.trim();
  if (
    query.titlePrefix !== undefined &&
    (!prefix ||
      prefix.includes('\0') ||
      prefix.length > 512 ||
      parentId !== null ||
      appliedSubjectId ||
      query.revisionId ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > KNOWLEDGE_PAGE_LIMIT)
  )
    throw new KnowledgeInvalidInputError();
  const binding = knowledgeCursorBinding(
    notebookRead
      ? 'GET /v1/knowledge/notebooks/:id/collaboration/outline'
      : 'GET /v1/accounts/:accountId/knowledge/notebooks/:notebookId/outline',
    readContext.actor.accountId,
    {
      limit,
      notebookId,
      parentPlacementId: parentId,
      ...(prefix ? { titlePrefix: prefix } : {}),
      ...(appliedSubjectId ? { appliedSubjectId } : {}),
    },
  );
  const cursor = await readCursor(deps, binding, page.cursor);
  const check =
    notebookRead ??
    (await accessCheck(
      deps.access,
      readContext.actor,
      'account:read',
      { route: sourceRoute, id: accountId },
      { pool: deps.pool, deadline: readContext.deadline },
    ));
  if (prefix) {
    const [structure, titles, document] = cursor?.after ?? [];
    if (
      cursor &&
      (cursor.after.length !== 3 ||
        !validRoutedKey(structure, sourceRoute) ||
        typeof titles !== 'string' ||
        !validRoutedKey(document, sourceRoute))
    )
      invalidCursor();
    const result = await snapshot(deps, notebookId, readContext, async (client) => {
      if (!(await check(client))) return null;
      const notebook = await knowledgeNotebookSelection(client, sourceRoute, notebookId);
      if (!notebook || notebook.owner_account_id !== accountId) return null;
      const { structure_revision_id: structureRevisionId, title_revision_id: titleRevisionId } = notebook;
      if (cursor && (structure !== structureRevisionId || titles !== titleRevisionId))
        throw new KnowledgeStaleCursorError();
      const page = await knowledgeTitlePage(
        client,
        sourceRoute,
        notebookId,
        prefix,
        typeof document === 'string' ? document : undefined,
        limit,
      );
      return { structureRevisionId, titleRevisionId, ...page };
    });
    if (!result.value) throw new KnowledgeNotFoundError();
    if (cursor && cursor.epoch !== result.anchor.epoch) throw new KnowledgeStaleCursorError();
    const { last, ...page } = result.value;
    const next = last
      ? encodeCursor(
          deps.tokens,
          binding,
          {
            epoch: result.anchor.epoch,
            after: [page.structureRevisionId, page.titleRevisionId, last],
          },
          deps.clock().getTime(),
        )
      : null;
    return {
      value: { notebookId, titlePrefix: prefix, parentPlacementId: null, ...page, next },
      anchors: [result.anchor],
    };
  }
  if (
    cursor &&
    (cursor.after.length !== 3 ||
      !validRoutedKey(cursor.after[0], sourceRoute) ||
      !validCursorPosition(cursor.after[1]) ||
      !validRoutedKey(cursor.after[2], sourceRoute))
  )
    invalidCursor();
  const after = cursor?.after as readonly string[] | undefined;
  const verifyAppliedSubject = appliedSubjectId
    ? await prepareKnowledgeSubjectDisclosure(deps, [appliedSubjectId], readContext)
    : undefined;
  if (verifyAppliedSubject && !(await verifyAppliedSubject())) throw new KnowledgeNotFoundError();
  const result = await snapshot(deps, notebookId, readContext, async (client) => {
    if (!(await check(client))) return null;
    const notebook = await knowledgeNotebookSelection(client, sourceRoute, notebookId);
    if (!notebook || notebook.owner_account_id !== accountId) return null;
    if (cursor && after?.[0] !== notebook.structure_revision_id) throw new KnowledgeStaleCursorError();

    // All siblings share this complete, live path in the notebook snapshot.
    const ancestors = parentId === null ? [] : await knowledgeAncestorPath(client, sourceRoute, notebookId, parentId);
    const parentPath = ancestors.map(({ placement_id, parent_id }) => ({
      placementId: placement_id,
      parentId: parent_id,
    }));
    if (parentId !== null && !admitsKnowledgeAncestorPath(parentPath)) return null;
    const parentPlacementId = parentPath[0]?.placementId ?? null;
    const ancestorIds = new Set(parentPath.map((entry) => entry.placementId));

    const candidates = await knowledgeOutlineChildrenPage(
      client,
      sourceRoute,
      notebookId,
      parentId,
      after ? { position: after[1]!, placementId: after[2]! } : null,
      KNOWLEDGE_OUTLINE_SCAN_LIMIT + 1,
    );
    const examined = candidates.slice(0, KNOWLEDGE_OUTLINE_SCAN_LIMIT);
    const matched =
      appliedSubjectId && examined.length
        ? new Set(
            (
              await client.query<{ document_id: string }>(
                `SELECT d.document_id
               FROM content.knowledge_document d
               JOIN content.knowledge_revision r
                 ON r.route=d.route AND r.document_id=d.document_id AND r.revision_id=d.head_revision_id
               WHERE d.route=$1 AND d.notebook_id=$2 AND d.document_id=ANY($3::uuid[])
                 AND d.deleted_at IS NULL AND NOT d.account_erased AND $4::uuid=ANY(r.subject_ids)`,
                [sourceRoute, notebookId, examined.map((candidate) => candidate.document_id), appliedSubjectId],
              )
            ).rows.map((row) => row.document_id),
          )
        : null;
    const placements: (typeof examined)[number][] = [];
    let nextAfter: Readonly<{ position: string; placementId: string }> | null = null;
    for (const candidate of examined) {
      if (matched && !matched.has(candidate.document_id)) continue;
      // Check the new edge and child after the raw range so hidden rows still count toward the scan limit.
      if (
        candidate.lifecycle_eligible !== true ||
        candidate.parent_id !== parentPlacementId ||
        parentPath.length > KNOWLEDGE_ANCESTOR_LIMIT ||
        ancestorIds.has(candidate.placement_id)
      )
        continue;
      placements.push(candidate);
      if (placements.length > limit) {
        placements.pop();
        const last = placements.at(-1);
        nextAfter = last ? { position: last.position, placementId: last.placement_id } : null;
        break;
      }
    }
    if (nextAfter === null && candidates.length > KNOWLEDGE_OUTLINE_SCAN_LIMIT) {
      const last = examined.at(-1);
      if (last) nextAfter = { position: last.position, placementId: last.placement_id };
    }
    return { structureRevisionId: notebook.structure_revision_id, placements, nextAfter };
  });
  if (!result.value || (verifyAppliedSubject && !(await verifyAppliedSubject()))) throw new KnowledgeNotFoundError();
  if (cursor && cursor.epoch !== result.anchor.epoch) throw new KnowledgeStaleCursorError();
  const next = result.value.nextAfter
    ? encodeCursor(
        deps.tokens,
        binding,
        {
          epoch: result.anchor.epoch,
          after: [
            result.value.structureRevisionId,
            result.value.nextAfter.position,
            result.value.nextAfter.placementId,
          ],
        },
        deps.clock().getTime(),
      )
    : null;
  return {
    value: {
      notebookId,
      structureRevisionId: result.value.structureRevisionId,
      parentPlacementId: parentId,
      placements: result.value.placements.map((row) => ({
        placementId: row.placement_id,
        documentId: row.document_id,
        parentPlacementId: row.parent_id,
        position: row.position,
        title: row.title,
      })),
      next,
    },
    anchors: [result.anchor],
  };
}

export async function readKnowledgeHistoricalOutline(
  deps: KnowledgeDependencies,
  accountId: string,
  notebookId: string,
  revisionId: string,
  query: KnowledgeOutlinePageInput,
  context: ReadContext,
) {
  const pageInput = {
    limit: query.limit ?? KNOWLEDGE_PAGE_LIMIT,
    cursor: query.cursor,
    parentPlacementId: query.parentPlacementId,
  };
  const readContext = { actor: context.actor, deadline: context.deadline };
  const sourceRoute = route(notebookId);
  const accountRoute = route(accountId);
  if (
    readContext.actor.kind !== 'account' ||
    readContext.actor.accountId !== accountId ||
    accountRoute !== sourceRoute ||
    route(revisionId) !== sourceRoute ||
    (pageInput.parentPlacementId !== undefined && route(pageInput.parentPlacementId) !== sourceRoute)
  )
    throw new KnowledgeNotFoundError();
  const parentId = pageInput.parentPlacementId ?? null;
  const limit = pageInput.limit;
  const binding = knowledgeCursorBinding(
    'GET /v1/accounts/:accountId/knowledge/notebooks/:notebookId/outline@revision',
    accountId,
    { limit, notebookId, parentPlacementId: parentId, revisionId },
  );
  const cursor = await readCursor(deps, binding, pageInput.cursor);
  if (
    cursor &&
    (cursor.after.length !== 2 ||
      !validCursorPosition(cursor.after[0]) ||
      !validRoutedKey(cursor.after[1], sourceRoute))
  )
    invalidCursor();
  const after = cursor?.after as readonly string[] | undefined;
  const check = await accessCheck(
    deps.access,
    readContext.actor,
    'account:read',
    { route: sourceRoute, id: accountId },
    { pool: deps.pool, deadline: readContext.deadline },
  );
  const result = await snapshot(deps, notebookId, readContext, async (client) => {
    if (!(await check(client))) return null;
    const notebook = await knowledgeNotebookSelection(client, sourceRoute, notebookId);
    if (!notebook || notebook.owner_account_id !== accountId) return null;
    const selected = await client.query<{ revision_number: string; history_complete: boolean }>(
      `SELECT revision_number::text AS revision_number,history_complete
       FROM content.knowledge_structure_revision
       WHERE route=$1 AND notebook_id=$2 AND revision_id=$3`,
      [sourceRoute, notebookId, revisionId],
    );
    const structure = selected.rows[0];
    if (!structure?.history_complete) return null;

    if (parentId !== null) {
      const path = await knowledgeAncestorPath(client, sourceRoute, notebookId, parentId);
      if (
        path[0]?.placement_id !== parentId ||
        !admitsKnowledgeAncestorPath(
          path.map(({ placement_id, parent_id }) => ({ placementId: placement_id, parentId: parent_id })),
        )
      )
        return null;
    }
    const root = await client.query<{ root_page_id: string | null }>(
      `SELECT root_page_id FROM content.knowledge_structure_parent_root
       WHERE route=$1 AND notebook_id=$2 AND parent_id IS NOT DISTINCT FROM $3 AND revision_number <= $4
       ORDER BY revision_number DESC LIMIT 1`,
      [sourceRoute, notebookId, parentId, structure.revision_number],
    );
    if (root.rowCount === 0) return null;
    const candidates = await readKnowledgeOrderPage(
      client,
      sourceRoute,
      notebookId,
      root.rows[0]!.root_page_id,
      after ? { position: BigInt(after[0]!), placementId: after[1]! } : null,
      limit + 1,
    );
    const titles =
      candidates.length === 0
        ? { rows: [] as { document_id: string; title: string }[] }
        : await client.query<{ document_id: string; title: string }>(
            `SELECT document.document_id,revision.title
             FROM content.knowledge_document document
             JOIN content.knowledge_revision revision
               ON revision.route=document.route AND revision.document_id=document.document_id
              AND revision.revision_id=document.head_revision_id
             WHERE document.route=$1 AND document.notebook_id=$2 AND document.document_id=ANY($3::uuid[])
               AND content.knowledge_document_eligible(document.route,document.document_id)`,
            [sourceRoute, notebookId, candidates.map(({ documentId }) => documentId)],
          );
    const titleByDocument = new Map(titles.rows.map(({ document_id, title }) => [document_id, title]));
    return {
      revisionNumber: structure.revision_number,
      rootPageId: root.rows[0]!.root_page_id,
      placements: candidates.map((placement) => ({
        ...placement,
        title: titleByDocument.get(placement.documentId),
      })),
    };
  });
  if (!result.value) throw new KnowledgeNotFoundError();
  if (cursor && cursor.epoch !== result.anchor.epoch) throw new KnowledgeStaleCursorError();
  const hasMore = result.value.placements.length > limit;
  const page = result.value.placements.slice(0, limit);
  const last = page.at(-1);
  const next =
    hasMore && last
      ? encodeCursor(
          deps.tokens,
          binding,
          { epoch: result.anchor.epoch, after: [last.position.toString(), last.placementId] },
          deps.clock().getTime(),
        )
      : null;
  return {
    value: {
      notebookId,
      structureRevisionId: revisionId,
      revisionNumber: result.value.revisionNumber,
      parentPlacementId: parentId,
      placements: page
        .filter((row): row is typeof row & { title: string } => row.title !== undefined)
        .map((row) => ({
          placementId: row.placementId,
          documentId: row.documentId,
          parentPlacementId: row.parentId,
          position: row.position.toString(),
          title: row.title,
        })),
      next,
    },
    anchors: [result.anchor],
  };
}

export async function readKnowledgeStructureHistory(
  deps: KnowledgeDependencies,
  accountId: string,
  notebookId: string,
  query: KnowledgeStructureHistoryInput,
  context: ReadContext,
) {
  const page = { limit: query.limit ?? KNOWLEDGE_PAGE_LIMIT, cursor: query.cursor };
  const readContext = { actor: context.actor, deadline: context.deadline };
  const sourceRoute = route(notebookId);
  if (
    readContext.actor.kind !== 'account' ||
    readContext.actor.accountId !== accountId ||
    route(accountId) !== sourceRoute
  )
    throw new KnowledgeNotFoundError();
  const limit = page.limit;
  const binding = knowledgeCursorBinding(
    'GET /v1/accounts/:accountId/knowledge/notebooks/:notebookId/history',
    accountId,
    { limit, notebookId },
  );
  const cursor = await readCursor(deps, binding, page.cursor);
  if (cursor && (cursor.after.length !== 1 || !validStructureRevisionNumber(cursor.after[0]))) invalidCursor();
  const after = cursor?.after[0];
  const check = await accessCheck(
    deps.access,
    readContext.actor,
    'account:read',
    { route: sourceRoute, id: accountId },
    { pool: deps.pool, deadline: readContext.deadline },
  );
  const result = await snapshot(deps, notebookId, readContext, async (client) => {
    if (!(await check(client))) return null;
    const notebook = await knowledgeNotebookSelection(client, sourceRoute, notebookId);
    if (!notebook || notebook.owner_account_id !== accountId) return null;
    const revisions = await client.query<{
      revision_id: string;
      revision_number: string;
      history_complete: boolean;
      change_kind: KnowledgeStructureChangeKind;
      created_at: Date;
    }>(
      `SELECT revision_id,revision_number::text AS revision_number,history_complete,change_kind,created_at
       FROM content.knowledge_structure_revision r
       WHERE route=$1 AND notebook_id=$2 AND ($3::bigint IS NULL OR r.revision_number < $3::bigint)
       ORDER BY r.revision_number DESC LIMIT $4`,
      [sourceRoute, notebookId, after ?? null, limit + 1],
    );
    const page = revisions.rows.slice(0, limit);
    const revisionNumbers = page.map(({ revision_number }) => revision_number);
    const changes =
      revisionNumbers.length === 0
        ? {
            rows: [] as {
              revision_number: string;
              placement_id: string;
              action: KnowledgeStructureChangeAction;
              previous_parent_id: string | null;
              previous_position: string | null;
              parent_id: string | null;
              position: string;
            }[],
          }
        : await client.query<{
            revision_number: string;
            placement_id: string;
            action: KnowledgeStructureChangeAction;
            previous_parent_id: string | null;
            previous_position: string | null;
            parent_id: string | null;
            position: string;
          }>(
            `SELECT revision_number::text AS revision_number,placement_id,action,previous_parent_id,
                    previous_position::text AS previous_position,parent_id,position::text AS position
             FROM content.knowledge_structure_change c
             WHERE route=$1 AND notebook_id=$2 AND c.revision_number=ANY($3::bigint[])
             ORDER BY c.revision_number DESC,placement_id`,
            [sourceRoute, notebookId, revisionNumbers],
          );
    return {
      rows: page.map((revision) => ({
        ...revision,
        changes: changes.rows
          .filter((change) => change.revision_number === revision.revision_number)
          .map((change) => ({
            placementId: change.placement_id,
            action: change.action,
            previousParentPlacementId: change.previous_parent_id,
            previousPosition: change.previous_position,
            parentPlacementId: change.parent_id,
            position: change.position,
          })),
      })),
      hasMore: revisions.rows.length > limit,
    };
  });
  if (!result.value) throw new KnowledgeNotFoundError();
  if (cursor && cursor.epoch !== result.anchor.epoch) throw new KnowledgeStaleCursorError();
  const last = result.value.rows.at(-1);
  const next =
    result.value.hasMore && last
      ? encodeCursor(
          deps.tokens,
          binding,
          { epoch: result.anchor.epoch, after: [last.revision_number] },
          deps.clock().getTime(),
        )
      : null;
  return {
    value: {
      notebookId,
      revisions: result.value.rows.map((revision) => ({
        structureRevisionId: revision.revision_id,
        revisionNumber: revision.revision_number,
        historyAvailable: revision.history_complete,
        changeKind: revision.change_kind,
        createdAt: revision.created_at.toISOString(),
        changes: revision.changes,
      })),
      next,
    },
    anchors: [result.anchor],
  };
}

type PrivateRevisionHistoryRow = Readonly<{
  saved_by: 'owner' | 'collaborator' | 'unavailable';
  document_id: string;
  revision_id: string;
  title: string;
  language: string | null;
  body_sha256: Buffer;
  licence: string;
  created_at: Date;
  created_at_key: string;
}>;
type PrivateRevisionBodyRow = Readonly<{
  document_id: string;
  revision_id: string;
  title: string;
  language: string | null;
  canonical_bytes: Buffer;
  body_sha256: Buffer;
  licence: string;
  subject_ids: string[];
  reference_manifest: readonly KnowledgeReference[];
  copy_provenance: KnowledgeProvenance | null;
}>;
type PrivateRevisionSelection<Row> = Readonly<{ subjectId: string; headRevisionId: string; revisions: Row[] }> | null;

function exactPrivateRevisions(
  deps: KnowledgeDependencies,
  accountId: string,
  notebookId: string,
  documentId: string,
  revisionIds: null,
  after: Readonly<{ createdAt: string; revisionId: string }> | null,
  limit: number,
  context: ReadContext,
  notebookRead?: KnowledgeNotebookReadCheck,
): Promise<Anchored<PrivateRevisionSelection<PrivateRevisionHistoryRow>>>;
function exactPrivateRevisions(
  deps: KnowledgeDependencies,
  accountId: string,
  notebookId: string,
  documentId: string,
  revisionIds: readonly string[],
  after: null,
  limit: number,
  context: ReadContext,
  notebookRead?: KnowledgeNotebookReadCheck,
): Promise<Anchored<PrivateRevisionSelection<PrivateRevisionBodyRow>>>;
async function exactPrivateRevisions(
  deps: KnowledgeDependencies,
  accountId: string,
  notebookId: string,
  documentId: string,
  revisionIds: readonly string[] | null,
  after: Readonly<{ createdAt: string; revisionId: string }> | null,
  limit: number,
  context: ReadContext,
  notebookRead?: KnowledgeNotebookReadCheck,
): Promise<Anchored<PrivateRevisionSelection<PrivateRevisionHistoryRow | PrivateRevisionBodyRow>>> {
  const selectedRevisionIds = revisionIds === null ? null : [...revisionIds];
  const selectedAfter = after === null ? null : { createdAt: after.createdAt, revisionId: after.revisionId };
  const readContext = { actor: context.actor, deadline: context.deadline };
  const sourceRoute = route(documentId);
  if (
    readContext.actor.kind !== 'account' ||
    (!notebookRead && readContext.actor.accountId !== accountId) ||
    route(accountId) !== sourceRoute ||
    route(notebookId) !== sourceRoute ||
    selectedRevisionIds?.some((revisionId) => route(revisionId) !== sourceRoute)
  )
    throw new KnowledgeNotFoundError();
  const check =
    notebookRead ??
    (await accessCheck(
      deps.access,
      readContext.actor,
      'account:read',
      { route: sourceRoute, id: accountId },
      { pool: deps.pool, deadline: readContext.deadline },
    ));
  return snapshot(deps, documentId, readContext, async (client) => {
    if (!(await check(client))) return null;
    const identity = await client.query<{ subject_id: string; placement_id: string; head_revision_id: string | null }>(
      `SELECT notebook.subject_id,placement.placement_id,document.head_revision_id
       FROM content.knowledge_document document
       JOIN content.knowledge_notebook notebook
         ON notebook.route=document.route AND notebook.notebook_id=document.notebook_id
       JOIN content.knowledge_placement placement
         ON placement.route=document.route AND placement.notebook_id=document.notebook_id
        AND placement.document_id=document.document_id
       WHERE document.route=$1 AND document.notebook_id=$2 AND document.document_id=$3
         AND notebook.owner_account_id=$4
         AND content.knowledge_document_eligible(document.route,document.document_id)`,
      [sourceRoute, notebookId, documentId, accountId],
    );
    const selected = identity.rows[0];
    if (!selected?.head_revision_id) return null;
    const path = await knowledgeAncestorPath(client, sourceRoute, notebookId, selected.placement_id);
    const stablePath = path.map(({ placement_id, parent_id }) => ({ placementId: placement_id, parentId: parent_id }));
    if (
      path.length > KNOWLEDGE_ANCESTOR_LIMIT + 1 ||
      path[0]?.placement_id !== selected.placement_id ||
      !admitsKnowledgeAncestorPath(stablePath)
    )
      return null;

    const revisions =
      selectedRevisionIds !== null
        ? await client.query<PrivateRevisionBodyRow>(
            `SELECT document_id,revision_id,title,language,canonical_bytes,body_sha256,licence,subject_ids,
                    reference_manifest,copy_provenance
             FROM content.knowledge_revision
             WHERE route=$1 AND document_id=$2 AND revision_id=ANY($3::uuid[])`,
            [sourceRoute, documentId, selectedRevisionIds],
          )
        : await client.query<PrivateRevisionHistoryRow>(
            `SELECT document_id,revision_id,title,language,body_sha256,licence,created_at,
                    CASE WHEN author_account_id IS NULL THEN 'unavailable'
                         WHEN author_account_id=$6::uuid THEN 'owner' ELSE 'collaborator' END AS saved_by,
                    to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at_key
             FROM content.knowledge_revision
             WHERE route=$1 AND document_id=$2
               AND ($3::timestamptz IS NULL OR (created_at,revision_id) < ($3::timestamptz,$4::uuid))
             ORDER BY created_at DESC,revision_id DESC LIMIT $5`,
            [
              sourceRoute,
              documentId,
              selectedAfter?.createdAt ?? null,
              selectedAfter?.revisionId ?? null,
              limit,
              accountId,
            ],
          );
    return { subjectId: selected.subject_id, headRevisionId: selected.head_revision_id, revisions: revisions.rows };
  });
}

function revisionBytesAreSound(row: { canonical_bytes: Buffer; body_sha256: Buffer }): void {
  const digest = createHash('sha256').update(row.canonical_bytes).digest();
  if (!digest.equals(row.body_sha256)) throw new Error('Knowledge revision digest does not match its immutable bytes');
}

async function verifyKnowledgeSubjects(
  deps: KnowledgeDependencies,
  notebookSubjectId: string,
  revisions: readonly Readonly<{ subject_ids: string[] }>[],
  context: ReadContext,
) {
  const subjectIds = new Set<string>();
  for (const revision of revisions) {
    for (const subjectId of knowledgeSubjectTargets(notebookSubjectId, revision.subject_ids)) subjectIds.add(subjectId);
  }
  if (revisions.length === 0) subjectIds.add(notebookSubjectId);
  const verify = await prepareKnowledgeSubjectDisclosure(deps, [...subjectIds], context);
  if (!(await verify())) throw new KnowledgeNotFoundError();
  return verify;
}

export async function readKnowledgeDocumentHistory(
  deps: KnowledgeDependencies,
  accountId: string,
  notebookId: string,
  documentId: string,
  query: KnowledgePageInput,
  context: ReadContext,
) {
  const request = { limit: query.limit ?? KNOWLEDGE_PAGE_LIMIT, cursor: query.cursor };
  const readContext = { actor: context.actor, deadline: context.deadline };
  const sourceRoute = route(documentId);
  if (route(accountId) !== sourceRoute || route(notebookId) !== sourceRoute) throw new KnowledgeNotFoundError();
  const limit = request.limit;
  const binding = knowledgeCursorBinding(
    'GET /v1/accounts/:accountId/knowledge/notebooks/:notebookId/documents/:documentId/history',
    accountId,
    { documentId, limit, notebookId },
  );
  const cursor = await readCursor(deps, binding, request.cursor);
  if (
    cursor &&
    (cursor.after.length !== 2 ||
      typeof cursor.after[0] !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(cursor.after[0]) ||
      !validRoutedKey(cursor.after[1], sourceRoute))
  )
    invalidCursor();
  const after = cursor?.after as readonly string[] | undefined;
  const first = await exactPrivateRevisions(
    deps,
    accountId,
    notebookId,
    documentId,
    null,
    after ? { createdAt: after[0]!, revisionId: after[1]! } : null,
    limit + 1,
    readContext,
  );
  if (!first.value) throw new KnowledgeNotFoundError();
  const verifySubjects = await verifyKnowledgeSubjects(deps, first.value.subjectId, [], readContext);
  const second = await exactPrivateRevisions(
    deps,
    accountId,
    notebookId,
    documentId,
    null,
    after ? { createdAt: after[0]!, revisionId: after[1]! } : null,
    limit + 1,
    readContext,
  );
  if (!second.value || !(await verifySubjects())) throw new KnowledgeNotFoundError();
  if (cursor && (cursor.epoch !== first.anchor.epoch || cursor.epoch !== second.anchor.epoch))
    throw new KnowledgeStaleCursorError();
  const rows = second.value.revisions;
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const next =
    hasMore && last
      ? encodeCursor(
          deps.tokens,
          binding,
          { epoch: second.anchor.epoch, after: [last.created_at_key, last.revision_id] },
          deps.clock().getTime(),
        )
      : null;
  return {
    value: {
      documentId,
      headRevisionId: second.value.headRevisionId,
      revisions: page.map((row) => ({
        revisionId: row.revision_id,
        savedBy: row.saved_by,
        title: row.title,
        language: row.language,
        sha256: row.body_sha256.toString('hex'),
        licence: row.licence,
        createdAt: row.created_at.toISOString(),
      })),
      next,
    },
    anchors: [first.anchor, second.anchor],
  };
}

export async function readKnowledgeDocumentCompare(
  deps: KnowledgeDependencies,
  accountId: string,
  notebookId: string,
  documentId: string,
  revisionIds: readonly [string, string],
  context: ReadContext,
  notebookRead?: KnowledgeNotebookReadCheck,
) {
  const selectedRevisionIds: readonly [string, string] = [revisionIds[0], revisionIds[1]];
  const readContext = { actor: context.actor, deadline: context.deadline };
  if (selectedRevisionIds[0] === selectedRevisionIds[1]) throw new KnowledgeInvalidInputError();
  const first = await exactPrivateRevisions(
    deps,
    accountId,
    notebookId,
    documentId,
    selectedRevisionIds,
    null,
    2,
    readContext,
    notebookRead,
  );
  if (!first.value || first.value.revisions.length !== 2) throw new KnowledgeNotFoundError();
  const verifySubjects = await verifyKnowledgeSubjects(deps, first.value.subjectId, first.value.revisions, readContext);

  const second = await exactPrivateRevisions(
    deps,
    accountId,
    notebookId,
    documentId,
    selectedRevisionIds,
    null,
    2,
    readContext,
    notebookRead,
  );
  if (!second.value || !(await verifySubjects())) throw new KnowledgeNotFoundError();
  if (first.anchor.epoch !== second.anchor.epoch) throw new KnowledgeStaleCursorError();
  const byId = new Map(second.value.revisions.map((row) => [row.revision_id, row]));
  const left = byId.get(selectedRevisionIds[0]);
  const right = byId.get(selectedRevisionIds[1]);
  if (!left || !right) throw new KnowledgeNotFoundError();
  revisionBytesAreSound(left);
  revisionBytesAreSound(right);
  return {
    value: {
      documentId,
      left: { ...baseDocument(left), ...(notebookRead ? { provenance: null } : {}) },
      right: { ...baseDocument(right), ...(notebookRead ? { provenance: null } : {}) },
    },
    anchors: [first.anchor, second.anchor],
  };
}
