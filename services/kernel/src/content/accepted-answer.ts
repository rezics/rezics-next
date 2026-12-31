import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { GrantDeniedError } from '../access/contract/index.ts';
import { noEffect, principalCommandIdentity, runCommand, type CommandAuthorization } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessClient, Actor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { postContextPresentation } from './author-item-context.ts';
import type { RequestContext } from './model.ts';
import { allowsAnswer, answerPolicyAt } from './answer-policy.ts';
import { readPartition } from '../partition/partition.ts';
import {
  ContentNotFoundError,
  prepareDiscussionAnswerChange,
  readPost,
  readPostMetadata,
  readThread,
  snapshot,
  type ContentReadDependencies,
  type NativePostMetadata,
  type PostEntry,
  type RetainContentRead,
  type ThreadView,
} from './reads.ts';

type Answer = Readonly<{ postId: string; revisionId: string }>;
type Selection = Readonly<{ selectionId: string | null; answer: Answer | null }>;
type Change = Readonly<{ expectedSelectionId: string | null; answer: Answer | null }>;
type OpeningWitness = Readonly<{ revisionId: string; securityRevision: string }>;
type Prepared = Awaited<ReturnType<typeof prepareDiscussionAnswerChange>>;

export const ACCEPTED_ANSWER_ACTION = 'thread:accept_answer';

async function readSelection(
  client: AccessClient,
  route: number,
  threadId: string,
  placeId: string,
  options: Readonly<{ lock?: boolean; opening?: OpeningWitness }> = {},
): Promise<Selection> {
  const {
    rows: [row],
  } = await client.query<{
    selectionId: string | null;
    postId: string | null;
    revisionId: string | null;
  }>(
    `SELECT t.answer_selection_id AS "selectionId", t.accepted_answer_post_id AS "postId",
            t.accepted_answer_revision_id AS "revisionId"
     FROM content.thread t
     JOIN content.post opening ON (opening.route,opening.thread_id,opening.post_id)=(t.route,t.thread_id,t.first_post_id)
     WHERE t.route=$1 AND t.thread_id=$2 AND t.publication_place_id=$3 AND t.kind='discussion' AND t.availability='available'
       AND t.visibility IN ('published','protected')
       AND opening.availability='available' AND opening.visibility IN ('published','protected')
       AND ($4::uuid IS NULL OR opening.head_revision_id=$4)
       AND ($5::bigint IS NULL OR opening.security_revision=$5)
     ${options.lock ? 'FOR UPDATE OF t' : ''}`,
    [route, threadId, placeId, options.opening?.revisionId ?? null, options.opening?.securityRevision ?? null],
  );
  if (!row) throw new ContentNotFoundError();
  return {
    selectionId: row.selectionId,
    answer: row.postId && row.revisionId ? { postId: row.postId, revisionId: row.revisionId } : null,
  };
}

// The Thread and its publication policy can have different homes. Observe the policy
// before retaining a source, then recheck its home and revision at final disclosure.
async function prepareEligibility(dependencies: ContentReadDependencies, thread: ThreadView, deadline: number) {
  if (thread.comment) return null;
  const initial = await snapshot(dependencies, thread.boardId, { deadline }, (client) =>
    answerPolicyAt(client, thread),
  );
  if (!allowsAnswer(initial.value.mode, thread.question)) return null;
  return async (client: AccessClient) => {
    const home = await readPartition(client, initial.anchor.partition.partitionNo);
    if (
      !home ||
      home.node !== initial.anchor.partition.node ||
      home.epoch !== initial.anchor.epoch ||
      home.writeState !== 'active'
    )
      throw new ProblemError('partition_unavailable');
    const policy = await answerPolicyAt(client, thread);
    if (policy.revision !== initial.value.revision || !allowsAnswer(policy.mode, thread.question))
      throw new ProblemError('dependency_unavailable');
  };
}

/** Attach only an exact, still-selected and currently readable reply to an admitted thread page. */
export async function readAcceptedAnswerPreview(
  dependencies: ContentReadDependencies,
  thread: ThreadView,
  actor: Actor,
  deadline: number,
) {
  const opening = thread.firstPost;
  if (thread.kind !== 'discussion' || opening.availability !== 'available') return null;
  const { placeId } = thread;
  const eligible = await prepareEligibility(dependencies, thread, deadline);
  if (!eligible) return null;
  const context = { actor, deadline };
  const readCurrent = (client: AccessClient) => readSelection(client, thread.route, thread.id, placeId, { opening });
  const { value: selection } = await snapshot(dependencies, thread.id, context, readCurrent);
  const answer = selection.answer;
  if (!answer || answer.postId === opening.id) return null;

  let retain!: Parameters<RetainContentRead<PostEntry>>[0];
  const reply = await readPost(dependencies, thread.id, answer.postId, context, answer.revisionId, (current) => {
    retain = current;
  });
  if (reply.value?.availability !== 'available') return null;

  let selected = false;
  const final = await retain(async (client) => {
    await eligible(client);
    selected = (await readCurrent(client)).selectionId === selection.selectionId;
  });
  const post = final.value;
  if (
    !selected ||
    post?.availability !== 'available' ||
    post.id !== answer.postId ||
    post.revisionId !== answer.revisionId
  )
    return null;
  const contextText = postContextPresentation(post);
  return {
    value: { ...answer, excerpt: contextText && !contextText.spoiler ? contextText.excerpt : null },
    anchor: final.anchor,
  };
}

export async function readAcceptedAnswer(
  dependencies: ContentReadDependencies,
  threadId: string,
  actor: Actor,
  deadline: number,
) {
  const route = routeOf(threadId);
  if (route === null) throw new ContentNotFoundError();
  const context = { actor, deadline };
  let retainThread!: Parameters<RetainContentRead<ThreadView>>[0];
  const thread = await readThread(dependencies, threadId, context, (retain) => {
    retainThread = retain;
  });
  if (thread.value?.kind !== 'discussion' || thread.value.firstPost.availability !== 'available')
    throw new ContentNotFoundError();

  const { placeId } = thread.value;
  const eligible = await prepareEligibility(dependencies, thread.value, deadline);
  if (!eligible) throw new ContentNotFoundError();
  const opening = thread.value.firstPost;
  const writerOpening = { revisionId: opening.revisionId, securityRevision: opening.securityRevision };
  const readCurrent = (client: AccessClient) => readSelection(client, route, threadId, placeId, { opening });
  const { value: selected } = await snapshot(dependencies, threadId, context, readCurrent);
  const answer = selected.answer;
  let retainReply: Parameters<RetainContentRead<NativePostMetadata>>[0] | undefined;
  let visible = false;
  if (answer) {
    const post = await readPostMetadata(dependencies, threadId, answer.postId, context, answer.revisionId, (retain) => {
      retainReply = retain;
    }).catch((error: unknown) => {
      if (error instanceof ContentNotFoundError) return null;
      throw error;
    });
    visible = post?.value?.documentKind === 'reply';
  }

  const requireSameSelection = async (client: AccessClient) => {
    await eligible(client);
    const current = await readCurrent(client);
    if (
      current.selectionId !== selected.selectionId ||
      current.answer?.postId !== answer?.postId ||
      current.answer?.revisionId !== answer?.revisionId
    )
      throw new ProblemError('dependency_unavailable');
  };
  // Prepare outside the retained checkout. Advice belongs only to the snapshot
  // that discloses the final result, even when a visible reply becomes concealed.
  const withAdvice = async <T>(retain: Parameters<RetainContentRead<T>>[0]) => {
    const proof =
      actor.kind === 'account'
        ? await prepareDiscussionAnswerChange(dependencies, actor, placeId, threadId, null, deadline)
        : null;
    let canChange = false;
    const current = await retain(async (client) => {
      await requireSameSelection(client);
      if (proof) {
        if (!(await proof.readCurrent(client))) throw new ProblemError('dependency_unavailable');
        canChange = await proof.mayChange(client);
      }
    }).catch((error: unknown) => {
      if (error instanceof ContentNotFoundError) return null;
      throw error;
    });
    return current?.value ? { ...current, canChange } : null;
  };

  if (visible && retainReply) {
    const finalThread = await retainThread(requireSameSelection);
    if (finalThread.value?.firstPost.availability !== 'available') throw new ContentNotFoundError();
    const finalReply = await withAdvice<NativePostMetadata>(retainReply);
    if (finalReply?.value?.documentKind === 'reply')
      return {
        value: { ...selected, ...(finalReply.canChange ? { canChange: true as const, writerOpening } : {}) },
        anchor: finalReply.anchor,
      };
  }

  const current = await withAdvice<ThreadView>(retainThread);
  if (current?.value?.firstPost.availability !== 'available') throw new ContentNotFoundError();
  // Only a current writer may distinguish a concealed or withdrawn selection from an empty one.
  if (current.canChange)
    return {
      value: {
        selectionId: selected.selectionId,
        answer: null,
        canChange: true as const,
        writerOpening,
        ...(answer ? { canClear: true as const } : {}),
      },
      anchor: current.anchor,
    };
  return { value: { selectionId: null, answer: null }, anchor: current.anchor };
}

export async function setAcceptedAnswer(
  dependencies: ContentReadDependencies,
  threadId: string,
  actor: Actor,
  change: Change,
  context: RequestContext,
) {
  if (actor.kind !== 'account') throw new GrantDeniedError();
  const route = routeOf(threadId);
  const { answer, expectedSelectionId } = change;
  if (route === null || (answer && (routeOf(answer.postId) !== route || routeOf(answer.revisionId) !== route)))
    throw new ContentNotFoundError();
  if (expectedSelectionId !== null && routeOf(expectedSelectionId) !== route) throw new ProblemError('invalid_request');
  const { value: thread } = await readThread(dependencies, threadId, { actor, deadline: context.deadline });
  if (thread?.kind !== 'discussion' || thread.firstPost.availability !== 'available') throw new ContentNotFoundError();
  const { placeId } = thread;
  const eligible = await prepareEligibility(dependencies, thread, context.deadline);
  if (!eligible) throw new ContentNotFoundError();
  const identity = principalCommandIdentity(actor);
  const authorization: CommandAuthorization = {
    action: ACCEPTED_ANSWER_ACTION,
    resource: { route, id: threadId },
    denied: () => new GrantDeniedError(),
    prepare: (attempt) =>
      prepareDiscussionAnswerChange(dependencies, actor, placeId, threadId, answer, context.deadline, attempt),
    async authorize(tx, attempt, evidence) {
      const proof = evidence as Prepared;
      await eligible(tx);
      if (!(await proof.readCurrent(tx, attempt.time))) throw new ContentNotFoundError();
      if (!(await proof.mayChange(tx, attempt.time))) throw new GrantDeniedError();
      return 'execute';
    },
    async finalize(tx, attempt, evidence) {
      // Replays have already rechecked the topic and writer. A fresh selection
      // also needs current disclosure of this exact reply and revision.
      const proof = evidence as Prepared;
      if (answer && (!proof.replyCheck || !(await proof.replyCheck(tx, attempt.time))))
        throw new ContentNotFoundError();
    },
  };
  return runCommand<null>(
    dependencies.pool,
    {
      ...identity,
      partition: partitionOf(route),
      deadline: context.deadline,
      clock: dependencies.clock,
      authorization,
      receipt: {
        kind: 'content.thread.accepted_answer.set',
        key: context.idempotencyKey,
        digest: createHash('sha256')
          .update(canonicalize([identity, threadId, expectedSelectionId, answer])!)
          .digest(),
      },
    },
    async (tx) => {
      const current = await readSelection(tx, route, threadId, placeId, { lock: true });
      if (current.selectionId !== expectedSelectionId) throw new ProblemError('precondition_failed');
      if (current.answer?.postId === answer?.postId && current.answer?.revisionId === answer?.revisionId)
        return noEffect(null);
      const selectionId = newId(route);
      const result = await tx.query(
        `UPDATE content.thread SET answer_selection_id=$3, accepted_answer_post_id=$4, accepted_answer_revision_id=$5
         WHERE route=$1 AND thread_id=$2 AND publication_place_id=$6 AND kind='discussion'`,
        [route, threadId, selectionId, answer?.postId ?? null, answer?.revisionId ?? null, placeId],
      );
      if (result.rowCount !== 1) throw new ContentNotFoundError();
      return {
        value: null,
        events: [
          {
            type: 'com.rezics.content.thread.accepted-answer.changed.v1',
            subject: threadId,
            data: { actorId: actor.accountId, selectionId },
          },
        ],
      };
    },
  );
}
