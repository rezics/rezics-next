import { documentText, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import { referenceComponent } from './reference-model';
import { isKnowledgeId, type KnowledgeDocumentReceipt } from './private-knowledge';
import type { FolderStep } from './folder-plan';
import { parentPath, type FolderSource } from './folder-source';
import type { FolderDestination } from './folder-transfer';

// A local index, never a command. Even an acknowledged address is only a hint for a new read.
export type FolderClaim = {
  path: string;
  fingerprint: string;
  receipt?: KnowledgeDocumentReceipt;
};
export type FolderRecord = {
  format: 'rezics-folder-1';
  viewer: string;
  notebookId: string;
  subjectId: string;
  files: string[];
  pages: FolderClaim[];
};
export const linkKey = (path: string) => ':' + path;
export const pageParent = (path: string) =>
  path.startsWith(':') ? path.slice(1) : parentPath(path.endsWith('/') ? path.slice(0, -1) : path);

const maxPages = 512;
const maxBytes = 2 * 1024 * 1024;
function validPath(path: unknown): path is string {
  return (
    typeof path === 'string' &&
    path.length <= 512 &&
    !/[\\:\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(path) &&
    path.split('/').every((part) => part.trim() && !part.startsWith('.') && part !== '__MACOSX')
  );
}
function validNote(path: unknown): path is string {
  return validPath(path) && /\.(?:md|markdown)$/iu.test(path);
}
function exact(value: object, keys: string[]) {
  return value && Object.keys(value).length === keys.length && keys.every((k) => Object.hasOwn(value, k));
}
export async function readFolderRecord(file: File, viewer: string, notebookId: string): Promise<FolderRecord> {
  if (file.size > maxBytes) throw new Error();
  const record: FolderRecord = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()));
  if (
    !exact(record, ['format', 'viewer', 'notebookId', 'subjectId', 'files', 'pages']) ||
    record.format !== 'rezics-folder-1' ||
    record.viewer !== viewer ||
    record.notebookId !== notebookId ||
    !isKnowledgeId(record.subjectId) ||
    !Array.isArray(record.files) ||
    record.files.length > maxPages ||
    !record.files.every(validNote) ||
    new Set(record.files).size !== record.files.length ||
    !Array.isArray(record.pages) ||
    !record.pages.length ||
    record.pages.length > maxPages
  )
    throw new Error();
  const seen = new Set<string>();
  const ids = new Set<string>();
  for (const row of record.pages) {
    const { path, fingerprint, receipt } = row;
    if (
      !exact(row, receipt ? ['path', 'fingerprint', 'receipt'] : ['path', 'fingerprint']) ||
      typeof path !== 'string' ||
      seen.has(path) ||
      !(path.endsWith('/') ? validPath(path.slice(0, -1)) : validNote(path.startsWith(':') ? path.slice(1) : path)) ||
      typeof fingerprint !== 'string' ||
      !/^[a-f0-9]{64}$/.test(fingerprint) ||
      ids.has(fingerprint)
    )
      throw new Error();
    if (receipt) {
      if (
        !exact(receipt, ['notebookId', 'placementId', 'documentId', 'revisionId', 'structureRevisionId']) ||
        receipt.notebookId !== notebookId ||
        !Object.values(receipt).every(isKnowledgeId) ||
        ids.has(receipt.documentId) ||
        ids.has(receipt.placementId)
      )
        throw new Error();
      ids.add(receipt.documentId);
      ids.add(receipt.placementId);
    }
    seen.add(path);
    ids.add(fingerprint);
  }
  if (record.pages.some(({ path }) => pageParent(path) && !seen.has(pageParent(path)))) throw new Error();
  return record;
}

// Paragraph identities survive a visit loss, even when the server's document ID never came back.
// References allocated during the write are separate from the literal source paragraphs.
export async function folderFingerprint(body: DocumentSnapshot) {
  const content = body.doc.content ?? [];
  const paragraphs = content.filter((node) => node.type === 'paragraph');
  if (!paragraphs.length || content.slice(paragraphs.length).some((node) => !referenceComponent(node))) return null;
  const literal = { ...body, doc: { ...body.doc, content: paragraphs } };
  const text = documentText(literal);
  const bytes = new TextEncoder().encode(serializeDocument(literal));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return { text, fingerprint: Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('') };
}

export async function prepareFolderRecord(
  destination: FolderDestination,
  viewer: string,
  source: FolderSource,
  steps: FolderStep[],
  previous?: FolderRecord,
): Promise<FolderRecord> {
  const pages = new Map(previous?.pages.map((row) => [row.path, row]));
  for (const step of steps) {
    const literal = await folderFingerprint(step.body);
    if (!literal) throw new Error();
    pages.set(step.path, { path: step.path, fingerprint: literal.fingerprint });
  }
  const files = [...new Set([...(previous?.files ?? []), ...source.notes.map((n) => n.path)])];
  if (pages.size > maxPages || files.length > maxPages) throw new RangeError();
  return {
    format: 'rezics-folder-1',
    viewer,
    notebookId: destination.notebookId,
    subjectId: destination.subjectId,
    files,
    pages: [...pages.values()],
  };
}

export function withReceipts(record: FolderRecord, saved: Map<string, KnowledgeDocumentReceipt>): FolderRecord {
  return {
    ...record,
    pages: record.pages.map((row) => {
      const receipt = saved.get(row.path);
      return receipt ? { ...row, receipt } : row;
    }),
  };
}
