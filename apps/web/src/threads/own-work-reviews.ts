import type { KernelClient } from '@rezics/client';
import { STANDARD_QUESTION_ID } from './review-vote';
import { readQuestionPoint } from '../features/pages/home-feed-questions';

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
    const selected = selection.questionId ? citations.filter((vote) => vote.questionId === selection.questionId) : citations;
    if (selection.questionId && !selected.length) return [];
    return [{ id: thread.id, title: thread.title, placeId: thread.placeId, citations: selected }];
  });

  // One review's worth of label lookups per page, shared across places. The question's current scale
  // cannot reconstruct a publication. Keep every admitted citation even when its label is unavailable.
  const labels = new Map<string, string>();
  const ids = new Set(rows.flatMap(({ citations }) => citations.map(({ questionId }) => questionId)));
  ids.delete(STANDARD_QUESTION_ID);
  await Promise.all(
    [...ids].slice(0, 5).map(async (id) => {
      const point = await readQuestionPoint(client, id, authorization, signal).catch(() => undefined);
      if (point?.status === 'ready' && point.question.id === id) labels.set(id, point.question.label);
    }),
  );
  signal.throwIfAborted();
  return {
    rows: rows.map((row) => ({
      ...row,
      citations: row.citations.map((vote) => ({ ...vote, currentLabel: labels.get(vote.questionId) ?? null })),
    })),
    next: result.data.next,
  };
}

export type OwnWorkReview = Awaited<ReturnType<typeof ownWorkReviews>>['rows'][number];
