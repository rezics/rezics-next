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

type QuestionSource = {
  openingPostId: string;
  selectionId: string | null;
  answerPostId: string | null;
  answerRevisionId: string | null;
};
type ReplyKey = {
  createdAt: string;
  postId: string;
  headRevisionId: string | null;
  availability: string;
  visibility: string;
};
type RetainedPost = Parameters<RetainContentRead<NativePostMetadata>>[0];
type ManagedOpening = {
  opening: Pick<NativePostMetadata, 'id' | 'threadId' | 'revisionId'>;
  anchor: AnchoredPosition;
  protectedRealm: boolean;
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

async function readQuestionSource(client: AccessClient, route: number, boardId: string, threadId: string) {
  const result = await client.query<QuestionSource>(
    `SELECT first_post_id AS "openingPostId", answer_selection_id AS "selectionId",
            accepted_answer_post_id AS "answerPostId", accepted_answer_revision_id AS "answerRevisionId"
     FROM content.thread
     WHERE route=$1 AND thread_id=$2 AND board_id=$3 AND kind='discussion'
       AND availability='available' AND visibility='published' AND first_post_id IS NOT NULL`,
    [route, threadId, boardId],
  );
  return result.rows[0];
}

function publishedPost(post: NativePostMetadata | null, kind: 'opening' | 'reply'): post is NativePostMetadata {
  return post?.kind === 'discussion' && post.documentKind === kind && post.visibility === 'published';
}

function readReplyKeys(
  client: AccessClient,
  route: number,
  threadId: string,
  openingPostId: string,
  after: Pick<ReplyKey, 'createdAt' | 'postId'>,
) {
  return client.query<ReplyKey>(
    `SELECT post_id AS "postId", head_revision_id AS "headRevisionId", availability, visibility,
            to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "createdAt"
     FROM content.post
     WHERE route=$1 AND thread_id=$2 AND post_id<>$3
       AND (created_at, post_id) > ($4::timestamptz, $5::uuid)
     ORDER BY created_at, post_id
     LIMIT $6`,
    [route, threadId, openingPostId, after.createdAt, after.postId, replyPageSize],
  );
}

/** In a protected Realm, prove the published opening and exact selection as the admitted visitor. */
async function observeAnswer(
  dependencies: ContentReadDependencies,
  boardId: string,
  threadId: string,
  deadline: number,
  managed?: ManagedOpening & { viewer: ReadContext },
) {
  const route = routeOf(threadId);
  if (route === null) return { status: undefined };
  const context: ReadContext = managed?.protectedRealm ? managed.viewer : { actor: { kind: 'anonymous' }, deadline };
  const readSource = (client: AccessClient) => readQuestionSource(client, route, boardId, threadId);
  const source = await snapshot(dependencies, threadId, context, readSource);
  requireSameSourcePosition(source.anchor, managed?.anchor);
  if (!source.value) return { status: undefined, anchor: source.anchor };
  const { openingPostId, selectionId, answerPostId, answerRevisionId } = source.value;
  const requireSameSelection = async (client: AccessClient) => {
    const current = await readSource(client);
    if (
      current?.openingPostId !== openingPostId ||
      current.selectionId !== selectionId ||
      current.answerPostId !== answerPostId ||
      current.answerRevisionId !== answerRevisionId
    )
      throw new ProblemError('dependency_unavailable', { detail: 'The selection changed during status disclosure' });
  };
  let retainOpening!: RetainedPost;
  const opening = await readPostMetadata(dependencies, threadId, openingPostId, context, undefined, (retain) => {
    retainOpening = retain;
  });
  requireSameSourcePosition(source.anchor, opening.anchor);
  if (!publishedPost(opening.value, 'opening')) return { status: undefined, anchor: opening.anchor };

  async function finish<S extends BoardQuestionStatus | 'no-accepted-answer'>(status: S, ...replies: RetainedPost[]) {
    const finalOpening = await retainOpening(requireSameSelection);
    requireSameSourcePosition(source.anchor, finalOpening.anchor);
    if (!publishedPost(finalOpening.value, 'opening')) return { status: undefined, anchor: finalOpening.anchor };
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
      if (!publishedPost(finalReply.value, 'reply'))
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
  if (answerPostId && answerRevisionId && answerPostId !== openingPostId) {
    // A public reply may still be denied to this account. Never use an account grant to substitute for public access.
    const readers =
      managed && !managed.protectedRealm && managed.viewer.actor.kind === 'account'
        ? [context, managed.viewer]
        : [context];
    const replies: RetainedPost[] = [];
    for (const reader of readers) {
      let retainAnswer!: RetainedPost;
      const answer = await readPostMetadata(
        dependencies,
        threadId,
        answerPostId,
        reader,
        answerRevisionId,
        (retain) => {
          retainAnswer = retain;
        },
      );
      requireSameSourcePosition(source.anchor, answer.anchor);
      if (!publishedPost(answer.value, 'reply')) break;
      replies.push(retainAnswer);
    }
    if (replies.length === readers.length) return finish('answered', ...replies);
  }
  return { status: 'pending' as const, context, route, openingPostId, anchor: source.anchor, finish };
}

/** A managed list needs only the selection. Never enumerate replies to distinguish two kinds of absence. */
export async function readManagedAnswerStatus(
  dependencies: ContentReadDependencies,
  boardId: string,
  { opening, anchor, protectedRealm }: ManagedOpening,
  viewer: ReadContext,
) {
  const observed = await observeAnswer(dependencies, boardId, opening.threadId, viewer.deadline, {
    opening,
    anchor,
    viewer,
    protectedRealm,
  });
  if (observed.status === 'pending') return (await observed.finish('no-accepted-answer')).status;
  return observed.status === 'answered' ? 'accepted' : undefined;
}

/** Only the Board distinguishes a public reply without acceptance from no public replies. */
export async function readBoardQuestionStatus(
  dependencies: ContentReadDependencies,
  boardId: string,
  threadId: string,
  deadline: number,
): Promise<{ status: BoardQuestionStatus | undefined; answer?: BoardAnswer; anchor?: AnchoredPosition }> {
  const observed = await observeAnswer(dependencies, boardId, threadId, deadline);
  if (observed.status !== 'pending') return observed;
  const { route, context, openingPostId, anchor, finish } = observed;

  // All source pages and proof reads must see the same current thread-home position.
  // This lets an exhausted prefix prove absence without retaining every examined reply.
  let after = firstReplyKey;
  for (;;) {
    const page = await snapshot(dependencies, threadId, context, (client) =>
      readReplyKeys(client, route, threadId, openingPostId, after),
    );
    requireSameSourcePosition(anchor, page.anchor);
    for (const candidate of page.value.rows) {
      if (!candidate.headRevisionId || candidate.availability !== 'available' || candidate.visibility !== 'published')
        continue;
      let retainReply!: RetainedPost;
      const reply = await readThreadReplyMetadata(dependencies, threadId, candidate.postId, context, (retain) => {
        retainReply = retain;
      });
      requireSameSourcePosition(anchor, reply.anchor);
      if (publishedPost(reply.value, 'reply') && reply.value.revisionId === candidate.headRevisionId)
        return finish('unaccepted', retainReply);
    }
    if (page.value.rows.length < replyPageSize) return finish('no-public-replies');
    after = page.value.rows.at(-1)!;
  }
}
