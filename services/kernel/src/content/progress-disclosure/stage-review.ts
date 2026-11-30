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
import {
  ContentNotFoundError,
  readThread,
  type ContentReadDependencies,
  type RetainContentRead,
  type ThreadView,
} from '../reads.ts';

/** Retained Content association between one review opening revision and its exact Hosted Edition passage. */
export type StageReviewSelection = Readonly<{
  through: HostedReadingSelection;
  fromOffset: number;
  review: Readonly<{ threadId: string; postId: string; revisionId: string }>;
}>;

/** The Library owner supplies its current self-only Hosted reading metadata read. */
type ReadCheckpoint = (actor: AccountActor, subjectId: string, deadline: number) => Promise<HostedReadingMetadataView>;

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
    thread.subjectIds.length !== 1 ||
    thread.subjectIds[0] !== selection.through.subjectId
  ) {
    return null;
  }
  const post = thread.firstPost;
  return post.availability === 'available' &&
    post.threadId === thread.id &&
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

/** Call after selecting an owner-retained range. The range is never inferred from an ordinary review. */
export async function readStageReviewPreview(
  dependencies: ContentReadDependencies,
  readCheckpoint: ReadCheckpoint,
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

  try {
    const checkpoint = await readCheckpoint(actor, subjectId, deadline);
    if (!coversPassage(checkpoint, through, end)) return null;

    let finish!: Parameters<RetainContentRead<ThreadView>>[0];
    const initial = await readThread(dependencies, review.threadId, context, (current) => {
      finish = current;
    });
    if (!selectedOpening(initial.value, selection) || !finish) return null;

    const current = await readCheckpoint(actor, subjectId, deadline);
    if (!coversPassage(current, through, end)) return null;
    const post = selectedOpening((await finish()).value, selection);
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
  } catch (error) {
    if (error instanceof ContentNotFoundError) return null;
    throw error;
  }
}
