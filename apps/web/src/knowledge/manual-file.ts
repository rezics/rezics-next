import { catalogueBytes, catalogueDigest, parseCatalogueJson } from '@rezics/definitions/catalogue';
import { documentText, type DocumentNode } from '@rezics/document';
import { isKnowledgeId, type KnowledgePrivateHead } from './private-knowledge';
import { knowledgeRestoreMaxBytes } from './restore-transfer';
import { admitKnowledgeExport } from './transfer';

const limit = knowledgeRestoreMaxBytes('document');
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const canonical = (value: unknown) => decode(catalogueBytes(value));
export const manualDigest = (value: unknown) => catalogueDigest(catalogueBytes(value)).slice(7);
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

export function mediaCount(node: DocumentNode): number {
  return (
    (node.type === 'image' || node.type === 'media' ? 1 : 0) +
    (node.content ?? []).reduce((count, child) => count + mediaCount(child), 0)
  );
}

export function manualSource(head: KnowledgePrivateHead) {
  return {
    representation: 'authoring' as const,
    accountId: head.accountId,
    notebookId: head.notebookId,
    documentId: head.documentId,
    revisionId: head.revisionId,
  };
}

function sourceStamp(head: KnowledgePrivateHead, recipient: string) {
  return {
    notebookId: head.notebookId,
    documentId: head.documentId,
    revisionId: head.revisionId,
    sha256: head.sha256,
    recipient,
  };
}

// A collaborator is never entitled to a copy's hidden provenance. Accept only an exact,
// already visible authoring selection. The native preview independently validates the export.
function matches(document: unknown, head: KnowledgePrivateHead) {
  if (!head.sha256 || !object(document) || !admitKnowledgeExport(document, manualSource(head))) return false;
  const { sha256, ...payload } = document;
  return (
    manualDigest(payload) === sha256 &&
    canonical(payload) ===
      canonical({
        version: 'knowledge-document-export-v1',
        representation: 'authoring',
        selection: {
          representation: 'authoring',
          documentId: head.documentId,
          revisionId: head.revisionId,
          sha256: head.sha256,
        },
        title: head.title,
        language: head.language,
        licence: head.licence,
        subjectIds: head.subjectIds,
        snapshot: head.body,
        references: head.references ?? [],
        provenance: null,
      })
  );
}

export function outgoingManual(bytes: string, head: KnowledgePrivateHead, recipient: string) {
  const document = parseCatalogueJson(new TextEncoder().encode(bytes), limit);
  if (!matches(document, head)) return null;
  return canonical({ version: 'manual-handoff-v1', source: sourceStamp(head, recipient), document });
}

async function readFile(file: File, max: number) {
  if (file.size > max) return null;
  const value = parseCatalogueJson(new Uint8Array(await file.arrayBuffer()), max);
  return object(value) ? value : null;
}

export async function incomingManual(file: File, head: KnowledgePrivateHead, title: string) {
  const value = await readFile(file, limit + 1024);
  if (
    !head.placement ||
    !value ||
    Object.keys(value).length !== 3 ||
    value.version !== 'manual-handoff-v1' ||
    canonical(value.source) !== canonical(sourceStamp(head, head.accountId)) ||
    !matches(value.document, head)
  )
    return null;
  const backup = {
    version: 'knowledge-notebook-backup-v1',
    title,
    subjectId: head.placement.notebookSubjectId,
    documents: [{ placementId: head.placement.placementId, parentPlacementId: null, document: value.document }],
  };
  const sha256 = manualDigest(backup);
  return { bytes: canonical({ ...backup, sha256 }), sha256 };
}

export function manualAcknowledgement(
  head: KnowledgePrivateHead,
  initial: KnowledgePrivateHead,
  saved: KnowledgePrivateHead,
) {
  return canonical({
    version: 'manual-acknowledgement-v1',
    source: sourceStamp(head, head.accountId),
    destination: {
      notebookId: saved.notebookId,
      documentId: saved.documentId,
      originalRevisionId: initial.revisionId,
      revisionId: saved.revisionId,
    },
  });
}

/** Match a human-supplied statement. Never follow an address or infer access from it. */
export async function readAcknowledgement(file: File, head: KnowledgePrivateHead, recipient: string) {
  const value = await readFile(file, 4096);
  if (
    !value ||
    value.version !== 'manual-acknowledgement-v1' ||
    Object.keys(value).length !== 3 ||
    canonical(value.source) !== canonical(sourceStamp(head, recipient)) ||
    !object(value.destination)
  )
    return null;
  const { notebookId, documentId, originalRevisionId, revisionId } = value.destination;
  if (
    Object.keys(value.destination).length !== 4 ||
    !isKnowledgeId(notebookId) ||
    !isKnowledgeId(documentId) ||
    !isKnowledgeId(originalRevisionId) ||
    !isKnowledgeId(revisionId) ||
    new Set([head.notebookId, head.documentId, head.revisionId, notebookId, documentId, originalRevisionId, revisionId])
      .size !== 7
  )
    return null;
  return { notebookId, documentId, originalRevisionId, revisionId };
}

export function sameManual(source: KnowledgePrivateHead, restored: KnowledgePrivateHead) {
  // Restore regenerates block IDs and local links. Compare the readable manual, not those IDs.
  return (
    source.documentId !== restored.documentId &&
    source.notebookId !== restored.notebookId &&
    source.title === restored.title &&
    source.licence === restored.licence &&
    source.language === restored.language &&
    documentText(source.body) === documentText(restored.body) &&
    !restored.publicationId
  );
}
