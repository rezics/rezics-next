import type { KernelClient } from '@rezics/client';
import { admitReferenceManifest } from './reference-model';
import { admitKnowledgePublicProvenance } from './public-read';
import { parseDocument } from '@rezics/document';
import {
  isKnowledgeId,
  isRecord,
  type KnowledgeCommand,
  type KnowledgeDocumentCommand,
  type KnowledgeDocumentReceipt,
  type KnowledgeNotebookCommand,
  type KnowledgeNotebookReceipt,
  type KnowledgePrivateAddress,
  type KnowledgePrivateFailure,
  type KnowledgePrivatePlacement,
  type KnowledgePrivateRead,
  type KnowledgeRevisionCommand,
  type KnowledgeRevisionReceipt,
} from './private-knowledge';

const digestPattern = /^[0-9a-f]{64}$/;
const base64Pattern = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

function member(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}

function text(value: unknown, minimum: number, maximum: number): value is string {
  return typeof value === 'string' && value.length >= minimum && value.length <= maximum;
}

function ids(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 64) return null;
  const result: string[] = [];
  for (const item of value) {
    if (!isKnowledgeId(item)) return null;
    result.push(item);
  }
  return result;
}

function decodeBase64(value: unknown): Uint8Array | null {
  if (typeof value !== 'string' || !value || value.length % 4 !== 0 || !base64Pattern.test(value)) return null;
  try {
    return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
  } catch {
    return null;
  }
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const input = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(input).set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', input);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Admit one native current-head response against its exact routed address and stored digest. */
export async function admitKnowledgePrivateHead(
  status: number,
  value: unknown,
  address: KnowledgePrivateAddress & { accountId: string },
): Promise<KnowledgePrivateRead> {
  if (status !== 200) return privateReadFailure(status);
  const document = member(value, 'document');
  const documentId = member(document, 'documentId');
  const notebookId = member(document, 'notebookId');
  const revisionId = member(document, 'revisionId');
  const publicationId = member(document, 'publicationId');
  const title = member(document, 'title');
  const language = member(document, 'language');
  const licence = member(document, 'licence');
  const subjectIds = ids(member(document, 'subjectIds'));
  const canonicalBytes = member(document, 'canonicalBytes');
  const digest = member(document, 'sha256');
  const rawPlacement = member(document, 'placement');
  let placement: KnowledgePrivatePlacement | undefined;
  if (rawPlacement !== undefined) {
    const placementId = member(rawPlacement, 'placementId');
    const structureRevisionId = member(rawPlacement, 'structureRevisionId');
    const notebookSubjectId = member(rawPlacement, 'notebookSubjectId');
    const notebookTitle = member(rawPlacement, 'notebookTitle');
    if (
      !isKnowledgeId(placementId) ||
      !isKnowledgeId(structureRevisionId) ||
      !isKnowledgeId(notebookSubjectId) ||
      !text(notebookTitle, 1, 256)
    )
      return { state: 'unavailable', status: 502 };
    placement = { placementId, structureRevisionId, notebookSubjectId, notebookTitle };
  }
  if (
    !isKnowledgeId(address.accountId) ||
    !isKnowledgeId(documentId) ||
    !isKnowledgeId(notebookId) ||
    !isKnowledgeId(revisionId) ||
    !(publicationId === null || isKnowledgeId(publicationId)) ||
    documentId !== address.documentId ||
    notebookId !== address.notebookId ||
    !text(title, 1, 512) ||
    !(language === null || text(language, 1, 64)) ||
    !text(licence, 1, 128) ||
    !subjectIds ||
    typeof digest !== 'string' ||
    !digestPattern.test(digest)
  )
    return { state: 'unavailable', status: 502 };

  const bytes = decodeBase64(canonicalBytes);
  if (!bytes || (await sha256(bytes)) !== digest) return { state: 'unavailable', status: 502 };
  try {
    const source = new TextDecoder().decode(bytes);
    const parsed = parseDocument(JSON.parse(source));
    const references = admitReferenceManifest(parsed, member(document, 'references'));
    if (!references) return { state: 'unavailable', status: 502 };
    const publicOrigin = admitKnowledgePublicProvenance(member(document, 'provenance'));
    return {
      state: 'ready',
      head: {
        accountId: address.accountId,
        notebookId,
        documentId,
        revisionId,
        publicationId,
        title,
        language,
        licence,
        subjectIds,
        body: parsed,
        references,
        ...(publicOrigin ? { publicOrigin } : {}),
        source,
        sha256: digest,
        ...(placement === undefined ? {} : { placement }),
      },
    };
  } catch {
    return { state: 'unavailable', status: 502 };
  }
}

function privateReadFailure(status: number): KnowledgePrivateRead {
  if (status === 401 || status === 403) return { state: 'denied', status };
  if (status === 404) return { state: 'not-found', status: 404 };
  return { state: 'unavailable', status: status >= 400 && status <= 599 ? status : 502 };
}

function commandFailure(status: number): KnowledgePrivateFailure {
  if (status === 400 || status === 422) return { state: 'invalid', status };
  if (status === 401 || status === 403) return { state: 'denied', status };
  if (status === 404) return { state: 'not-found', status: 404 };
  if (status === 412) return { state: 'conflict', status: 412 };
  return { state: 'unavailable', status: status >= 400 && status <= 599 ? status : 502 };
}

function receipt(value: unknown, fields: readonly string[]): Record<string, string> | null {
  if (!isRecord(value)) return null;
  const result: Record<string, string> = {};
  for (const field of fields) {
    const item = value[field];
    if (!isKnowledgeId(item)) return null;
    result[field] = item;
  }
  return result;
}

function commandResult<T>(
  result: { response?: Response; status: number; error?: unknown; data?: unknown },
  expectedStatus: readonly number[],
  receiptFields: readonly string[],
): KnowledgeCommand<T> {
  if (!result.response) return { state: 'uncertain' };
  if (result.status === 412 && result.response?.headers.has('Retry-After'))
    return { state: 'conflict', status: 412, deferObservation: true };
  if (result.error) return commandFailure(result.status);
  if (!expectedStatus.includes(result.status)) return commandFailure(result.status);
  const acknowledged = receipt(result.data, receiptFields);
  if (!acknowledged) return { state: 'uncertain' };
  return { state: 'acknowledged', receipt: acknowledged as T };
}

/** Read only the current private head at this account/notebook/document address. */
export async function readKnowledgePrivateHead(
  client: KernelClient,
  input: KnowledgePrivateAddress & { accountId: string; authorization: string },
): Promise<KnowledgePrivateRead> {
  const result = await client
    .accounts({ accountId: input.accountId })
    .knowledge.notebooks({ notebookId: input.notebookId })
    .documents({ documentId: input.documentId })
    .get({
      headers: { authorization: input.authorization },
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
  if (result.error || !result.response) return privateReadFailure(result.status);
  return admitKnowledgePrivateHead(result.status, result.data, input);
}

/** Create the notebook only from the writer's explicit submit action. */
export async function createKnowledgePrivateNotebook(
  client: KernelClient,
  input: KnowledgeNotebookCommand,
): Promise<KnowledgeCommand<KnowledgeNotebookReceipt>> {
  const headers = {
    authorization: input.authorization,
    'idempotency-key': JSON.stringify(input.idempotencyKey),
  };
  const result = await client.knowledge.notebooks.post({ subjectId: input.subjectId, title: input.title }, { headers });
  return commandResult(result, [200, 201], ['notebookId', 'structureRevisionId']);
}

/** Create one document at the observed destination. parentPlacementId is explicit, including root null. */
export async function createKnowledgePrivateDocument(
  client: KernelClient,
  input: KnowledgeDocumentCommand,
): Promise<KnowledgeCommand<KnowledgeDocumentReceipt>> {
  const headers = {
    authorization: input.authorization,
    'idempotency-key': JSON.stringify(input.idempotencyKey),
  };
  const result = await client.knowledge.notebooks({ id: input.notebookId }).documents.post(
    {
      title: input.title,
      language: input.language,
      body: input.body,
      references: [...(input.references ?? [])],
      licence: input.licence,
      subjectIds: [...new Set([input.subjectId, ...(input.subjectIds ?? [])])],
      expectedStructureRevisionId: input.structureRevisionId,
      ...(input.requireUnshared ? { requireUnshared: true as const } : {}),
      parentPlacementId: input.parentPlacementId,
    },
    { headers },
  );
  if (input.requireUnshared && sharedConflict(result))
    return { state: 'conflict', status: 412, reason: 'notebook_shared' };
  return commandResult(
    result,
    [200, 201],
    ['notebookId', 'documentId', 'placementId', 'revisionId', 'structureRevisionId'],
  );
}

function sharedConflict(result: Parameters<typeof commandResult>[0]) {
  const problem = isRecord(result.error) && result.error.value;
  return result.response && result.status === 412 && isRecord(problem) &&
    problem.code === 'precondition_failed' && problem.reason === 'notebook_shared' &&
    problem.effect_status === 'not_applied';
}

/** Revise only the exact current head observed by the caller. */
export async function reviseKnowledgePrivateDocument(
  client: KernelClient,
  input: KnowledgeRevisionCommand,
): Promise<KnowledgeCommand<KnowledgeRevisionReceipt>> {
  const headers = {
    authorization: input.authorization,
    'idempotency-key': JSON.stringify(input.idempotencyKey),
  };
  const result = await client.knowledge
    .documents({ id: input.documentId })
    .revisions.$revise.post(knowledgeRevisionBody(input), { headers });
  if (input.unsharedDestination && sharedConflict(result))
    return { state: 'conflict', status: 412, reason: 'notebook_shared' };
  return admitKnowledgeRevisionResult(result);
}

export function knowledgeRevisionBody(input: Omit<KnowledgeRevisionCommand, 'authorization'>) {
  return {
    title: input.title,
    language: input.language,
    body: input.body,
    references: [...(input.references ?? [])],
    licence: input.licence,
    subjectIds: [...input.subjectIds],
    expectedHeadRevisionId: input.expectedHeadRevisionId,
    ...(input.unsharedDestination && { unsharedDestination: input.unsharedDestination }),
  };
}

export function admitKnowledgeRevisionResult(
  result: Parameters<typeof commandResult>[0],
): KnowledgeCommand<KnowledgeRevisionReceipt> {
  return commandResult(result, [200], ['documentId', 'revisionId']);
}
