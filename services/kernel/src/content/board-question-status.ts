import { nativeSourceQuery } from '../database/native-source-query.ts';
import { allowsAnswer } from './answer-policy.ts';
import sourceQuery from './answer-source.sql';
import replyKeys from './answer-reply-keys.sql';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import type { AnchoredPosition, ReadContext } from './model.ts';
import {
  readPostMetadata,
  readThreadReplyMetadata,
  snapshot,
  type ContentReadDependencies,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';

export type BoardQuestionStatus = 'no-public-replies' | 'unaccepted' | 'answered';
export type BoardAnswer = Readonly<{ postId: string; revisionId: string }>;

export type ReplyFrontier = Readonly<{ createdAt: string; postId: string; epoch: number; position: string }>;
type RetainedPost = Parameters<RetainContentRead<NativePostMetadata>>[0];
type ManagedOpening = {
  opening: Pick<NativePostMetadata, 'id' | 'threadId' | 'revisionId'>;
  anchor: AnchoredPosition;
};

const replyPageSize = 24;
const firstReplyKey = { createdAt: '-infinity', postId: '00000000-0000-0000-0000-000000000000' };

function requireSameSourcePosition(selected: AnchoredPosition, current = selected): void {
  if (
    selected.partition.writeState !== 'active' ||
    current.partition.writeState !== 'active' ||
    selected.partition.partitionNo !== current.partition.partitionNo ||
    selected.partition.node !== current.partition.node ||
    selected.epoch !== current.epoch ||
    selected.position !== current.position
  )
    throw new ProblemError('dependency_unavailable', { detail: 'The question changed during status disclosure' });
}

function visiblePost(post: NativePostMetadata | null, kind: 'opening' | 'reply'): post is NativePostMetadata {
  return (
    post?.kind === 'discussion' &&
    post.documentKind === kind &&
    (post.visibility === 'published' || post.visibility === 'protected')
  );
}

/** Use the admitted visitor for every witness, including selected historical revisions. */
async function observeAnswer(
  dependencies: ContentReadDependencies,
  boardId: string,
  threadId: string,
  context: ReadContext,
  answerMode: string,
  managed?: ManagedOpening,
) {
  const route = routeOf(threadId);
  if (route === null) return { status: undefined };
  const readSource = (client: AccessClient) =>
    nativeSourceQuery(client, sourceQuery, { route, board_id: boardId, thread_id: threadId });
  const source = await snapshot(dependencies, threadId, context, readSource);
  requireSameSourcePosition(source.anchor, managed?.anchor);
  if (!source.value?.first_post_id) return { status: undefined, anchor: source.anchor };
  const {
    first_post_id: openingPostId,
    answer_selection_id: selectionId,
    accepted_answer_post_id: answerPostId,
    accepted_answer_revision_id: answerRevisionId,
  } = source.value;
  const requireSameSelection = async (client: AccessClient) => {
    const current = await readSource(client);
    if (
      current?.first_post_id !== openingPostId ||
      current.answer_selection_id !== selectionId ||
      current.accepted_answer_post_id !== answerPostId ||
      current.accepted_answer_revision_id !== answerRevisionId
    )
      throw new ProblemError('dependency_unavailable', { detail: 'The selection changed during status disclosure' });
  };
  let retainOpening!: RetainedPost;
  const opening = await readPostMetadata(dependencies, threadId, openingPostId, context, undefined, (retain) => {
    retainOpening = retain;
  });
  requireSameSourcePosition(source.anchor, opening.anchor);
  if (!visiblePost(opening.value, 'opening')) return { status: undefined, anchor: opening.anchor };

  async function finish<S extends BoardQuestionStatus | 'no-accepted-answer'>(status: S, ...replies: RetainedPost[]) {
    const finalOpening = await retainOpening(requireSameSelection);
    requireSameSourcePosition(source.anchor, finalOpening.anchor);
    if (!visiblePost(finalOpening.value, 'opening')) return { status: undefined, anchor: finalOpening.anchor };
    if (
      managed &&
      (finalOpening.value.id !== managed.opening.id || finalOpening.value.revisionId !== managed.opening.revisionId)
    )
      throw new ProblemError('dependency_unavailable', { detail: 'The classified opening changed during disclosure' });
    let anchor = finalOpening.anchor;
    let answer: BoardAnswer | undefined;
    for (const retainReply of replies) {
      const finalReply = await retainReply(requireSameSelection);
      requireSameSourcePosition(source.anchor, finalReply.anchor);
      anchor = finalReply.anchor;
      if (!visiblePost(finalReply.value, 'reply'))
        throw new ProblemError('dependency_unavailable', { detail: 'The reply changed during status disclosure' });
      const { id: postId, revisionId } = finalReply.value;
      if (status === 'answered') {
        if (postId !== answerPostId || revisionId !== answerRevisionId)
          throw new ProblemError('dependency_unavailable', {
            detail: 'The accepted version changed during disclosure',
          });
        answer = { postId, revisionId };
      }
    }
    return { status, anchor, ...(answer ? { answer } : {}) };
  }

  // A selected historical revision can remain public after the reply's head changes.
  if (
    allowsAnswer(answerMode, source.value.question) &&
    answerPostId &&
    answerRevisionId &&
    answerPostId !== openingPostId
  ) {
    let retainAnswer!: RetainedPost;
    const answer = await readPostMetadata(dependencies, threadId, answerPostId, context, answerRevisionId, (retain) => {
      retainAnswer = retain;
    });
    requireSameSourcePosition(source.anchor, answer.anchor);
    if (visiblePost(answer.value, 'reply')) return finish('answered', retainAnswer);
  }
  return { status: 'pending' as const, context, route, openingPostId, anchor: source.anchor, finish };
}

/** A managed list needs only the selection. Never enumerate replies to distinguish two kinds of absence. */
export async function readManagedAnswerStatus(
  dependencies: ContentReadDependencies,
  boardId: string,
  { opening, anchor }: ManagedOpening,
  viewer: ReadContext,
  answerMode: string,
) {
  const observed = await observeAnswer(dependencies, boardId, opening.threadId, viewer, answerMode, {
    opening,
    anchor,
  });
  if (observed.status === 'pending') return (await observed.finish('no-accepted-answer')).status;
  return observed.status === 'answered' ? 'accepted' : undefined;
}

// An accepted-only filter never probes unrelated replies. Other filters can resume
// on the same Thread. Bind the skipped prefix to its source position across requests.
export async function readBoardQuestionStatus(
  dependencies: ContentReadDependencies,
  boardId: string,
  threadId: string,
  context: ReadContext,
  answerMode: string,
  acceptedOnly = false,
  after?: ReplyFrontier,
  /** An independently confirmed visible activity observation for the same Thread and viewer. */
  visibleReply?: boolean,
): Promise<{
  status: BoardQuestionStatus | undefined;
  answer?: BoardAnswer;
  anchor?: AnchoredPosition;
  resume?: ReplyFrontier;
}> {
  const observed = await observeAnswer(dependencies, boardId, threadId, context, answerMode);
  if (observed.status !== 'pending') return observed;
  const { route, openingPostId, anchor, finish } = observed;
  if (acceptedOnly) return { status: undefined, anchor };
  if (visibleReply !== undefined) return finish(visibleReply ? 'unaccepted' : 'no-public-replies');
  if (after && (after.epoch !== anchor.epoch || after.position !== String(anchor.position)))
    throw new ProblemError('invalid_cursor');
  const key = after ?? firstReplyKey;
  const page = await snapshot(dependencies, threadId, context, (client) =>
    nativeSourceQuery(client, replyKeys, {
      route,
      thread_id: threadId,
      opening_id: openingPostId,
      created_at: key.createdAt,
      post_id: key.postId,
      limit: replyPageSize + 1,
    }),
  );
  requireSameSourcePosition(anchor, page.anchor);
  for (const candidate of page.value.slice(0, replyPageSize)) {
    if (
      !candidate.head_revision_id ||
      candidate.availability !== 'available' ||
      (candidate.visibility !== 'published' && candidate.visibility !== 'protected')
    )
      continue;
    let retainReply!: RetainedPost;
    const reply = await readThreadReplyMetadata(dependencies, threadId, candidate.post_id, context, (retain) => {
      retainReply = retain;
    });
    requireSameSourcePosition(anchor, reply.anchor);
    if (visiblePost(reply.value, 'reply') && reply.value.revisionId === candidate.head_revision_id)
      return finish('unaccepted', retainReply);
  }
  if (page.value.length <= replyPageSize) return finish('no-public-replies');
  const last = page.value[replyPageSize - 1]!;
  return {
    status: undefined,
    anchor,
    resume: {
      createdAt: last.created_at!,
      postId: last.post_id,
      epoch: anchor.epoch,
      position: String(anchor.position),
    },
  };
}
