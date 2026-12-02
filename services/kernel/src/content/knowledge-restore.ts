import {
  normalizeDocument,
  parseDocument,
  serializeDocument,
  type DocumentNode,
  type DocumentSnapshot,
} from '@rezics/document';
import type { Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { accessCheck } from './access-port.ts';
import { DocumentTooLargeError, InvalidDocumentError, MAX_DOCUMENT_BYTES } from './document.ts';
import { writeKnowledgeDocument, writeRestoredKnowledgeNotebook } from './knowledge-commands.ts';
import {
  KnowledgeNotFoundError,
  type KnowledgeCommandContext,
  type KnowledgeDependencies,
  type KnowledgeReadContext,
} from './knowledge-model.ts';
import {
  knowledgeProvenanceOrNull,
  makeKnowledgeExport,
  remapKnowledgeCopy,
  type KnowledgeExport,
} from './knowledge-portable.ts';
import {
  KNOWLEDGE_BACKUP_BYTE_LIMIT,
  KNOWLEDGE_BACKUP_DOCUMENT_LIMIT,
  makeKnowledgeNotebookBackup,
  parseKnowledgeNotebookBackup,
  parseKnowledgeRestoreDocument,
  remapKnowledgeRestore,
} from './knowledge-restore-portable.ts';
import { knowledgeOutlineChildrenPage, knowledgePrivateRow } from './knowledge-store.ts';
import { snapshot } from './reads.ts';

const BACKUP_PLACEMENT_SCAN_LIMIT = 128;

/** A portable file carries no media bytes or source read/claim authority. Keep anchors and body order. */
function projectKnowledgeRestoreSnapshot(snapshot: DocumentSnapshot): DocumentSnapshot {
  const rewrite = (node: DocumentNode): DocumentNode => {
    if (node.type === 'image' || node.type === 'media') {
      return {
        type: 'paragraph',
        attrs: { id: node.attrs!.id! },
        content: [{ type: 'text', text: 'Unavailable media' }],
      };
    }
    return { ...node, ...(node.content ? { content: node.content.map(rewrite) } : {}) };
  };
  return normalizeDocument({ ...snapshot, doc: rewrite(snapshot.doc) });
}

function previewRestorableSnapshot(document: KnowledgeExport): DocumentSnapshot {
  const projected = projectKnowledgeRestoreSnapshot(document.snapshot);
  // UUIDs can expand short source IDs, including fragment links. Count the rewritten shape using
  // equally sized IDs so the preview respects the canonical body limit at the destination.
  let next = 0;
  const remapped = remapKnowledgeCopy(projected, document.references, () => String(++next).padStart(36, '0'));
  if (Buffer.byteLength(serializeDocument(remapped.snapshot)) > MAX_DOCUMENT_BYTES) throw new DocumentTooLargeError();
  return projected;
}

function ownerRoute(actor: Actor, ownerId: string): number {
  const route = routeOf(ownerId);
  if (route === null || actor.kind !== 'account' || actor.accountId !== ownerId) throw new KnowledgeNotFoundError();
  return route;
}

async function readOwnedNotebook<T>(
  deps: KnowledgeDependencies,
  ownerId: string,
  notebookId: string,
  context: KnowledgeReadContext,
  read: (
    tx: import('../command/command.ts').CommandTransaction,
    route: number,
    notebook: { title: string; subject_id: string; structure_revision_id: string },
  ) => Promise<T>,
) {
  const route = ownerRoute(context.actor, ownerId);
  if (routeOf(notebookId) !== route) throw new KnowledgeNotFoundError();
  const allowed = await accessCheck(
    deps.access,
    context.actor,
    'account:read',
    { route, id: ownerId },
    { pool: deps.pool, deadline: context.deadline },
  );
  const result = await snapshot(deps, notebookId, context, async (tx) => {
    if (!(await allowed(tx))) throw new KnowledgeNotFoundError();
    const selected = await tx.query<{ title: string; subject_id: string; structure_revision_id: string }>(
      `SELECT title,subject_id,structure_revision_id FROM content.knowledge_notebook
       WHERE route=$1 AND notebook_id=$2 AND owner_account_id=$3 AND NOT account_erased`,
      [route, notebookId, ownerId],
    );
    const notebook = selected.rows[0];
    if (!notebook) throw new KnowledgeNotFoundError();
    return read(tx, route, notebook);
  });
  return { value: result.value, anchors: [result.anchor] };
}

function preparedRestoreDocuments(
  documents: readonly KnowledgeExport[],
  destinations: readonly Readonly<{ documentId: string; revisionId: string }>[],
) {
  const remapped = remapKnowledgeRestore(
    documents.map((document, index) => ({
      document,
      documentId: destinations[index]!.documentId,
      revisionId: destinations[index]!.revisionId,
      snapshot: projectKnowledgeRestoreSnapshot(document.snapshot),
    })),
  );
  return documents.map((document, index) => ({
    input: {
      title: document.title,
      language: document.language,
      licence: document.licence,
      subjectIds: document.subjectIds,
      body: remapped[index]!.snapshot,
      references: remapped[index]!.references,
    },
    provenance: null,
  }));
}

export async function previewKnowledgeDocumentRestore(
  deps: KnowledgeDependencies,
  notebookId: string,
  value: unknown,
  context: KnowledgeReadContext,
) {
  const ownerId = context.actor.kind === 'account' ? context.actor.accountId : '';
  const result = await readOwnedNotebook(deps, ownerId, notebookId, context, async (_tx, _route, notebook) => ({
    structureRevisionId: notebook.structure_revision_id,
  }));
  const document = parseKnowledgeRestoreDocument(value);
  return {
    value: {
      ...result.value,
      sha256: document.sha256,
      title: document.title,
      language: document.language,
      licence: document.licence,
      snapshot: previewRestorableSnapshot(document),
      referenceCount: document.references.length,
    },
    anchors: result.anchors,
  };
}

export async function restoreKnowledgeDocument(
  deps: KnowledgeDependencies,
  actor: Actor,
  notebookId: string,
  input: Readonly<{
    document: unknown;
    sha256: string;
    expectedStructureRevisionId: string;
    parentPlacementId: string | null;
  }>,
  context: KnowledgeCommandContext,
) {
  if (actor.kind !== 'account') throw new KnowledgeNotFoundError();
  const { sha256, expectedStructureRevisionId, parentPlacementId } = input;
  const document = structuredClone(parseKnowledgeRestoreDocument(input.document));
  if (document.sha256 !== sha256) throw new InvalidDocumentError('Knowledge document preview digest mismatch');
  const placement = { expectedStructureRevisionId, parentPlacementId };
  return writeKnowledgeDocument(deps, actor, notebookId, placement, context, {
    kind: 'content.knowledge.document.restore_from_export',
    receiptInput: { ...placement, sha256 },
    prepare: async (destination) => preparedRestoreDocuments([document], [destination])[0]!,
  });
}

export async function backupKnowledgeNotebook(
  deps: KnowledgeDependencies,
  accountId: string,
  notebookId: string,
  context: KnowledgeReadContext,
) {
  return readOwnedNotebook(deps, accountId, notebookId, context, async (tx, route, notebook) => {
    // Explore only active paths; a trashed parent never enters the queue. Check a finite sibling
    // prefix with one lookahead and reject overflow before returning a misleading partial archive.
    const parents: (string | null)[] = [null];
    const documents: { placementId: string; parentPlacementId: string | null; document: KnowledgeExport }[] = [];
    let examined = 0;
    let bytes = 0;
    for (const parentId of parents) {
      const page = await knowledgeOutlineChildrenPage(
        tx,
        route,
        notebookId,
        parentId,
        null,
        BACKUP_PLACEMENT_SCAN_LIMIT - examined + 1,
      );
      examined += page.length;
      if (examined > BACKUP_PLACEMENT_SCAN_LIMIT) throw new DocumentTooLargeError();
      for (const placement of page) {
        const current = await knowledgePrivateRow(tx, route, notebookId, placement.document_id);
        if (!current) continue;
        bytes += current.canonical_bytes.byteLength;
        if (documents.length >= KNOWLEDGE_BACKUP_DOCUMENT_LIMIT || bytes > KNOWLEDGE_BACKUP_BYTE_LIMIT)
          throw new DocumentTooLargeError();
        const document = makeKnowledgeExport({
          representation: 'authoring',
          selection: {
            representation: 'authoring',
            documentId: current.document_id,
            revisionId: current.revision_id,
            sha256: current.body_sha256.toString('hex'),
          },
          title: current.title,
          language: current.language,
          licence: current.licence,
          subjectIds: current.subject_ids,
          snapshot: parseDocument(JSON.parse(current.canonical_bytes.toString('utf8'))),
          references: current.reference_manifest,
          provenance: knowledgeProvenanceOrNull(current.copy_provenance),
        });
        previewRestorableSnapshot(document);
        documents.push({ placementId: placement.placement_id, parentPlacementId: parentId, document });
        parents.push(placement.placement_id);
      }
    }
    return makeKnowledgeNotebookBackup({ title: notebook.title, subjectId: notebook.subject_id, documents });
  });
}

export async function previewKnowledgeNotebookRestore(
  deps: KnowledgeDependencies,
  value: unknown,
  context: KnowledgeReadContext,
) {
  const ownerId = context.actor.kind === 'account' ? context.actor.accountId : '';
  const route = ownerRoute(context.actor, ownerId);
  const allowed = await accessCheck(
    deps.access,
    context.actor,
    'account:read',
    { route, id: ownerId },
    { pool: deps.pool, deadline: context.deadline },
  );
  const result = await snapshot(deps, ownerId, context, (tx) => allowed(tx));
  if (!result.value) throw new KnowledgeNotFoundError();
  const backup = parseKnowledgeNotebookBackup(value);
  for (const { document } of backup.documents) previewRestorableSnapshot(document);
  return {
    value: {
      sha256: backup.sha256,
      title: backup.title,
      subjectId: backup.subjectId,
      documentCount: backup.documents.length,
    },
    anchors: [result.anchor],
  };
}

export async function restoreKnowledgeNotebook(
  deps: KnowledgeDependencies,
  actor: Actor,
  input: Readonly<{ backup: unknown; sha256: string }>,
  context: KnowledgeCommandContext,
) {
  if (actor.kind !== 'account') throw new KnowledgeNotFoundError();
  const backup = structuredClone(parseKnowledgeNotebookBackup(input.backup));
  if (backup.sha256 !== input.sha256) throw new InvalidDocumentError('Knowledge notebook preview digest mismatch');
  const indexes = new Map(backup.documents.map((entry, index) => [entry.placementId, index]));
  return writeRestoredKnowledgeNotebook(
    deps,
    actor,
    { ...context },
    {
      notebook: { title: backup.title, subjectId: backup.subjectId },
      sha256: backup.sha256,
      parents: backup.documents.map((entry) =>
        entry.parentPlacementId === null ? null : indexes.get(entry.parentPlacementId)!,
      ),
      prepare: (destinations) =>
        preparedRestoreDocuments(
          backup.documents.map((entry) => entry.document),
          destinations,
        ),
    },
  );
}
