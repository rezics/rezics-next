import { admitReferenceManifest, referenceBlock, type KnowledgeReference } from './reference-model';
import type { KernelClient } from '@rezics/client';
import { parseDocument, type DocumentSnapshot } from '@rezics/document';
import { createServerFn } from '@tanstack/react-start';
import { notFound } from '@tanstack/react-router';
import { getRequest, setResponseHeader, setResponseStatus } from '@tanstack/react-start/server';
import { kernelClient } from '../kernel/client';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { recordPageReadCacheControl } from '../security/page-cache';

/** Native Knowledge identifiers are lowercase UUID strings. */
export const knowledgeIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const sha256Pattern = /^[0-9a-f]{64}$/;
const base64Pattern = /^[A-Za-z0-9+/]+={0,2}$/;

export type KnowledgeReadRequest = {
  documentId: string;
  revisionId: string | null;
  locale: string;
  citation?: KnowledgeExactCitation;
};
export type KnowledgeExactCitation = Readonly<{ sha256: string; blockId?: string; publicationId?: string }>;

export type KnowledgePublicProvenance = Readonly<{
  documentId: string;
  revisionId: string;
  publicationId: string;
  sourceSha256: string;
}>;

export type KnowledgePublicReusePreview = Readonly<{
  licence: string;
  provenance: KnowledgePublicProvenance | null;
  disclosure?: string;
}>;

export type KnowledgePublicDocument = {
  documentId: string;
  revisionId: string;
  publicationId: string;
  subjectId: string;
  subjectIds: readonly string[];
  title: string;
  language: string | null;
  licence: string;
  publishedAt: string;
  body: DocumentSnapshot;
  references?: readonly KnowledgeReference[];
  /** Digest of disclosed canonical bytes. */
  sha256: string;
  /** Immutable raw-source digest used by exact citations, independent of disclosure projection. */
  sourceSha256: string;
  provenance?: KnowledgePublicProvenance;
  source?: string;
};

/** The manifest and the public copy origin have separate disclosure decisions outside the body digest. */
export function knowledgePublicDisclosure(
  value: Pick<KnowledgePublicDocument, 'documentId' | 'revisionId' | 'publicationId' | 'sourceSha256' | 'sha256'> &
    { references?: readonly KnowledgeReference[] | undefined; provenance?: KnowledgePublicProvenance | null | undefined },
) {
  return JSON.stringify([
    value.documentId,
    value.revisionId,
    value.publicationId,
    value.sourceSha256,
    value.sha256,
    value.provenance ?? null,
    value.references ?? [],
  ]);
}

export type KnowledgeReadState =
  | { state: 'preparing' }
  | { state: 'ready'; document: KnowledgePublicDocument }
  | { state: 'not-found'; status: 404 }
  | { state: 'denied'; status: 401 | 403 }
  | { state: 'unavailable'; status: number };

export type KnowledgeCitationClipboard = {
  writeText: (text: string) => Promise<void>;
};

export type KnowledgeCitationCopyResult = 'success' | 'denied' | 'unavailable';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function member(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}

/** Admit one native identifier at the route or query boundary. */
export function knowledgeId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const id = value.trim().toLowerCase();
  return knowledgeIdPattern.test(id) ? id : null;
}

/** Live reads omit revisionId; an explicit exact address must carry one native identifier. */
export function knowledgeRevisionQuery(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  return knowledgeId(value);
}

export function knowledgeLiveHref(locale: string, documentId: string): string {
  return `/${encodeURIComponent(locale)}/knowledge/documents/${encodeURIComponent(documentId)}`;
}

export function knowledgeExactHref(
  locale: string,
  documentId: string,
  revisionId: string,
  citation?: KnowledgeExactCitation,
): string {
  const search = new URLSearchParams({ revisionId });
  if (citation) {
    search.set('sha256', citation.sha256);
    if (citation.blockId !== undefined) search.set('blockId', citation.blockId);
    if (citation.publicationId !== undefined) search.set('publicationId', citation.publicationId);
  }
  return `${knowledgeLiveHref(locale, documentId)}?${search}`;
}

export function knowledgeCitationHref(
  locale: string,
  document: Pick<KnowledgePublicDocument, 'documentId' | 'revisionId'>,
): string {
  return knowledgeExactHref(locale, document.documentId, document.revisionId);
}

export function sameKnowledgeRequest(left: KnowledgeReadRequest, right: KnowledgeReadRequest): boolean {
  return (
    left.documentId === right.documentId &&
    left.revisionId === right.revisionId &&
    left.locale === right.locale &&
    left.citation?.sha256 === right.citation?.sha256 &&
    left.citation?.publicationId === right.citation?.publicationId &&
    left.citation?.blockId === right.citation?.blockId
  );
}

export function parseKnowledgeExactCitation(
  sha256: unknown,
  blockId: unknown,
  publication?: unknown,
): KnowledgeExactCitation | null {
  if (typeof sha256 !== 'string' || !sha256Pattern.test(sha256)) return null;
  if (blockId !== undefined && (typeof blockId !== 'string' || blockId.length === 0 || blockId.length > 256))
    return null;
  const publicationId = knowledgeId(publication);
  if (publication !== undefined && publicationId === null) return null;
  return {
    sha256,
    ...(blockId === undefined ? {} : { blockId }),
    ...(publicationId === null ? {} : { publicationId }),
  };
}

export function parseKnowledgeReadRequest(input: unknown): KnowledgeReadRequest | null {
  if (!isRecord(input)) return null;
  const documentId = knowledgeId(input.documentId);
  const locale = input.locale;
  if (!documentId || typeof locale !== 'string' || locale.length < 1 || locale.length > 64) return null;
  const revisionId = input.revisionId == null ? null : knowledgeId(input.revisionId);
  if (input.revisionId != null && !revisionId) return null;
  if (input.citation === undefined) return { documentId, revisionId, locale };
  if (!revisionId || !isRecord(input.citation)) return null;
  const citation = parseKnowledgeExactCitation(
    input.citation.sha256,
    input.citation.blockId,
    input.citation.publicationId,
  );
  return citation ? { documentId, revisionId, locale, citation } : null;
}

function outcomeForStatus(status: number): KnowledgeReadState {
  if (status === 401 || status === 403) return { state: 'denied', status };
  if (status === 404) return { state: 'not-found', status: 404 };
  return { state: 'unavailable', status: status >= 400 && status <= 599 ? status : 502 };
}

function uuidList(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 64) return null;
  const ids: string[] = [];
  for (const item of value) {
    const id = knowledgeId(item);
    if (!id) return null;
    ids.push(id);
  }
  return ids;
}

export function decodeCanonicalDocument(canonicalBytes: string): DocumentSnapshot | null {
  if (
    canonicalBytes.length > Math.ceil(2097152 / 3) * 4 ||
    !base64Pattern.test(canonicalBytes) ||
    canonicalBytes.length % 4 !== 0
  )
    return null;
  try {
    const json = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(
        Uint8Array.from(atob(canonicalBytes), (code) => code.charCodeAt(0)),
      ),
    );
    return parseDocument(json);
  } catch {
    return null;
  }
}

export function admitKnowledgePublicProvenance(value: unknown): KnowledgePublicProvenance | null {
  if (!isRecord(value) || value.representation !== 'public') return null;
  const documentId = knowledgeId(value.documentId);
  const revisionId = knowledgeId(value.revisionId);
  const publicationId = knowledgeId(value.publicationId);
  const { sourceSha256, sha256 } = value;
  if (
    !documentId ||
    !revisionId ||
    !publicationId ||
    typeof sourceSha256 !== 'string' ||
    !sha256Pattern.test(sourceSha256) ||
    typeof sha256 !== 'string' ||
    !sha256Pattern.test(sha256)
  )
    return null;
  return { documentId, revisionId, publicationId, sourceSha256 };
}

function publishedAt(value: unknown): string | null {
  if (typeof value !== 'string' || value.length < 10 || value.length > 64) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

function languageOf(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value === 'string' && value.length >= 1 && value.length <= 64) return value;
  return undefined;
}

/**
 * Admit only the public publication fields the native DTO actually returns. Null authorId is
 * deidentified attribution and is dropped rather than turned into an invented identity.
 */
export function admitKnowledgePublicResponse(
  status: number,
  body: unknown,
  request: KnowledgeReadRequest,
): KnowledgeReadState {
  if (status !== 200) return outcomeForStatus(status);
  const document = member(body, 'document');
  if (!isRecord(document)) return { state: 'unavailable', status: 502 };
  const documentId = knowledgeId(document.documentId);
  const revisionId = knowledgeId(document.revisionId);
  const publicationId = knowledgeId(document.publicationId);
  const subjectId = knowledgeId(document.subjectId);
  const title = document.title;
  const language = languageOf(document.language);
  const licence = document.licence;
  const published = publishedAt(document.publishedAt);
  const sha256 = document.sha256;
  const sourceSha256 = document.sourceSha256;
  const subjectIds = uuidList(document.subjectIds);
  const authorId = document.authorId;
  if (
    !documentId ||
    !revisionId ||
    !publicationId ||
    !subjectId ||
    typeof title !== 'string' ||
    title.length < 1 ||
    title.length > 512 ||
    language === undefined ||
    typeof licence !== 'string' ||
    licence.length < 1 ||
    licence.length > 128 ||
    !published ||
    typeof sha256 !== 'string' ||
    !sha256Pattern.test(sha256) ||
    typeof sourceSha256 !== 'string' ||
    !sha256Pattern.test(sourceSha256) ||
    !subjectIds ||
    (authorId !== null && !knowledgeId(authorId)) ||
    typeof document.canonicalBytes !== 'string'
  )
    return { state: 'unavailable', status: 502 };
  if (documentId !== request.documentId) return { state: 'unavailable', status: 502 };
  if (request.revisionId !== null && revisionId !== request.revisionId) return { state: 'unavailable', status: 502 };
  const parsed = decodeCanonicalDocument(document.canonicalBytes);
  const references = parsed ? admitReferenceManifest(parsed, document.references) : null;
  if (!parsed || !references) return { state: 'unavailable', status: 502 };
  if (
    request.citation &&
    (sourceSha256 !== request.citation.sha256 ||
      (request.citation.publicationId !== undefined && publicationId !== request.citation.publicationId) ||
      (request.citation.blockId !== undefined && !referenceBlock(parsed, request.citation.blockId)))
  )
    return { state: 'not-found', status: 404 };
  const provenance = admitKnowledgePublicProvenance(document.provenance);
  return {
    state: 'ready',
    document: {
      documentId,
      revisionId,
      publicationId,
      subjectId,
      subjectIds,
      title,
      language,
      licence,
      publishedAt: published,
      body: parsed,
      references,
      sha256,
      sourceSha256,
      ...(provenance === null ? {} : { provenance }),
      source: new TextDecoder().decode(Uint8Array.from(atob(document.canonicalBytes), (code) => code.charCodeAt(0))),
    },
  };
}

const publicReadFetch = { cache: 'no-store' as const, redirect: 'manual' as const };

export async function matchesKnowledgeBodyDigest(canonicalBytes: string, sha256: string): Promise<boolean> {
  const bytes = Uint8Array.from(atob(canonicalBytes), (code) => code.charCodeAt(0));
  if (bytes.byteLength > 2097152) return false;
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (part) => part.toString(16).padStart(2, '0')).join('') === sha256;
}

/** One anonymous public read of the currently selected publication, optionally pinned to that revision. */
export async function readKnowledgePublicDocument(
  client: KernelClient,
  request: KnowledgeReadRequest,
): Promise<KnowledgeReadState> {
  try {
    const result = await client.knowledge.documents({ id: request.documentId }).get({
      query: request.revisionId === null ? {} : { revisionId: request.revisionId },
      fetch: publicReadFetch,
    });
    const admitted = admitKnowledgePublicResponse(result.status, result.data, request);
    if (admitted.state !== 'ready') return admitted;
    const canonicalBytes = member(member(result.data, 'document'), 'canonicalBytes');
    if (typeof canonicalBytes !== 'string') return { state: 'unavailable', status: 502 };
    return (await matchesKnowledgeBodyDigest(canonicalBytes, admitted.document.sha256))
      ? admitted
      : { state: 'unavailable', status: 502 };
  } catch (error) {
    if (isPlatformClosedError(error)) throw error;
    return { state: 'unavailable', status: 503 };
  }
}

export async function copyKnowledgeCitation(
  destination: string,
  clipboard?: KnowledgeCitationClipboard | null,
): Promise<KnowledgeCitationCopyResult> {
  if (!clipboard || typeof clipboard.writeText !== 'function') return 'unavailable';
  try {
    await clipboard.writeText(destination);
    return 'success';
  } catch (error) {
    return isRecord(error) && error.name === 'NotAllowedError' ? 'denied' : 'unavailable';
  }
}

export const readKnowledgeDocument = createServerFn({ method: 'GET' })
  .validator((input: unknown) => {
    const request = parseKnowledgeReadRequest(input);
    if (!request) throw notFound();
    return request;
  })
  .handler(async ({ data }): Promise<KnowledgeReadState> => {
    const http = getRequest();
    setResponseHeader('cache-control', 'private, no-store');
    recordPageReadCacheControl(http, 'private, no-store');
    const page = await readKnowledgePublicDocument(kernelClient(data.locale), data);
    if (page.state === 'denied' || page.state === 'not-found' || page.state === 'unavailable')
      setResponseStatus(page.status);
    return page;
  });
