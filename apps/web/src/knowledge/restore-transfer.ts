import type { KernelClient } from '@rezics/client';
import { parseCatalogueJson } from '@rezics/definitions/catalogue';
import { parseDocument, serializeDocument, type DocumentSnapshot } from '@rezics/document';
import { isKnowledgeId, type KnowledgeDocumentReceipt, type KnowledgeNotebookReceipt } from './private-knowledge';
import type { KnowledgeTransferBinding } from './transfer';

export type KnowledgeRestoreAddress = { kind: 'document'; notebookId: string } | { kind: 'notebook' };
type RestoreFile = { address: KnowledgeRestoreAddress; bytes: string };
type RestoreSelection = { kind: 'document'; expectedStructureRevisionId: string } | { kind: 'notebook' };
export type KnowledgeRestoreInput = RestoreFile & { sha256: string; selection: RestoreSelection };
export type KnowledgeRestoreIntent = Readonly<
  KnowledgeRestoreInput & { idempotencyKey: string; binding: KnowledgeTransferBinding }
>;
export type KnowledgeRestorePreview =
  | {
      kind: 'document';
      sha256: string;
      title: string;
      language: string | null;
      licence: string;
      snapshot: DocumentSnapshot;
      referenceCount: number;
      structureRevisionId: string;
    }
  | { kind: 'notebook'; sha256: string; title: string; subjectId: string; documentCount: number };
export type KnowledgeRestoreReceipt =
  | { kind: 'document'; value: KnowledgeDocumentReceipt }
  | { kind: 'notebook'; value: KnowledgeNotebookReceipt & { documentCount: number } };
export type KnowledgeRestoreFailure = 'denied' | 'retired' | 'signed-out' | 'unavailable' | 'invalid' | 'too-large';
export type KnowledgeRestorePreviewResult =
  | { state: 'ready'; preview: KnowledgeRestorePreview }
  | { state: KnowledgeRestoreFailure };
export type KnowledgeRestoreResult =
  | { state: 'acknowledged'; receipt: KnowledgeRestoreReceipt }
  | { state: KnowledgeRestoreFailure | 'conflict' | 'uncertain' };
export type KnowledgeNotebookBackupResult = { state: 'ready'; bytes: string } | { state: KnowledgeRestoreFailure };

const documentVersion = 'knowledge-document-export-v1';
const backupVersion = 'knowledge-notebook-backup-v1';
const maxBackupDocuments = 32;
const encoder = new TextEncoder();
const noStore = { cache: 'no-store', redirect: 'manual' } as const;
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, maximum: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= maximum;
const count = (value: unknown, maximum: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= maximum;
export const isKnowledgeRestoreDigest = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

/** Mirrors the Kernel artifact admission limits; native validation still owns the format and digest. */
export function knowledgeRestoreMaxBytes(kind: KnowledgeRestoreAddress['kind']): number {
  return (kind === 'document' ? 3 : 8) * 1024 * 1024;
}

export function parseKnowledgeRestoreAddress(value: unknown): KnowledgeRestoreAddress | null {
  if (!record(value)) return null;
  if (value.kind === 'notebook') return { kind: 'notebook' };
  if (value.kind === 'document' && isKnowledgeId(value.notebookId))
    return { kind: 'document', notebookId: value.notebookId };
  return null;
}

function parseFile(input: RestoreFile) {
  const limit = knowledgeRestoreMaxBytes(input.address.kind);
  if (input.bytes.length > limit) return { state: 'too-large' } as const;
  const bytes = encoder.encode(input.bytes);
  if (bytes.byteLength > limit) return { state: 'too-large' } as const;

  let value: unknown;
  try {
    value = parseCatalogueJson(bytes, limit);
  } catch {
    return { state: 'invalid' } as const;
  }
  if (!record(value) || !isKnowledgeRestoreDigest(value.sha256)) return { state: 'invalid' } as const;
  if (
    input.address.kind === 'document'
      ? value.version !== documentVersion || value.representation !== 'authoring'
      : value.version !== backupVersion
  )
    return { state: 'invalid' } as const;
  return { state: 'ready', sha256: value.sha256, value } as const;
}

function failure(status: number): KnowledgeRestoreFailure {
  if (status === 401 || status === 403 || status === 404) return 'denied';
  if (status === 413) return 'too-large';
  if (status === 400 || status === 422) return 'invalid';
  return 'unavailable';
}

function admitPreview(
  address: KnowledgeRestoreAddress,
  sha256: string,
  value: unknown,
): KnowledgeRestorePreview | null {
  if (!record(value) || value.sha256 !== sha256 || !text(value.title, address.kind === 'document' ? 512 : 256))
    return null;
  if (address.kind === 'notebook') {
    if (!isKnowledgeId(value.subjectId) || !count(value.documentCount, maxBackupDocuments)) return null;
    return {
      kind: address.kind,
      sha256,
      title: value.title,
      subjectId: value.subjectId,
      documentCount: value.documentCount,
    };
  }
  if (
    !(value.language === null || text(value.language, 64)) ||
    !text(value.licence, 128) ||
    !isKnowledgeId(value.structureRevisionId) ||
    !count(value.referenceCount, 64)
  )
    return null;
  try {
    const snapshot = parseDocument(value.snapshot);
    if (encoder.encode(serializeDocument(snapshot)).byteLength > 2 * 1024 * 1024) return null;
    return {
      kind: address.kind,
      sha256,
      title: value.title,
      language: value.language,
      licence: value.licence,
      snapshot,
      referenceCount: value.referenceCount,
      structureRevisionId: value.structureRevisionId,
    };
  } catch {
    return null;
  }
}

export async function previewKnowledgeRestore(
  client: KernelClient,
  input: RestoreFile,
  authorization: string,
): Promise<KnowledgeRestorePreviewResult> {
  const parsed = parseFile(input);
  if (parsed.state !== 'ready') return parsed;
  const options = { headers: { authorization }, fetch: noStore };
  const result =
    input.address.kind === 'document'
      ? await client.knowledge
          .notebooks({ id: input.address.notebookId })
          .documents.$restorePreview.post({ document: parsed.value }, options)
      : await client.knowledge.notebooks.$restorePreview.post({ backup: parsed.value }, options);
  if (result.status !== 200 || result.error) return { state: failure(result.status) };
  const preview = admitPreview(input.address, parsed.sha256, result.data);
  return preview ? { state: 'ready', preview } : { state: 'unavailable' };
}

function admitReceipt(address: KnowledgeRestoreAddress, value: unknown): KnowledgeRestoreReceipt | null {
  if (!record(value) || !isKnowledgeId(value.notebookId) || !isKnowledgeId(value.structureRevisionId)) return null;
  const { notebookId, structureRevisionId } = value;
  if (address.kind === 'notebook') {
    if (!count(value.documentCount, maxBackupDocuments)) return null;
    return { kind: address.kind, value: { notebookId, structureRevisionId, documentCount: value.documentCount } };
  }
  const { documentId, revisionId, placementId } = value;
  if (
    notebookId !== address.notebookId ||
    !isKnowledgeId(documentId) ||
    !isKnowledgeId(revisionId) ||
    !isKnowledgeId(placementId)
  )
    return null;
  return { kind: address.kind, value: { notebookId, structureRevisionId, documentId, revisionId, placementId } };
}

export async function restoreKnowledgeFile(
  client: KernelClient,
  input: KnowledgeRestoreInput & { idempotencyKey: string },
  authorization: string,
): Promise<KnowledgeRestoreResult> {
  const parsed = parseFile(input);
  if (parsed.state !== 'ready') return parsed;
  const { address, sha256, selection } = input;
  if (parsed.sha256 !== sha256 || address.kind !== selection.kind) return { state: 'invalid' };
  const options = {
    headers: { authorization, 'idempotency-key': JSON.stringify(input.idempotencyKey) },
    fetch: noStore,
  };
  const result =
    address.kind === 'document' && selection.kind === 'document'
      ? await client.knowledge.notebooks({ id: address.notebookId }).documents.$restoreFromExport.post(
          {
            document: parsed.value,
            sha256,
            expectedStructureRevisionId: selection.expectedStructureRevisionId,
            parentPlacementId: null,
          },
          options,
        )
      : await client.knowledge.notebooks.$restoreFromBackup.post({ backup: parsed.value, sha256 }, options);
  if (!result.response || result.status >= 500) return { state: 'uncertain' };
  if (result.status === 412) return { state: 'conflict' };
  if (result.error || (result.status !== 200 && result.status !== 201)) {
    const state = failure(result.status);
    return { state: state === 'unavailable' ? 'uncertain' : state };
  }
  const receipt = admitReceipt(address, result.data);
  return receipt ? { state: 'acknowledged', receipt } : { state: 'uncertain' };
}

export async function downloadKnowledgeNotebookBackup(
  clientFor: (decorate: (fetcher: typeof fetch) => typeof fetch) => KernelClient,
  source: { accountId: string; notebookId: string },
  authorization: string,
): Promise<KnowledgeNotebookBackupResult> {
  let bytes: string | null = null;
  const client = clientFor(
    (fetcher) =>
      (async (input, init) => {
        const response = await fetcher(input, init);
        if (response.status === 200) bytes = await response.clone().text();
        return response;
      }) as typeof fetch,
  );
  const result = await client
    .accounts({ accountId: source.accountId })
    .knowledge.notebooks({ notebookId: source.notebookId })
    .backup.get({ headers: { authorization }, fetch: noStore });
  if (result.status !== 200 || result.error) return { state: failure(result.status) };
  if (bytes === null) return { state: 'unavailable' };
  const parsed = parseFile({ address: { kind: 'notebook' }, bytes });
  if (parsed.state !== 'ready') return { state: parsed.state };
  const { value } = parsed;
  if (
    !text(value.title, 256) ||
    !isKnowledgeId(value.subjectId) ||
    !Array.isArray(value.documents) ||
    value.documents.length > maxBackupDocuments
  )
    return { state: 'unavailable' };
  return { state: 'ready', bytes };
}
