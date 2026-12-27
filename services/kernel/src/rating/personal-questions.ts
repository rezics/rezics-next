import type { Pool } from 'pg';
import { authoritativeTimeValue, commandAttemptDeadline } from '../command/command.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { partitionReadClient } from '../database/read-snapshot.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartition } from '../partition/partition.ts';
import type { Access, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor, type CursorBinding } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import { ratingCapabilities } from './adapters/ambient.ts';
import { ratingVoteSemantic } from './adapters/vote-semantic.ts';
import type { RatingCapabilityOptions } from './contract/capabilities.ts';
import { createLibraryCommandRunner, LibraryNotFoundError, withReadTransaction } from './dependencies.ts';
import { currentAccount, ownerOf } from './own-votes-page.ts';
import { VOTE_SCOPE, VoteInvalidError, VoteReviewStaleError } from './own-votes-review.ts';
import { boundedText, QuestionDefinitionInvalidError } from './question-authoring.ts';
import { requireRatingTarget } from './question-target.ts';
import { IdentityRatingAdmissionPendingError } from './vote-admission.ts';
import createQuestion from './personal-question-create.sql';
import selectQuestions from './personal-question-page.sql';
import lockQuestion from './personal-question-lock.sql';
import setAnswer from './personal-answer-set.sql';

type Dependencies = RatingCapabilityOptions & { pool: Pool; access: Access; tokens: KeyRing };
type Context = { key: string; deadline: number };
type Answer = { targetId: string; questionId: string; units: number | null; expectedRevision: number | null };
const first = '00000000-0000-0000-0000-000000000000';
const last = 'ffffffff-ffff-ffff-ffff-ffffffffffff';

function changed(voterId: string) {
  return [{ type: 'com.rezics.rating.personal.changed.v1', subject: voterId, data: { voterId } }];
}

/** No public question lookup, population action or audience choice participates in this account operation. */
export function personalQuestions(deps: Dependencies) {
  const capabilities = ratingCapabilities(deps);
  const runner = createLibraryCommandRunner({
    pool: deps.pool,
    clock: capabilities.clock,
    ...(capabilities.command && { command: capabilities.command }),
  });
  async function resolve(actor: Actor, id: string, deadline: number) {
    if (routeOf(id) === null) throw new LibraryNotFoundError();
    const target = await ratingVoteSemantic().resolve(deps, actor, id, deadline);
    if (!target) throw new LibraryNotFoundError();
    return target.subjectId;
  }

  return {
    async create(actor: Actor, input: { label: string; meaning: string }, { key, deadline }: Context) {
      const { accountId } = ownerOf(actor);
      const { label, meaning } = input;
      if (!boundedText(label, 200)) throw new QuestionDefinitionInvalidError('label');
      if (!boundedText(meaning, 2000)) throw new QuestionDefinitionInvalidError('meaning');
      return runner.ownAccount<{ id: string }>(
        actor,
        {
          action: VOTE_SCOPE,
          kind: 'rating.personal.create',
          requestKey: key,
          deadline,
          input: { label, meaning },
        },
        async (tx) => {
          const id = capabilities.id(routeOf(accountId)!);
          await createQuestion.run(tx, { id, owner_id: accountId, label, meaning });
          // Receipts carry the assigned identity only. A retry cannot restore erased wording.
          return { value: { id }, events: changed(accountId) };
        },
      );
    },

    async page(
      actor: Actor,
      { targetId, questionId, cursor }: { targetId: string; questionId?: string; cursor?: string },
      deadline: number,
    ) {
      const owner = ownerOf(actor);
      const { accountId, clientId, requestedBy, authnEpoch } = owner;
      const route = routeOf(accountId)!;
      const home = partitionOf(route);
      if (questionId !== undefined && cursor !== undefined) throw new ProblemError('invalid_request');
      const binding: CursorBinding = {
        operation: 'rating.personal-questions',
        parameters: {
          accountId,
          targetId,
          clientId,
          delegator: requestedBy ?? null,
          authnEpoch,
          scopes: JSON.stringify([...new Set(owner.scopes)].sort()),
        },
      };
      const terminal = await resolve(owner, targetId, deadline);
      return withReadTransaction(
        deps.pool,
        async (client) => {
          await partitionReadClient(client, home);
          await currentAccount(client, owner);
          const state = await readPartition(client, home);
          if (!state) throw new ProblemError('partition_unavailable');
          const now = capabilities.clock().getTime();
          let after = first;
          if (cursor !== undefined) {
            const decoded = decodeCursor(deps.tokens, binding, cursor, now);
            if (
              !decoded.ok ||
              decoded.epoch !== state.epoch ||
              decoded.after.length !== 1 ||
              typeof decoded.after[0] !== 'string' ||
              routeOf(decoded.after[0]) === null
            )
              throw new ProblemError('invalid_cursor');
            after = decoded.after[0];
          }
          const admission = await ratingVoteSemantic().admit(client, {
            requestedTargetId: targetId,
            resolvedTargetId: terminal,
          });
          if (admission.status === 'pending') throw new IdentityRatingAdmissionPendingError(targetId, admission.reason);
          const rows = await selectQuestions.run(client, {
            route,
            owner_id: accountId,
            target_id: targetId,
            after_id: after,
            first_id: questionId ?? first,
            last_id: questionId ?? last,
          });
          if (questionId !== undefined && !rows.length) throw new ProblemError('not_found');
          const questions = rows.slice(0, 20).map((row) => ({
            id: row.id,
            label: row.label,
            meaning: row.meaning!,
            grain: 'work' as const,
            scale: { min: 0, max: 10, displayStep: 1 } as const,
            answer: row.revision === null ? null : { units: row.units, revision: row.revision },
          }));
          return {
            targetId,
            questions,
            next:
              rows.length > 20
                ? encodeCursor(deps.tokens, binding, { epoch: state.epoch, after: [questions[19]!.id] }, now)
                : null,
          };
        },
        deadline,
      );
    },

    async answer(actor: Actor, input: Answer, { key, deadline }: Context) {
      const { accountId } = ownerOf(actor);
      const { questionId, targetId, units, expectedRevision } = input;
      if (routeOf(questionId) !== routeOf(accountId)) throw new ProblemError('not_found');
      if (units !== null && (!Number.isSafeInteger(units) || units < 0 || units > 10))
        throw new VoteInvalidError('units');
      if (expectedRevision === null ? units === null : !Number.isSafeInteger(expectedRevision) || expectedRevision < 1)
        throw new VoteInvalidError('expectedRevision');
      return runner.ownAccountPrepared<string, { revision: number }>(
        actor,
        {
          action: VOTE_SCOPE,
          kind: 'rating.personal.answer',
          requestKey: key,
          deadline,
          input: { targetId, questionId, units, expectedRevision },
          prepare: (attempt) => resolve(actor, targetId, commandAttemptDeadline(attempt)),
        },
        async (tx, command, terminal) => {
          // Preserve the original slot through a redirect. Only a clear may address that old key.
          if (terminal !== targetId && units !== null) throw new VoteReviewStaleError('subject_changed');
          const admission = await ratingVoteSemantic().admit(tx, {
            requestedTargetId: targetId,
            resolvedTargetId: terminal,
          });
          if (admission.status === 'pending') throw new IdentityRatingAdmissionPendingError(targetId, admission.reason);
          requireRatingTarget('work', admission.subjectType, units);
          const result = await tx.query<{ revision: number }>(
            setAnswer.sql,
            nativeQueryValues(setAnswer, {
              route: routeOf(accountId)!,
              voter_id: accountId,
              target_id: targetId,
              question_id: questionId,
              units,
              expected_revision: expectedRevision,
              changed_at: authoritativeTimeValue(command.time),
              transaction_id: command.transactionId,
            }),
          );
          if (result.rowCount !== 1) throw new VoteReviewStaleError('own_vote_changed');
          return { value: { revision: result.rows[0]!.revision }, events: changed(accountId) };
        },
        async (tx) => {
          // Scope and current account were checked by the native runner, including for receipt replay.
          if (!(await lockQuestion.run(tx, { owner_id: accountId, question_id: questionId })))
            throw new ProblemError('not_found');
        },
      );
    },
  };
}
