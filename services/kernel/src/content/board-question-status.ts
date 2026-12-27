import { nativeSourceQuery } from '../database/native-source-query.ts';
import { allowsAnswer } from './answer-policy.ts';
import sourceQuery from './answer-source.sql';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import type { AnchoredPosition, ReadContext } from './model.ts';
import {
  readPostMetadata,
  snapshot,
  type ContentReadDependencies,
  type NativePostMetadata,
  type RetainContentRead,
} from './reads.ts';

export type BoardAnswer = Readonly<{ postId: string; revisionId: string }>;

type RetainedPost = Parameters<RetainContentRead<NativePostMetadata>>[0];
type ManagedOpening = {
  opening: Pick<NativePostMetadata, 'id' | 'threadId' | 'revisionId'>;
  anchor: AnchoredPosition;
};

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
export async function readBoardAnswer(
  dependencies: ContentReadDependencies,
  boardId: string,
  threadId: string,
  context: ReadContext,
  answerMode: string,
  managed?: ManagedOpening,
): Promise<{
  status: 'answered' | 'no-accepted-answer' | undefined;
  answer?: BoardAnswer;
  anchor?: AnchoredPosition;
}> {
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

  async function finish(retainReply?: RetainedPost) {
    const finalOpening = await retainOpening(requireSameSelection);
    requireSameSourcePosition(source.anchor, finalOpening.anchor);
    if (!visiblePost(finalOpening.value, 'opening')) return { status: undefined, anchor: finalOpening.anchor };
    if (
      managed &&
      (finalOpening.value.id !== managed.opening.id || finalOpening.value.revisionId !== managed.opening.revisionId)
    )
      throw new ProblemError('dependency_unavailable', { detail: 'The classified opening changed during disclosure' });
    if (!retainReply) return { status: 'no-accepted-answer' as const, anchor: finalOpening.anchor };
    const finalReply = await retainReply(requireSameSelection);
    requireSameSourcePosition(source.anchor, finalReply.anchor);
    if (!visiblePost(finalReply.value, 'reply'))
      throw new ProblemError('dependency_unavailable', { detail: 'The reply changed during status disclosure' });
    const { id: postId, revisionId } = finalReply.value;
    if (postId !== answerPostId || revisionId !== answerRevisionId)
      throw new ProblemError('dependency_unavailable', { detail: 'The accepted version changed during disclosure' });
    return { status: 'answered' as const, anchor: finalReply.anchor, answer: { postId, revisionId } };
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
    if (visiblePost(answer.value, 'reply')) return finish(retainAnswer);
  }
  return finish();
}

/** A managed list needs only the selection. Never enumerate replies to distinguish two kinds of absence. */
export async function readManagedAnswerStatus(
  dependencies: ContentReadDependencies,
  boardId: string,
  { opening, anchor }: ManagedOpening,
  viewer: ReadContext,
  answerMode: string,
) {
  const observed = await readBoardAnswer(dependencies, boardId, opening.threadId, viewer, answerMode, {
    opening,
    anchor,
  });
  return observed.status === 'answered' ? 'accepted' : observed.status;
}
