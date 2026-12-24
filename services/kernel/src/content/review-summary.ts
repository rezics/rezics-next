import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { GrantDeniedError } from '../access/contract/index.ts';
import { noEffect, principalCommandIdentity, runCommand, type CommandAuthorization } from '../command/command.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import type { AccessClient, Actor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { accessCheck, accessCommandAuthorization } from './access-port.ts';
import type { AnchoredPosition, ReadContext, RequestContext } from './model.ts';
import readContainingThread from './read-containing-post-thread.sql';
import readSelection from './read-review-summary.sql';
import { ContentNotFoundError, readPostMetadata, snapshot, type ContentReadDependencies } from './reads.ts';
import setSelection from './set-review-summary.sql';
import { prepareSubjectThreadContext } from './subject-threads-context.ts';

type Target = { subjectId: string; placeId: string };
type Change = { expectedSelectionId: string | null; article: { postId: string; revisionId: string } | null };
const action = 'moderation:takedown';

function key({ subjectId, placeId }: Target) {
  const route = routeOf(placeId);
  if (route === null || routeOf(subjectId) === null) throw new ContentNotFoundError();
  return { route, place_id: placeId, subject_id: subjectId };
}

// A selection never grants access. Both the reader and the public must see the same current
// publication. Every observation includes the Post's own Subject references and immutable place.
async function currentArticle(deps: ContentReadDependencies, target: Target, postId: string, context: ReadContext) {
  const route = routeOf(postId);
  if (route === null) return null;
  try {
    const { value: thread } = await snapshot(deps, postId, context, (client) =>
      nativeSourceQuery(client, readContainingThread, { route, id: postId }),
    );
    if (!thread) return null;
    const observe = (reader: ReadContext) =>
      readPostMetadata(deps, thread.thread_id, postId, reader, undefined, undefined, target);
    const guest = await observe({ actor: { kind: 'anonymous' }, deadline: context.deadline });
    if (guest.value?.visibility !== 'published' || guest.value.id !== postId) return null;
    const reader = context.actor.kind === 'anonymous' ? guest : await observe(context);
    if (
      reader.value?.visibility !== 'published' ||
      reader.value.id !== postId ||
      reader.value.revisionId !== guest.value.revisionId
    )
      return null;
    return { article: { postId, revisionId: reader.value.revisionId }, anchor: reader.anchor };
  } catch (error) {
    if (error instanceof ContentNotFoundError) return null;
    throw error;
  }
}

async function unchanged(client: AccessClient, source: AnchoredPosition) {
  const home = await readPartition(client, source.partition.partitionNo);
  return home && home.writeState !== 'moved' && home.epoch === source.epoch && home.position === source.position;
}

export async function readReviewSummary(
  deps: ContentReadDependencies,
  target: Target,
  context: ReadContext,
  previewPostId?: string,
) {
  const { placeId, subjectId } = target;
  const input = key(target);
  const scope = await prepareSubjectThreadContext(deps, subjectId, placeId, 'review', context);
  const manage =
    context.actor.kind === 'account'
      ? await accessCheck(
          deps.access,
          context.actor,
          action,
          { route: input.route, id: placeId },
          { pool: deps.pool, deadline: context.deadline },
        )
      : undefined;
  const selection = (client: AccessClient) => nativeSourceQuery(client, readSelection, input);
  const { value: before } = await snapshot(deps, placeId, context, async (client) => {
    if (previewPostId && !(await manage?.(client))) throw new GrantDeniedError();
    return selection(client);
  });
  const postId = previewPostId ?? before?.post_id;
  const source = postId ? await currentArticle(deps, target, postId, context) : null;
  await scope.finish();
  return snapshot(deps, placeId, context, async (client) => {
    const current = await selection(client);
    const canChange = await manage?.(client);
    if (previewPostId && !canChange) throw new GrantDeniedError();
    if (before?.selection_id !== current?.selection_id || (source && !(await unchanged(client, source.anchor))))
      throw new ProblemError('dependency_unavailable');
    return {
      subjectId,
      placeId,
      article: source?.article ?? null,
      ...(canChange
        ? { management: { selectionId: current?.selection_id ?? null, canClear: !!current?.post_id } }
        : {}),
    };
  });
}

export async function setReviewSummary(
  deps: ContentReadDependencies,
  target: Target,
  actor: Actor,
  change: Change,
  context: RequestContext,
  assertPolicyCurrent: () => Promise<void>,
) {
  if (actor.kind !== 'account') throw new GrantDeniedError();
  const { placeId, subjectId } = target;
  const input = key(target);
  const { article, expectedSelectionId } = change;
  if (expectedSelectionId && routeOf(expectedSelectionId) !== input.route) throw new ProblemError('invalid_request');
  const reader = { actor, deadline: context.deadline };
  const identity = principalCommandIdentity(actor);
  const moderator = await accessCommandAuthorization(
    deps.access,
    actor,
    action,
    { route: input.route, id: placeId },
    { pool: deps.pool, deadline: context.deadline },
    () => new GrantDeniedError(),
  );
  let source: Awaited<ReturnType<typeof currentArticle>>;
  const authorization: CommandAuthorization = {
    ...moderator,
    async prepare(attempt) {
      await assertPolicyCurrent();
      const proof = await moderator.prepare!(attempt);
      const scope = await prepareSubjectThreadContext(deps, subjectId, placeId, 'review', reader);
      source = article ? await currentArticle(deps, target, article.postId, reader) : null;
      await scope.finish();
      return proof;
    },
  };
  return runCommand<null>(
    deps.pool,
    {
      ...identity,
      partition: partitionOf(input.route),
      clock: deps.clock,
      deadline: context.deadline,
      authorization,
      receipt: {
        kind: 'content.subject.review-summary.set',
        key: context.idempotencyKey,
        digest: createHash('sha256')
          .update(canonicalize([identity, target, change])!)
          .digest(),
      },
    },
    async (tx) => {
      // Compare the preview only on first execution. A successful receipt survives a later source edit.
      if (
        article &&
        (!source || article.revisionId !== source.article.revisionId || !(await unchanged(tx, source.anchor)))
      )
        throw new ProblemError('precondition_failed');
      const previous = await nativeSourceQuery(tx, readSelection, input);
      if ((previous?.selection_id ?? null) !== expectedSelectionId) throw new ProblemError('precondition_failed');
      const post_id = article?.postId ?? null;
      if ((previous?.post_id ?? null) === post_id) return noEffect(null);
      const values = { ...input, selection_id: newId(input.route), post_id, expected: expectedSelectionId };
      const result = await tx.query(setSelection.sql, nativeQueryValues(setSelection, values));
      if (result.rowCount !== 1) throw new ProblemError('precondition_failed');
      return {
        value: null,
        events: [
          {
            type: 'com.rezics.content.subject.review-summary.changed.v1',
            subject: placeId,
            data: { subjectId, actorId: actor.accountId },
          },
        ],
      };
    },
  );
}
