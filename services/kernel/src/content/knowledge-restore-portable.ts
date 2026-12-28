import { serializeDocument, type DocumentSnapshot } from '@rezics/document';
import { t } from 'elysia';
import { Compile } from 'typebox/compile';
import { memoizedValue } from '../memoized.ts';
import { routeOf } from '../route/route.ts';
import { DocumentTooLargeError, InvalidDocumentError, isRoutableSubjectId, isSpdxLicense } from './document.ts';
import { KNOWLEDGE_ANCESTOR_LIMIT } from './knowledge-model.ts';
import {
  KnowledgeExportSchema,
  canonicalKnowledgeJson,
  knowledgeDigest,
  parseKnowledgeExport,
  remapKnowledgeCopy,
  type KnowledgeExport,
  type KnowledgeReference,
} from './knowledge-portable.ts';

export const KNOWLEDGE_RESTORE_DOCUMENT_BYTE_LIMIT = 3 * 1024 * 1024;
export const KNOWLEDGE_BACKUP_BYTE_LIMIT = 8 * 1024 * 1024;
export const KNOWLEDGE_BACKUP_DOCUMENT_LIMIT = 32;

const closed = { additionalProperties: false };
const id = t.String({ pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' });
const emptyDigest = '0'.repeat(64);
const digestFieldBytes = Buffer.byteLength(',"sha256":"' + emptyDigest + '"');
const invalidStorageText = /[\u0000\uD800-\uDFFF]/u;

export function notebookBackupContract() {
  return memoizedValue(notebookBackupContract, buildNotebookBackupContract);
}

function buildNotebookBackupContract() {
  const KnowledgeNotebookBackupSchema = t.Object(
    {
      version: t.Literal('knowledge-notebook-backup-v1'),
      title: t.String({ minLength: 1, maxLength: 256 }),
      subjectId: id,
      documents: t.Array(
        t.Object(
          { placementId: id, parentPlacementId: t.Union([id, t.Null()]), document: KnowledgeExportSchema },
          closed,
        ),
        { maxItems: KNOWLEDGE_BACKUP_DOCUMENT_LIMIT },
      ),
      sha256: t.String({ pattern: '^[0-9a-f]{64}$' }),
    },
    closed,
  );

  const backupValidator = Compile(KnowledgeNotebookBackupSchema);
  return { KnowledgeNotebookBackupSchema, backupValidator };
}

export type KnowledgeNotebookBackup = Readonly<{
  version: 'knowledge-notebook-backup-v1';
  title: string;
  subjectId: string;
  documents: readonly Readonly<{
    placementId: string;
    parentPlacementId: string | null;
    document: KnowledgeExport;
  }>[];
  sha256: string;
}>;

function validTitle(title: string): boolean {
  return !!title.trim() && !invalidStorageText.test(title);
}

/** Native JSONB projections reject null characters and unpaired surrogates even in opaque JSON keys. */
function fitsStorageJson(value: unknown): boolean {
  const pending = [value];
  while (pending.length) {
    const item = pending.pop();
    if (typeof item === 'string' && invalidStorageText.test(item)) return false;
    if (item === null || typeof item !== 'object') continue;
    for (const [key, child] of Object.entries(item)) {
      if (invalidStorageText.test(key)) return false;
      pending.push(child);
    }
  }
  return true;
}

function validateRestoreDocument(value: unknown) {
  const document = parseKnowledgeExport(value);
  if (document.representation !== 'authoring') throw new InvalidDocumentError('Restore requires an authoring export');
  const documentRoute = routeOf(document.selection.documentId);
  if (
    documentRoute === null ||
    routeOf(document.selection.revisionId) !== documentRoute ||
    !validTitle(document.title) ||
    (document.language !== null && invalidStorageText.test(document.language)) ||
    !isSpdxLicense(document.licence) ||
    !document.subjectIds.every(isRoutableSubjectId) ||
    new Set(document.subjectIds).size !== document.subjectIds.length
  ) {
    throw new InvalidDocumentError('Invalid knowledge restore metadata');
  }
  if (!fitsStorageJson([document.snapshot, document.references])) {
    throw new InvalidDocumentError('Invalid text in the knowledge restore body or reference manifest');
  }
  const byteLength = Buffer.byteLength(canonicalKnowledgeJson(document));
  if (byteLength > KNOWLEDGE_RESTORE_DOCUMENT_BYTE_LIMIT) throw new DocumentTooLargeError();
  return { document, byteLength };
}

export function parseKnowledgeRestoreDocument(value: unknown): KnowledgeExport {
  return validateRestoreDocument(value).document;
}

/** Parent-before-child array order also fixes the relative order of every sibling set. */
function validateBackupContents(backup: KnowledgeNotebookBackup): void {
  if (!validTitle(backup.title) || !isRoutableSubjectId(backup.subjectId)) {
    throw new InvalidDocumentError('Invalid knowledge notebook backup metadata');
  }
  const placementDepth = new Map<string, number>();
  const documents = new Set<string>();
  const revisions = new Set<string>();
  let documentBytes = 0;
  for (const entry of backup.documents) {
    const { document, byteLength } = validateRestoreDocument(entry.document);
    documentBytes += byteLength;
    if (documentBytes > KNOWLEDGE_BACKUP_BYTE_LIMIT) throw new DocumentTooLargeError();
    const { documentId, revisionId } = document.selection;
    if (placementDepth.has(entry.placementId) || documents.has(documentId) || revisions.has(revisionId)) {
      throw new InvalidDocumentError('Duplicate knowledge backup identity');
    }
    const parentDepth = entry.parentPlacementId === null ? 0 : placementDepth.get(entry.parentPlacementId);
    if (parentDepth === undefined || parentDepth > KNOWLEDGE_ANCESTOR_LIMIT) {
      throw new InvalidDocumentError('Invalid knowledge backup placement ancestry');
    }
    if (routeOf(entry.placementId) !== routeOf(documentId)) {
      throw new InvalidDocumentError('Invalid knowledge backup placement identity');
    }
    placementDepth.set(entry.placementId, parentDepth + 1);
    documents.add(documentId);
    revisions.add(revisionId);
  }
}

function backupDigest(payload: Omit<KnowledgeNotebookBackup, 'sha256'>): string {
  const encoded = canonicalKnowledgeJson(payload);
  if (Buffer.byteLength(encoded) + digestFieldBytes > KNOWLEDGE_BACKUP_BYTE_LIMIT) throw new DocumentTooLargeError();
  return knowledgeDigest(encoded);
}

export function makeKnowledgeNotebookBackup(
  input: Omit<KnowledgeNotebookBackup, 'version' | 'sha256'>,
): KnowledgeNotebookBackup {
  const payload = { ...input, version: 'knowledge-notebook-backup-v1' as const };
  const backup = { ...payload, sha256: emptyDigest };
  if (!notebookBackupContract().backupValidator.Check(backup))
    throw new InvalidDocumentError('Invalid knowledge notebook backup');
  validateBackupContents(backup);
  return { ...payload, sha256: backupDigest(payload) };
}

export function parseKnowledgeNotebookBackup(value: unknown): KnowledgeNotebookBackup {
  if (!notebookBackupContract().backupValidator.Check(value))
    throw new InvalidDocumentError('Invalid knowledge notebook backup');
  const backup = value as KnowledgeNotebookBackup;
  validateBackupContents(backup);
  const { sha256, ...payload } = backup;
  if (backupDigest(payload) !== sha256) throw new InvalidDocumentError('Knowledge notebook backup digest mismatch');
  return backup;
}

/** Reserve the new routed identities before resolving any edge. Exact digest dependencies end at body bytes. */
export function remapKnowledgeRestore(
  entries: readonly Readonly<{
    document: KnowledgeExport;
    documentId: string;
    revisionId: string;
    snapshot?: DocumentSnapshot;
  }>[],
): readonly Readonly<{ snapshot: DocumentSnapshot; references: readonly KnowledgeReference[] }>[] {
  const local = entries.map((entry) => {
    const remapped = remapKnowledgeCopy(entry.snapshot ?? entry.document.snapshot, entry.document.references);
    return { ...entry, ...remapped, sha256: knowledgeDigest(serializeDocument(remapped.snapshot)) };
  });
  const bySourceId = new Map(local.map((entry) => [entry.document.selection.documentId, entry]));
  return local.map(({ snapshot, references }) => ({
    snapshot,
    references: references.map((reference) => {
      const { target } = reference;
      if (!target || !('documentId' in target)) return reference;
      const destination = bySourceId.get(target.documentId);
      if (!destination) return reference;
      if (target.kind === 'document')
        return { ...reference, target: { ...target, documentId: destination.documentId } };
      const source = destination.document.selection;
      if (target.revisionId !== source.revisionId) return reference;
      const blockId = target.blockId === undefined ? undefined : destination.blockIds.get(target.blockId);
      if (target.sha256 !== source.sha256 || (target.blockId !== undefined && blockId === undefined)) {
        return { ...reference, target: null };
      }
      return {
        ...reference,
        target: {
          kind: 'revision',
          documentId: destination.documentId,
          revisionId: destination.revisionId,
          sha256: destination.sha256,
          ...(blockId === undefined ? {} : { blockId }),
        },
      };
    }),
  }));
}
