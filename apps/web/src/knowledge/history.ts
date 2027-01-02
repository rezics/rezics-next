import { expiredKnowledgePosition } from './continuation-error';
import type { KernelClient } from '@rezics/client';
import type { DocumentSnapshot } from '@rezics/document';
import { admitKnowledgePrivateHead } from './private-document';
import { isKnowledgeId, type KnowledgePrivateAddress } from './private-knowledge';
import type { KnowledgeReference } from './reference-model';
import type { KnowledgePublicProvenance } from './public-read';

export const KNOWLEDGE_HISTORY_LIMIT = 20;
export type KnowledgeHistoryRow = Readonly<{
  revisionId: string;
  title: string;
  language: string | null;
  licence: string;
  sha256: string;
  createdAt: string;
  savedBy: 'owner' | 'collaborator' | 'unavailable';
}>;
export type KnowledgeHistoryPage = Readonly<{
  documentId: string;
  revisions: readonly KnowledgeHistoryRow[];
  next: string | null;
}>;
export type KnowledgeHistoryPair = Readonly<{ leftRevisionId: string; rightRevisionId: string }>;
export type KnowledgeHistoryReference = Readonly<KnowledgeReference>;
export type KnowledgeHistoryProvenance =
  | Readonly<{ documentId: string; revisionId: string; representation: 'authoring'; sha256: string }>
  | (KnowledgePublicProvenance & Readonly<{ representation: 'public'; sha256: string }>);
export type KnowledgeHistoryRevision = Readonly<{
  documentId: string;
  revisionId: string;
  title: string;
  language: string | null;
  licence: string;
  sha256: string;
  subjectIds: readonly string[];
  body: DocumentSnapshot;
  /** Decoded canonical source, retained without normalization or reserialization. */
  source: string;
  references: readonly KnowledgeHistoryReference[];
  provenance: KnowledgeHistoryProvenance | null;
}>;
export type KnowledgeHistoryComparison = Readonly<{
  documentId: string;
  left: KnowledgeHistoryRevision;
  right: KnowledgeHistoryRevision;
}>;
export type KnowledgeHistoryFailure =
  | { state: 'denied'; status: 401 | 403 }
  | { state: 'not-found'; status: 404 }
  | { state: 'stale'; status: 400 | 409 }
  | { state: 'unavailable'; status?: number }
  | { state: 'signed-out' | 'retired' };
export type KnowledgeHistoryRead = { state: 'ready'; page: KnowledgeHistoryPage } | KnowledgeHistoryFailure;
export type KnowledgeHistoryCompareRead =
  | { state: 'ready'; comparison: KnowledgeHistoryComparison }
  | KnowledgeHistoryFailure;
export type KnowledgeHistoryBinding = Readonly<{ viewer: string; csrfToken: string }>;
export type KnowledgeHistoryOperations = Readonly<{
  read: (
    address: KnowledgePrivateAddress,
    cursor: string | null,
    expected: KnowledgeHistoryBinding,
    signal: AbortSignal,
  ) => Promise<KnowledgeHistoryRead>;
  compare: (
    address: KnowledgePrivateAddress,
    pair: KnowledgeHistoryPair,
    expected: KnowledgeHistoryBinding,
  ) => Promise<KnowledgeHistoryCompareRead>;
}>;

type NativeInput = KnowledgePrivateAddress & { accountId: string; authorization: string };
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown, maximum: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= maximum;
const digest = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const language = (value: unknown): value is string | null => value === null || text(value, 64);

/** HTTP input only: native continuations are opaque, including punctuation and whitespace. */
export function parseKnowledgeHistoryCursor(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  return text(value, 4096) ? value : undefined;
}

export function parseKnowledgeHistoryPair(value: unknown): KnowledgeHistoryPair | null {
  if (
    !record(value) ||
    !isKnowledgeId(value.leftRevisionId) ||
    !isKnowledgeId(value.rightRevisionId) ||
    value.leftRevisionId === value.rightRevisionId
  )
    return null;
  return { leftRevisionId: value.leftRevisionId, rightRevisionId: value.rightRevisionId };
}

function failure(status: number): KnowledgeHistoryFailure {
  if (status === 401 || status === 403) return { state: 'denied', status };
  if (status === 404) return { state: 'not-found', status };
  if (status === 409) return { state: 'stale', status };
  return { state: 'unavailable', status: status >= 400 && status <= 599 ? status : 502 };
}

export function admitKnowledgeHistory(value: unknown, documentId: string): KnowledgeHistoryRead {
  if (
    !record(value) ||
    value.documentId !== documentId ||
    !Array.isArray(value.revisions) ||
    value.revisions.length > KNOWLEDGE_HISTORY_LIMIT ||
    !(value.next === null || text(value.next, 4096))
  )
    return failure(502);
  const revisions: KnowledgeHistoryRow[] = [];
  for (const row of value.revisions) {
    if (
      !record(row) ||
      !isKnowledgeId(row.revisionId) ||
      (row.savedBy !== 'owner' && row.savedBy !== 'collaborator' && row.savedBy !== 'unavailable') ||
      !text(row.title, 512) ||
      !language(row.language) ||
      !text(row.licence, 128) ||
      !digest(row.sha256) ||
      !text(row.createdAt, 64) ||
      !Number.isFinite(Date.parse(row.createdAt))
    )
      return failure(502);
    revisions.push({
      revisionId: row.revisionId,
      savedBy: row.savedBy,
      title: row.title,
      language: row.language,
      licence: row.licence,
      sha256: row.sha256,
      createdAt: row.createdAt,
    });
  }
  return { state: 'ready', page: { documentId, revisions, next: value.next as string | null } };
}

function provenance(value: unknown): value is KnowledgeHistoryProvenance | null {
  return (
    value === null ||
    (record(value) &&
      isKnowledgeId(value.documentId) &&
      isKnowledgeId(value.revisionId) &&
      digest(value.sha256) &&
      (value.representation === 'authoring' ||
        (value.representation === 'public' && isKnowledgeId(value.publicationId) && digest(value.sourceSha256))))
  );
}

function admittedProvenance(value: KnowledgeHistoryProvenance | null): KnowledgeHistoryProvenance | null {
  if (!value) return null;
  const { documentId, revisionId, sha256 } = value;
  return value.representation === 'public'
    ? {
        documentId,
        revisionId,
        sha256,
        representation: 'public',
        publicationId: value.publicationId,
        sourceSha256: value.sourceSha256,
      }
    : { documentId, revisionId, sha256, representation: 'authoring' };
}

async function admitRevision(
  value: unknown,
  revisionId: string,
  input: KnowledgePrivateAddress & { accountId: string },
): Promise<KnowledgeHistoryRevision | null> {
  if (
    !record(value) ||
    value.revisionId !== revisionId ||
    !Array.isArray(value.references) ||
    !provenance(value.provenance)
  )
    return null;
  // Both APIs return the same canonical byte document. Reuse its digest and document parser admission.
  const admitted = await admitKnowledgePrivateHead(
    200,
    { document: { ...value, notebookId: input.notebookId, publicationId: null } },
    input,
  );
  if (admitted.state !== 'ready') return null;
  let source: string;
  try {
    source = new TextDecoder('utf-8', { fatal: true }).decode(
      Uint8Array.from(atob(value.canonicalBytes as string), (character) => character.charCodeAt(0)),
    );
  } catch (error) {
    if (error instanceof TypeError) return null;
    throw error;
  }
  const { head } = admitted;
  return {
    documentId: head.documentId,
    revisionId: head.revisionId,
    title: head.title,
    language: head.language,
    licence: head.licence,
    sha256: value.sha256 as string,
    subjectIds: head.subjectIds,
    body: head.body,
    source,
    references: head.references ?? [],
    provenance: admittedProvenance(value.provenance),
  };
}

/** One wire read returns one metadata page. The mounted visit owns continuation. */
export async function readKnowledgeHistory(
  client: KernelClient,
  input: NativeInput & { cursor: string | null },
): Promise<KnowledgeHistoryRead> {
  const result = await client
    .accounts({ accountId: input.accountId })
    .knowledge.notebooks({ notebookId: input.notebookId })
    .documents({ documentId: input.documentId })
    .history.get({
      query: { limit: KNOWLEDGE_HISTORY_LIMIT, ...(input.cursor === null ? {} : { cursor: input.cursor }) },
      headers: { authorization: input.authorization },
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
  if (!result.response || result.error || result.status !== 200) {
    const { status } = result;
    if (status === 400 || status === 409) {
      if (!result.response?.headers.has('Retry-After') && expiredKnowledgePosition(status, result.error, input.cursor))
        return { state: 'stale', status };
      return { state: 'unavailable', status };
    }
    return failure(status);
  }
  return admitKnowledgeHistory(result.data, input.documentId);
}

/** Pair orientation is authored input: never sort, substitute current head or scan local history. */
export async function readKnowledgeHistoryComparison(
  client: KernelClient,
  input: NativeInput & KnowledgeHistoryPair,
): Promise<KnowledgeHistoryCompareRead> {
  const result = await client
    .accounts({ accountId: input.accountId })
    .knowledge.notebooks({ notebookId: input.notebookId })
    .documents({ documentId: input.documentId })
    .compare.get({
      query: { leftRevisionId: input.leftRevisionId, rightRevisionId: input.rightRevisionId },
      headers: { authorization: input.authorization },
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
  return admitKnowledgeHistoryComparison(result.status, !result.response || result.error ? null : result.data, input);
}

export async function admitKnowledgeHistoryComparison(
  status: number,
  value: unknown,
  input: KnowledgePrivateAddress & { accountId: string } & KnowledgeHistoryPair,
): Promise<KnowledgeHistoryCompareRead> {
  if (status !== 200) return failure(status);
  if (!record(value) || value.documentId !== input.documentId) return failure(502);
  const left = await admitRevision(value.left, input.leftRevisionId, input);
  const right = await admitRevision(value.right, input.rightRevisionId, input);
  return left && right ? { state: 'ready', comparison: { documentId: input.documentId, left, right } } : failure(502);
}
