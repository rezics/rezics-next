import type { DocumentNode, DocumentSnapshot } from '@rezics/document';
import type {
  HostedReadingDocumentPosition,
  HostedReadingMetadata,
  HostedReadingMetadataView,
  HostedReadingSavedMetadataView,
  HostedReadingSelection,
} from '../../library/contract/hosted-reading.ts';
import type { AccountActor } from '../../request/access.ts';
import { routeOf } from '../../route/route.ts';
import { feedExcerpt } from '../feed-summary.ts';
import { hostedReadingPositionIsBounded, hostedReadingSelectionShape } from '../hosted-reading-shape.ts';
import type { ReadContext } from '../model.ts';
import type { ThreadView } from '../reads.ts';

/** Retained Content association between one review opening revision and its exact Hosted Edition passage. */
export type StageReviewSelection = Readonly<{
  through: HostedReadingSelection;
  fromOffset: number;
  review: Readonly<{ threadId: string; postId: string; revisionId: string }>;
}>;

/** The two owner reads required before mounting a private stage-preview route. */
type StageReviewReads = Readonly<{
  /** Library's current self-only Hosted checkpoint and chapter metadata. */
  checkpoint(actor: AccountActor, subjectId: string, deadline: number): Promise<HostedReadingMetadataView>;
  /** Content must verify the retained stage association and current Access at both cuts.
   * An ordinary review/thread read alone cannot establish a stage association. */
  opening(
    selection: StageReviewSelection,
    context: ReadContext,
  ): Promise<Readonly<{ thread: ThreadView; current: () => Promise<ThreadView | null> }> | null>;
}>;

type ReadableCheckpoint = HostedReadingSavedMetadataView &
  Readonly<{ metadata: Extract<HostedReadingMetadata, { availability: 'available' }> }>;

function coversPassage(
  checkpoint: HostedReadingMetadataView,
  through: HostedReadingSelection,
  end: HostedReadingDocumentPosition,
): checkpoint is ReadableCheckpoint {
  if (checkpoint.state !== 'saved' || checkpoint.metadata.availability !== 'available') return false;
  const { address, metadata, subjectId } = checkpoint;
  const position = address.documentPosition;
  return (
    subjectId === through.subjectId &&
    address.catalogueId === through.catalogueId &&
    address.publicationRevisionId === through.publicationRevisionId &&
    address.occurrenceId === through.occurrenceId &&
    address.bodyLanguage === through.bodyLanguage &&
    address.targetPostId === through.targetPostId &&
    address.targetRevisionId === through.targetRevisionId &&
    address.targetSha256 === through.targetSha256 &&
    metadata.occurrenceId === through.occurrenceId &&
    metadata.bodyLanguage === through.bodyLanguage &&
    metadata.target.postId === through.targetPostId &&
    metadata.target.revisionId === through.targetRevisionId &&
    metadata.target.sha256 === through.targetSha256 &&
    position !== null &&
    position.blockId === end.blockId &&
    hostedReadingPositionIsBounded(position) &&
    position.offset >= end.offset
  );
}

function selectedOpening(thread: ThreadView | null, selection: StageReviewSelection) {
  if (
    !thread ||
    thread.id !== selection.review.threadId ||
    thread.kind !== 'review' ||
    thread.visibility !== 'published' ||
    thread.availability !== 'available' ||
    thread.subjectIds.length !== 1 ||
    thread.subjectIds[0] !== selection.through.subjectId
  ) {
    return null;
  }
  const post = thread.firstPost;
  return post.availability === 'available' &&
    post.visibility === 'published' &&
    post.threadId === thread.id &&
    post.boardId === thread.boardId &&
    post.parentId === null &&
    post.id === selection.review.postId &&
    post.revisionId === selection.review.revisionId
    ? post
    : null;
}

function hasSpoilerMark(snapshot: DocumentSnapshot): boolean {
  const nodes: DocumentNode[] = [snapshot.doc];
  while (nodes.length) {
    const node = nodes.pop()!;
    if (node.marks?.some((mark) => mark.type === 'spoiler')) return true;
    for (const child of node.content ?? []) nodes.push(child);
  }
  return false;
}

/** Dormant projection for an owner-retained range. Mounting requires both owner reads and a private authorization boundary. */
export async function readStageReviewPreview(
  reads: StageReviewReads,
  selection: StageReviewSelection,
  context: ReadContext,
) {
  const { actor, deadline } = context;
  if (actor.kind !== 'account' || actor.requestedBy !== null) return null;
  const { through, fromOffset, review } = selection;
  const { bodyLanguage, documentPosition: end, subjectId } = through;
  const reviewRoute = routeOf(review.threadId);
  if (
    !bodyLanguage ||
    !end ||
    !hostedReadingSelectionShape(through) ||
    !hostedReadingPositionIsBounded({ blockId: end.blockId, offset: fromOffset }) ||
    fromOffset >= end.offset ||
    routeOf(subjectId) === null ||
    reviewRoute === null ||
    routeOf(review.postId) !== reviewRoute ||
    routeOf(review.revisionId) !== reviewRoute
  ) {
    return null;
  }

  const checkpoint = await reads.checkpoint(actor, subjectId, deadline);
  if (!coversPassage(checkpoint, through, end)) return null;

  const opening = await reads.opening(selection, context);
  if (!opening || !selectedOpening(opening.thread, selection)) return null;

  const current = await reads.checkpoint(actor, subjectId, deadline);
  if (!coversPassage(current, through, end)) return null;
  const post = selectedOpening(await opening.current(), selection);
  if (!post || hasSpoilerMark(post.body)) return null;
  const opinion = feedExcerpt(post);
  if (!opinion) return null;

  return {
    editionId: subjectId,
    publicationRevisionId: through.publicationRevisionId,
    chapterTitle: current.metadata.title,
    bodyLanguage,
    fromOffset,
    throughOffset: end.offset,
    opinion,
  };
}
