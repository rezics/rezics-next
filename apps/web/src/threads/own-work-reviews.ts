import type { KernelClient } from '@rezics/client';
import { STANDARD_QUESTION_ID } from './review-vote';

/** The admitted author and original work are fixed. Only a confirmed reading can identify a review. */
export async function ownWorkReviews(
  client: KernelClient,
  authorization: string,
  author: string,
  subjectId: string,
  signal: AbortSignal,
  selection: { placeId?: string; questionId?: string; cursor?: string },
) {
  const result = await client.accounts({ accountId: author }).threads.get({
    query: {
      kind: 'review',
      reviewSubjectId: subjectId,
      ...(selection.placeId ? { reviewPlaceId: selection.placeId } : {}),
      limit: selection.placeId ? '1' : '10',
      ...(selection.cursor ? { cursor: selection.cursor } : {}),
    },
    headers: { authorization },
    fetch: { cache: 'no-store', signal },
  });
  if (result.error || !result.data) throw new Error('Reviews unavailable');
  const rows = result.data.threads.flatMap((thread) => {
    const post = thread.firstPost;
    if (
      thread.kind !== 'review' ||
      thread.authorId !== author ||
      thread.availability !== 'available' ||
      thread.subjectIds.length !== 1 ||
      thread.subjectIds[0] !== subjectId ||
      (selection.placeId && thread.placeId !== selection.placeId) ||
      post.availability !== 'available' ||
      post.authorId !== author ||
      post.threadId !== thread.id ||
      post.subjectIds.length !== 1 ||
      post.subjectIds[0] !== subjectId
    )
      return [];
    const citations = post.voteCitations ?? (post.voteCitation ? [post.voteCitation] : []);
    const citation = citations.find((vote) => vote.questionId === (selection.questionId ?? STANDARD_QUESTION_ID));
    if (selection.questionId && !citation) return [];
    return [{ id: thread.id, title: thread.title, placeId: thread.placeId, ...(citation ? { citation } : {}) }];
  });
  return { rows, next: result.data.next };
}

export type OwnWorkReview = Awaited<ReturnType<typeof ownWorkReviews>>['rows'][number];
