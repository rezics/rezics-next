import type { KernelClient } from '@rezics/client';
import type { DocumentSnapshot } from '@rezics/document';
import { parseKnowledgeMediaSource } from '@rezics/definitions/knowledge-media';
import { isKnowledgeId, type KnowledgeCommand, type KnowledgePrivateHead } from './private-knowledge';
import {
  admitKnowledgePublicProvenance,
  decodeCanonicalDocument,
  matchesKnowledgeBodyDigest,
  type KnowledgePublicProvenance,
} from './public-read';
import { admitReferenceManifest, visitReferenceNodes, type KnowledgeReference } from './reference-model';

export const knowledgePublicationDigest = /^[0-9a-f]{64}$/;

export type KnowledgePublicationSelection = Readonly<{ documentId: string; publicationId: string; locale: string }>;

export type KnowledgePublicationPreviewInput = Readonly<{
  notebookId: string;
  documentId: string;
  expectedHeadRevisionId: string;
  expectedPublicationId: string | null;
  revisionId: string;
}>;
export type KnowledgePublicationPreview = Readonly<{
  previewSha256: string;
  document: Readonly<{
    documentId: string;
    revisionId: string;
    title: string;
    language: string | null;
    licence: string;
    subjectIds: readonly string[];
    body: DocumentSnapshot;
    references: readonly KnowledgeReference[];
    provenance?: KnowledgePublicProvenance;
    sourceSha256: string;
    subjectId: string;
  }>;
}>;
export type KnowledgePublicationPreviewResult =
  | { state: 'ready'; preview: KnowledgePublicationPreview }
  | { state: 'signed-out' | 'retired' | 'not-found' | 'denied' | 'conflict' | 'unavailable'; deferObservation?: true };

export type KnowledgePublicationCommand = Readonly<{
  documentId: string;
  expectedHeadRevisionId: string;
  expectedPublicationId: string | null;
  revisionId: string | null;
  previewSha256?: string;
  idempotencyKey: string;
  authorization: string;
}>;
export type KnowledgePublicationReceipt = Readonly<{
  documentId: string;
  publicationId: string | null;
  revisionId: string | null;
}>;
export type KnowledgePublicationBinding = Readonly<{ viewer: string; csrfToken: string; credential: string }>;
export type KnowledgePublicationIntent = Readonly<
  Omit<KnowledgePublicationCommand, 'authorization'> & { binding: KnowledgePublicationBinding }
>;
export type KnowledgePublicationResult =
  | KnowledgeCommand<KnowledgePublicationReceipt>
  | { state: 'signed-out' | 'retired' }
  | { state: 'unavailable'; status?: number };

/** A private observation, including the publication pointer, is the complete review boundary. */
export function knowledgePublicationObservation(head: KnowledgePrivateHead): string {
  return JSON.stringify(head);
}

function freeze<T>(value: T): T {
  if (typeof value !== 'object' || value === null || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) freeze(child);
  return Object.freeze(value);
}

export function reviewKnowledgePublication(
  head: KnowledgePrivateHead,
  binding: KnowledgePublicationBinding,
  action: 'publish' | 'withdraw',
  previewSha256?: string,
) {
  const saved = freeze(structuredClone(head));
  const intent: KnowledgePublicationIntent = freeze({
    documentId: saved.documentId,
    expectedHeadRevisionId: saved.revisionId,
    expectedPublicationId: saved.publicationId,
    revisionId: action === 'withdraw' ? null : saved.revisionId,
    ...(action === 'publish' && previewSha256 !== undefined ? { previewSha256 } : {}),
    idempotencyKey: crypto.randomUUID(),
    binding: { ...binding },
  });
  return { head: saved, observation: knowledgePublicationObservation(saved), intent } as const;
}

/** Generated singular publication.$select maps to native publication:select. No private text is sent. */
export async function selectKnowledgePublication(
  client: KernelClient,
  input: KnowledgePublicationCommand,
): Promise<KnowledgeCommand<KnowledgePublicationReceipt>> {
  const preconditions = {
    expectedHeadRevisionId: input.expectedHeadRevisionId,
    expectedPublicationId: input.expectedPublicationId,
  };
  const proof = input.previewSha256;
  if (input.revisionId === null ? proof !== undefined : !proof || !knowledgePublicationDigest.test(proof))
    return { state: 'unavailable', status: 400 };
  const selection =
    input.revisionId === null
      ? { ...preconditions, revisionId: null }
      : { ...preconditions, revisionId: input.revisionId, previewSha256: proof! };
  const headers = {
    authorization: input.authorization,
    'idempotency-key': JSON.stringify(input.idempotencyKey),
  };
  const result = await client.knowledge.documents({ id: input.documentId }).publication.$select.post(selection, {
    headers,
    fetch: { cache: 'no-store', redirect: 'manual' },
  });
  if (!result.response) return { state: 'uncertain' };
  if (result.status === 401 || result.status === 403) return { state: 'denied', status: result.status };
  if (result.status === 404) return { state: 'not-found', status: 404 };
  const wait = result.response.headers.has('Retry-After') ? { deferObservation: true as const } : {};
  if (result.status === 412) return { state: 'conflict', status: 412, ...wait };
  // A server error without a proved no-effect response cannot release this immutable intent.
  if (result.status >= 500) return { state: 'uncertain', deferObservation: true };
  if (result.error || result.status !== 200) return { state: 'unavailable', status: result.status };
  const value = result.data;
  if (
    !value ||
    value.documentId !== input.documentId ||
    (input.revisionId === null
      ? value.publicationId !== null || value.revisionId !== undefined
      : !isKnowledgeId(value.publicationId) || value.revisionId !== input.revisionId)
  )
    return { state: 'uncertain', ...wait };
  return {
    state: 'acknowledged',
    receipt: {
      documentId: input.documentId,
      publicationId: value.publicationId!,
      revisionId: input.revisionId,
    },
  };
}

export async function readKnowledgePublicationPreview(
  client: KernelClient,
  input: KnowledgePublicationPreviewInput & { accountId: string; authorization: string },
): Promise<KnowledgePublicationPreviewResult> {
  const result = await client
    .accounts({ accountId: input.accountId })
    .knowledge.notebooks({ notebookId: input.notebookId })
    .documents({ documentId: input.documentId })
    ['publication-preview'].get({
      query: {
        expectedHeadRevisionId: input.expectedHeadRevisionId,
        ...(input.expectedPublicationId === null ? {} : { expectedPublicationId: input.expectedPublicationId }),
        revisionId: input.revisionId,
      },
      headers: { authorization: input.authorization },
      fetch: { cache: 'no-store', redirect: 'manual' },
    });
  if (result.status === 401 || result.status === 403) return { state: 'denied' };
  if (result.status === 404) return { state: 'not-found' };
  if (result.status === 412)
    return result.response?.headers.has('Retry-After')
      ? { state: 'conflict', deferObservation: true }
      : { state: 'conflict' };
  const value = result.data;
  const document = value?.document;
  if (
    result.status !== 200 ||
    !value ||
    !document ||
    !knowledgePublicationDigest.test(value.previewSha256) ||
    value.expectedHeadRevisionId !== input.expectedHeadRevisionId ||
    value.expectedPublicationId !== input.expectedPublicationId ||
    document.documentId !== input.documentId ||
    document.revisionId !== input.revisionId ||
    !knowledgePublicationDigest.test(document.sourceSha256) ||
    !isKnowledgeId(document.subjectId) ||
    !Array.isArray(document.subjectIds) ||
    document.subjectIds.length > 64 ||
    !document.subjectIds.every(isKnowledgeId) ||
    typeof document.title !== 'string' ||
    !document.title ||
    document.title.length > 512 ||
    (document.language !== null && (typeof document.language !== 'string' || document.language.length > 64)) ||
    typeof document.licence !== 'string' ||
    !document.licence ||
    document.licence.length > 128 ||
    typeof document.canonicalBytes !== 'string' ||
    !knowledgePublicationDigest.test(document.sha256)
  )
    return { state: 'unavailable' };
  const body = decodeCanonicalDocument(document.canonicalBytes);
  const references = body ? admitReferenceManifest(body, document.references) : null;
  if (!body || !references || !(await matchesKnowledgeBodyDigest(document.canonicalBytes, document.sha256)))
    return { state: 'unavailable' };
  let hasPrivateMedia = false;
  visitReferenceNodes(body.doc, (node) => {
    if (parseKnowledgeMediaSource(node.attrs?.src)?.selection?.representation === 'authoring') hasPrivateMedia = true;
  });
  if (hasPrivateMedia) return { state: 'unavailable' };
  const provenance = admitKnowledgePublicProvenance(document.provenance);
  return {
    state: 'ready',
    preview: {
      previewSha256: value.previewSha256,
      document: {
        documentId: document.documentId,
        revisionId: document.revisionId,
        title: document.title,
        language: document.language,
        licence: document.licence,
        subjectIds: document.subjectIds,
        subjectId: document.subjectId,
        sourceSha256: document.sourceSha256,
        body,
        references,
        ...(provenance ? { provenance } : {}),
      },
    },
  };
}
