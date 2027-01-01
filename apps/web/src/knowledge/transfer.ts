import type { KernelClient } from '@rezics/client';
import { parseDocument, serializeDocument } from '@rezics/document';
import { admitKnowledgePrivateHead } from './private-document';
import { isKnowledgeId, type KnowledgeDocumentReceipt, type KnowledgePrivateHead } from './private-knowledge';
import { parseReferenceManifest } from './reference-model';

type CopyRoute = ReturnType<KernelClient['knowledge']['notebooks']>['documents']['$copy']['post'];
type NativeCopy = Parameters<CopyRoute>[0];
export type KnowledgeTransferSource = NonNullable<ReturnType<typeof parseKnowledgeTransferSource>>;
export type KnowledgeCopyBody = {
  source: KnowledgeTransferSource;
  expectedStructureRevisionId: string;
  parentPlacementId: string | null;
};
type ExportRoute = ReturnType<KernelClient['knowledge']['documents']>['export']['get'];
export type KnowledgeExportEnvelope = NonNullable<Awaited<ReturnType<ExportRoute>>['data']>;
export type KnowledgeTransferBinding = Readonly<{ viewer: string; csrfToken: string; credential: string }>;
export type KnowledgeCopyIntent = Readonly<
  KnowledgeCopyBody & {
    notebookId: string;
    idempotencyKey: string;
    binding: KnowledgeTransferBinding;
  }
>;
export type KnowledgeTransferFailure = { state: 'denied' | 'not-found' | 'unavailable' | 'retired' | 'signed-out' };
export type KnowledgeExportResult = { state: 'ready'; bytes: string } | KnowledgeTransferFailure;
export type KnowledgeCopyResult =
  | { state: 'acknowledged'; receipt: KnowledgeDocumentReceipt }
  | { state: 'conflict' | 'uncertain' | 'source-changed' }
  | KnowledgeTransferFailure;
export type KnowledgeCopyReadback =
  | { state: 'ready'; head: KnowledgePrivateHead; provenance: NonNullable<ReturnType<typeof parseProvenance>> | null }
  | KnowledgeTransferFailure;
const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const digest = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
const closed = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).every((key) => keys.includes(key));

function parseProvenance(value: unknown) {
  if (!record(value) || !isKnowledgeId(value.documentId) || !isKnowledgeId(value.revisionId) || !digest(value.sha256))
    return undefined;
  const revision = { documentId: value.documentId, revisionId: value.revisionId, sha256: value.sha256 };
  if (value.representation === 'authoring' && closed(value, ['documentId', 'revisionId', 'representation', 'sha256']))
    return { ...revision, representation: 'authoring' } satisfies KnowledgeExportEnvelope['selection'];
  if (
    value.representation === 'public' &&
    closed(value, ['documentId', 'revisionId', 'representation', 'sha256', 'sourceSha256', 'publicationId']) &&
    isKnowledgeId(value.publicationId) &&
    digest(value.sourceSha256)
  )
    return {
      ...revision,
      representation: 'public',
      publicationId: value.publicationId,
      sourceSha256: value.sourceSha256,
    } satisfies KnowledgeExportEnvelope['selection'];
  return undefined;
}

/** HTTP source union: no head/live shortcut, extra account operand or implicit representation upgrade. */
export function parseKnowledgeTransferSource(value: unknown) {
  if (!record(value) || !isKnowledgeId(value.documentId) || !isKnowledgeId(value.revisionId)) return null;
  if (value.representation === 'public') {
    const revision = { representation: 'public', documentId: value.documentId, revisionId: value.revisionId } as const;
    const keys = Object.keys(revision);
    if (closed(value, keys)) return revision satisfies NativeCopy['source'];
    if (
      isKnowledgeId(value.expectedPublicationId) &&
      digest(value.expectedProjectionSha256) &&
      closed(value, [...keys, 'expectedPublicationId', 'expectedProjectionSha256'])
    )
      return {
        ...revision,
        expectedPublicationId: value.expectedPublicationId,
        expectedProjectionSha256: value.expectedProjectionSha256,
      } satisfies NativeCopy['source'];
    return null;
  }
  if (
    value.representation === 'authoring' &&
    isKnowledgeId(value.accountId) &&
    isKnowledgeId(value.notebookId) &&
    closed(value, ['representation', 'accountId', 'notebookId', 'documentId', 'revisionId'])
  )
    return {
      representation: 'authoring',
      accountId: value.accountId,
      notebookId: value.notebookId,
      documentId: value.documentId,
      revisionId: value.revisionId,
    } satisfies NativeCopy['source'];
  return null;
}

/** Validate the HTTP envelope independently of Document, using the native field/cardinality/body limits. */
export function admitKnowledgeExport(value: unknown, source: KnowledgeTransferSource): boolean {
  if (!record(value)) return false;
  const selection = parseProvenance(value.selection);
  if (
    !closed(value, [
      'version',
      'representation',
      'selection',
      'title',
      'language',
      'licence',
      'subjectIds',
      'snapshot',
      'references',
      'provenance',
      'sha256',
    ]) ||
    value.version !== 'knowledge-document-export-v1' ||
    value.representation !== source.representation ||
    !selection ||
    selection.representation !== source.representation ||
    selection.documentId !== source.documentId ||
    selection.revisionId !== source.revisionId ||
    !text(value.title, 512) ||
    !(value.language === null || text(value.language, 64)) ||
    !text(value.licence, 128) ||
    !Array.isArray(value.subjectIds) ||
    value.subjectIds.length > 64 ||
    !value.subjectIds.every(isKnowledgeId) ||
    !Array.isArray(value.references) ||
    !parseReferenceManifest(value.references) ||
    (value.provenance !== null && !parseProvenance(value.provenance)) ||
    !digest(value.sha256)
  )
    return false;
  try {
    const body = serializeDocument(parseDocument(value.snapshot));
    return new TextEncoder().encode(body).byteLength <= 2 * 1024 * 1024;
  } catch {
    return false;
  }
}

const fetchOptions = { cache: 'no-store', redirect: 'manual' } as const;
function failure(status: number): KnowledgeTransferFailure {
  return { state: status === 401 || status === 403 ? 'denied' : status === 404 ? 'not-found' : 'unavailable' };
}

/** Capture the native canonical JSON before Eden parses it. Never reconstruct an export from editor JSON. */
export async function exportKnowledgeTransfer(
  clientFor: (decorate: (fetcher: typeof fetch) => typeof fetch) => KernelClient,
  source: KnowledgeTransferSource,
  authorization?: string,
): Promise<KnowledgeExportResult> {
  let bytes: string | null = null;
  const client = clientFor(
    (fetcher) =>
      (async (input, init) => {
        const response = await fetcher(input, init);
        if (response.status === 200) bytes = await response.clone().text();
        return response;
      }) as typeof fetch,
  );
  const options = {
    query: { revisionId: source.revisionId },
    fetch: fetchOptions,
    ...(authorization ? { headers: { authorization } } : {}),
  };
  const result =
    source.representation === 'public'
      ? await client.knowledge.documents({ id: source.documentId }).export.get(options)
      : await client
          .accounts({ accountId: source.accountId })
          .knowledge.notebooks({ notebookId: source.notebookId })
          .documents({ documentId: source.documentId })
          .export.get(options);
  if (result.status !== 200) return failure(result.status);
  return bytes !== null && admitKnowledgeExport(result.data, source)
    ? { state: 'ready', bytes }
    : { state: 'unavailable' };
}

/** Unknown effects retain the sealed command, including its original credential and idempotency key. */
export async function copyKnowledgeTransfer(
  client: KernelClient,
  intent: KnowledgeCopyIntent,
  authorization: string,
): Promise<KnowledgeCopyResult> {
  const headers = { authorization, 'idempotency-key': JSON.stringify(intent.idempotencyKey) };
  const result = await client.knowledge.notebooks({ id: intent.notebookId }).documents.$copy.post(
    {
      source: intent.source,
      expectedStructureRevisionId: intent.expectedStructureRevisionId,
      parentPlacementId: intent.parentPlacementId,
    },
    { headers, fetch: fetchOptions },
  );
  if (!result.response || result.status >= 500) return { state: 'uncertain' };
  if (result.status === 412) {
    const problem = record(result.error) && result.error.value;
    if (!record(problem) || problem.code !== 'precondition_failed' || problem.effect_status !== 'not_applied')
      return { state: 'uncertain' };
    if (problem.reason === 'source_changed' && 'expectedPublicationId' in intent.source)
      return { state: 'source-changed' };
    if (problem.reason === undefined) return { state: 'conflict' };
    return { state: 'unavailable' };
  }
  if (result.error || (result.status !== 201 && result.status !== 200)) return failure(result.status);
  const receipt = result.data;
  if (
    !receipt ||
    receipt.notebookId !== intent.notebookId ||
    !isKnowledgeId(receipt.documentId) ||
    !isKnowledgeId(receipt.placementId) ||
    !isKnowledgeId(receipt.revisionId) ||
    !isKnowledgeId(receipt.structureRevisionId)
  )
    return { state: 'uncertain' };
  return {
    state: 'acknowledged',
    receipt: {
      notebookId: receipt.notebookId,
      documentId: receipt.documentId,
      placementId: receipt.placementId,
      revisionId: receipt.revisionId,
      structureRevisionId: receipt.structureRevisionId,
    },
  };
}

/** A receipt is not an editor observation. Read the exact copied revision with the destination's owner authority. */
export async function readKnowledgeCopy(
  client: KernelClient,
  receipt: KnowledgeDocumentReceipt,
  viewer: string,
  authorization: string,
): Promise<KnowledgeCopyReadback> {
  const result = await client
    .accounts({ accountId: viewer })
    .knowledge.notebooks({ notebookId: receipt.notebookId })
    .documents({ documentId: receipt.documentId })
    .get({ query: { revisionId: receipt.revisionId }, headers: { authorization }, fetch: fetchOptions });
  const read = await admitKnowledgePrivateHead(result.status, result.data, { ...receipt, accountId: viewer });
  if (read.state !== 'ready') return { state: read.state };
  const source = result.data?.document.provenance;
  const provenance = source === null ? null : parseProvenance(source);
  if (read.head.revisionId !== receipt.revisionId || provenance === undefined) return { state: 'unavailable' };
  return { ...read, provenance };
}

export function sealKnowledgeCopy(input: Omit<KnowledgeCopyIntent, 'idempotencyKey'>): KnowledgeCopyIntent {
  const intent = structuredClone({ ...input, idempotencyKey: crypto.randomUUID() });
  Object.freeze(intent.source);
  Object.freeze(intent.binding);
  return Object.freeze(intent);
}
