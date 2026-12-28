import type { DocumentSnapshot } from '@rezics/document';
import type { KnowledgeReference } from './reference-model';
import type { KnowledgePublicProvenance } from './public-read';

const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type KnowledgePrivateAddress = Readonly<{ notebookId: string; documentId: string }>;
export function privateDocumentHref(locale: string, notebookId: string, documentId: string): string {
  return `/${encodeURIComponent(locale)}/knowledge/notebooks/${encodeURIComponent(notebookId)}/documents/${encodeURIComponent(documentId)}`;
}

export type KnowledgeChildNoteAddress = Readonly<{
  notebookId: string;
  parentDocumentId: string;
  parentPlacementId: string;
  structureRevisionId: string;
}>;
export type KnowledgePrivatePlacement = Readonly<{
  placementId: string;
  structureRevisionId: string;
  notebookSubjectId: string;
  notebookTitle: string;
}>;
export type KnowledgePrivateHead = Readonly<{
  accountId: string;
  notebookId: string;
  documentId: string;
  revisionId: string;
  publicationId: string | null;
  sha256?: string;
  source?: string;
  title: string;
  language: string | null;
  licence: string;
  subjectIds: readonly string[];
  body: DocumentSnapshot;
  references?: readonly KnowledgeReference[];
  /** A historical public source can be checked separately. It supplies no public reading permission. */
  publicOrigin?: KnowledgePublicProvenance;
  placement?: KnowledgePrivatePlacement;
}>;
export type KnowledgePrivateRead =
  | { state: 'ready'; head: KnowledgePrivateHead }
  | { state: 'denied'; status: 401 | 403 }
  | { state: 'not-found'; status: 404 }
  | { state: 'unavailable'; status: number };

export type KnowledgePrivateFailure =
  | { state: 'denied'; status: 401 | 403 }
  | { state: 'invalid'; status: 400 | 422 }
  | { state: 'not-found'; status: 404 }
  | { state: 'conflict'; status: 412; reason?: 'notebook_shared' }
  | { state: 'unavailable'; status: number }
  | { state: 'uncertain' };

export type KnowledgeNotebookReceipt = Readonly<{ notebookId: string; structureRevisionId: string }>;
export type KnowledgeDocumentReceipt = Readonly<{
  notebookId: string;
  documentId: string;
  placementId: string;
  revisionId: string;
  structureRevisionId: string;
}>;
export type KnowledgeRevisionReceipt = Readonly<{ documentId: string; revisionId: string }>;
export type KnowledgeCommand<T> = { state: 'acknowledged'; receipt: T } | KnowledgePrivateFailure;

export type KnowledgeNotebookCommand = Readonly<{
  subjectId: string;
  title: string;
  idempotencyKey: string;
  authorization: string;
}>;
export type KnowledgeDocumentCommand = Readonly<{
  requireUnshared?: true;
  notebookId: string;
  structureRevisionId: string;
  parentPlacementId: string | null;
  subjectId: string;
  subjectIds?: readonly string[];
  title: string;
  language: string | null;
  body: DocumentSnapshot;
  references?: readonly KnowledgeReference[];
  licence: string;
  idempotencyKey: string;
  authorization: string;
}>;
export type UnsharedDestination = Readonly<{
  notebookId: string;
  placementId: string;
  structureRevisionId: string;
  metadataRevisionId: string;
}>;
export type KnowledgeRevisionCommand = Readonly<{
  unsharedDestination?: UnsharedDestination;
  documentId: string;
  expectedHeadRevisionId: string;
  title: string;
  language: string | null;
  body: DocumentSnapshot;
  references?: readonly KnowledgeReference[];
  licence: string;
  subjectIds: readonly string[];
  idempotencyKey: string;
  authorization: string;
}>;

export function isKnowledgeId(value: unknown): value is string {
  return typeof value === 'string' && idPattern.test(value);
}

export function parseKnowledgeChildNoteAddress(value: unknown): KnowledgeChildNoteAddress | null {
  if (!isRecord(value)) return null;
  const { notebookId, parentDocumentId, parentPlacementId, structureRevisionId } = value;
  return isKnowledgeId(notebookId) &&
    isKnowledgeId(parentDocumentId) &&
    isKnowledgeId(parentPlacementId) &&
    isKnowledgeId(structureRevisionId)
    ? { notebookId, parentDocumentId, parentPlacementId, structureRevisionId }
    : null;
}

export function parseKnowledgePrivateSubjectSearch(value: unknown): { subjectId: string } | null {
  return isRecord(value) && isKnowledgeId(value.subjectId) ? { subjectId: value.subjectId } : null;
}

export function parseKnowledgePrivateAddress(value: unknown): KnowledgePrivateAddress | null {
  if (!isRecord(value) || !isKnowledgeId(value.notebookId) || !isKnowledgeId(value.documentId)) return null;
  return { notebookId: value.notebookId, documentId: value.documentId };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
