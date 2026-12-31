import {
  reviewKnowledgeReferences,
  sameKnowledgeSave,
  type KnowledgeReview,
  type KnowledgeReviewSelection,
} from '@rezics/client/knowledge-review';
import type { KnowledgeHistoryBacklinks } from './backlinks-panel';
import type { KnowledgeHistoryBinding } from './history';
import { isKnowledgeId, type KnowledgePrivateAddress, type UnsharedDestination } from './private-knowledge';
import type { ReferenceInspection } from './reference-read';
import { sameExactReferenceTarget } from './reference-repair-selection';

export type ReviewRequest = Omit<KnowledgeReviewSelection, 'target'> & {
  target: KnowledgePrivateAddress & { revisionId: string; sha256?: string };
};
export type ReviewOwner = {
  address: KnowledgePrivateAddress;
  workingRevisionId: string;
  operations: KnowledgeHistoryBacklinks;
  binding: KnowledgeHistoryBinding;
  locale: string;
  isCurrent: () => boolean;
  onRetire: (state: 'retired' | 'signed-out') => void;
};
type ReviewResult =
  | { state: 'ready'; evidence: KnowledgeReview; destination: UnsharedDestination | null }
  | { state: 'retired' | 'signed-out' | 'stale' | 'failed' };

export function forOpenDocument(input: ReviewRequest, owner: ReviewOwner) {
  return (
    input.target.documentId === owner.address.documentId &&
    input.target.notebookId === owner.address.notebookId &&
    input.target.revisionId === owner.workingRevisionId &&
    input.target.revisionId !== input.previous.revisionId &&
    input.source.documentId !== input.target.documentId
  );
}

function owned(result: ReferenceInspection) {
  return result.state === 'ready' &&
    result.mediaSelection?.representation === 'authoring' &&
    result.documentId === result.mediaSelection.documentId &&
    result.revisionId === result.mediaSelection.revisionId &&
    result.sha256 === result.mediaSelection.sourceSha256
    ? result
    : null;
}

function failure(state: string): ReviewResult {
  if (state === 'retired' || state === 'signed-out') return { state };
  return { state: state === 'unavailable' ? 'failed' : 'stale' };
}

/** The pasted selection supplies coordinates only. Read just the two versions and one citing head. */
export async function readReferenceReview(owner: ReviewOwner, request: ReviewRequest): Promise<ReviewResult> {
  const { address, binding, isCurrent, operations, locale } = owner;
  const { inspectReference, readNotebook, read } = operations.source;
  if (!isCurrent() || !inspectReference || !forOpenDocument(request, owner)) return { state: 'stale' };
  const { notebookId, documentId } = address;
  const live = await inspectReference({ target: { kind: 'document', documentId }, notebookId, locale }, binding);
  if (!isCurrent()) return { state: 'retired' };
  const current = owned(live);
  if (
    !current ||
    current.documentId !== documentId ||
    current.revisionId !== request.target.revisionId ||
    (request.target.sha256 && current.sha256 !== request.target.sha256)
  )
    return failure(live.state);
  const target = { notebookId, documentId, revisionId: current.revisionId, sha256: current.sha256 };
  const prior = await inspectReference(
    {
      target: { kind: 'revision', documentId, ...request.previous },
      notebookId,
      locale,
    },
    binding,
  );
  if (!isCurrent()) return { state: 'retired' };
  const previous = owned(prior);
  if (!previous || !sameKnowledgeSave({ ...target, ...request.previous }, previous)) return failure(prior.state);
  const source = request.source;
  const referring = await read({ notebookId: source.notebookId, documentId: source.documentId }, binding);
  if (!isCurrent()) return { state: 'retired' };
  if (referring.state !== 'ready') return failure(referring.state);
  if (
    referring.viewer !== binding.viewer ||
    referring.csrfToken !== binding.csrfToken ||
    referring.head.accountId !== binding.viewer ||
    !referring.credential
  )
    return { state: 'retired' };
  const { head } = referring;
  const evidence = reviewKnowledgeReferences({ previous: request.previous, source, target }, head, previous, current);
  if (!evidence || !evidence.items.length) return { state: 'stale' };
  const placement = head.placement;
  let destination: UnsharedDestination | null = null;
  if (
    operations.repairAdmission === 'available' &&
    operations.metadataAdmission === 'available' &&
    placement &&
    readNotebook
  ) {
    const book = await readNotebook(source.notebookId, binding);
    if (!isCurrent()) return { state: 'retired' };
    if (book.state === 'signed-out' || book.state === 'retired') return { state: book.state };
    if (
      book.state === 'ready' &&
      book.metadata.notebookId === source.notebookId &&
      book.metadata.title === placement.notebookTitle &&
      book.metadata.subjectId === placement.notebookSubjectId &&
      book.metadata.unshared === true &&
      isKnowledgeId(book.metadata.metadataRevisionId)
    ) {
      destination = {
        notebookId: source.notebookId,
        placementId: placement.placementId,
        structureRevisionId: placement.structureRevisionId,
        metadataRevisionId: book.metadata.metadataRevisionId,
      };
    }
  }
  return { state: 'ready', evidence, destination };
}

export type Decisions = ReadonlyMap<string, 'keep' | 'dismiss'>;

/** Carry decisions only to the acknowledged save of this same body and only for unchanged occurrences. */
export function retainReferenceDecisions(
  before: KnowledgeReview,
  after: KnowledgeReview,
  decisions: Decisions,
): Decisions {
  const kept = new Map<string, 'keep' | 'dismiss'>();
  const prior = before.selection;
  const next = after.selection;
  if (
    prior.source.documentId !== next.source.documentId ||
    prior.source.sha256 !== next.source.sha256 ||
    prior.source.notebookId !== next.source.notebookId ||
    !sameKnowledgeSave(prior.target, next.target) ||
    prior.target.notebookId !== next.target.notebookId ||
    prior.previous.revisionId !== next.previous.revisionId ||
    prior.previous.sha256 !== next.previous.sha256
  )
    return kept;
  const seen = new Map(before.items.map(({ reference }) => [reference.id, reference]));
  for (const { reference } of after.items) {
    const { id, role, target, sourceBlockId } = reference;
    const decision = decisions.get(id);
    const old = seen.get(id);
    if (
      decision &&
      old &&
      old.role === role &&
      old.sourceBlockId === sourceBlockId &&
      (target.kind === 'revision'
        ? sameExactReferenceTarget(old.target, target)
        : old.target.kind === 'document' && old.target.documentId === target.documentId)
    )
      kept.set(id, decision);
  }
  return kept;
}
