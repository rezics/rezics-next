import {
  authoritativeTimeValue,
  noEffect,
  principalCommandIdentity,
  runCommand,
  type CommandAttempt,
  type CommandAuthorization,
} from '../command/command.ts';
import { Value } from 'typebox/value';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { prepareWatchSelection } from './board-watch-choice.ts';
import { watchSchemas, type WatchSelection } from './schemas.ts';
import lockWatch from './board-watch-lock.sql';
import writeWatch from './board-watch-write.sql';
import type { ContentCommandDependencies } from './commands.ts';
import type { RequestContext } from './model.ts';
import { ContentNotFoundError, readBoard } from './reads.ts';
import {
  declareWatchHistory,
  watchAuthorization,
  watchOwner,
  watchReceipt,
  type WatchDependencies,
} from './watch-authority.ts';

/** Keep overlapping enrollments. A missing selection must never silently widen an existing watch. */
export async function setBoardWatch(
  deps: WatchDependencies & ContentCommandDependencies,
  actor: Actor,
  input: {
    boardId: string;
    watching: boolean;
    expectedRevision: number;
    replace?: true;
    selection?: WatchSelection;
  },
  context: RequestContext,
  assertPolicyCurrent: () => Promise<void>,
) {
  const owner = watchOwner(actor);
  if (routeOf(input.boardId) === null) throw new ContentNotFoundError();
  if (
    typeof input.watching !== 'boolean' ||
    (!input.watching && (input.selection || input.replace)) ||
    (input.selection !== undefined && !Value.Check(watchSchemas().WatchSelectionSchema, input.selection)) ||
    !Number.isSafeInteger(input.expectedRevision) ||
    input.expectedRevision < 0 ||
    input.expectedRevision > 2147483646
  )
    throw new ProblemError('invalid_request');
  const choiceIds = [...(input.selection?.choiceIds ?? [])].sort();
  const policyRevision = input.selection?.policyRevision;
  const base = watchAuthorization(deps, actor, context.deadline);
  const prepare = async (attempt: CommandAttempt) => {
    let verify: Awaited<ReturnType<typeof prepareWatchSelection>> | undefined;
    // Recheck the selected policy, its current choices and access even for an exact receipt retry.
    await assertPolicyCurrent();
    if (input.watching) {
      const { value: board } = await readBoard(deps, input.boardId, { actor, deadline: context.deadline });
      if (!board) throw new ContentNotFoundError();
      if (policyRevision !== undefined) {
        if (!board.realmId || board.purpose !== 'discussion') throw new ProblemError('invalid_request');
        verify = await prepareWatchSelection(
          deps,
          actor,
          {
            boardId: board.id,
            realmId: board.realmId,
            choiceIds,
          },
          policyRevision,
          context.deadline,
          attempt,
        );
      }
    }
    return { proof: await base.prepare!(attempt), verify };
  };
  const authorization: CommandAuthorization = {
    ...base,
    prepare,
    async authorize(tx, attempt, evidence) {
      const { proof, verify } = evidence as Awaited<ReturnType<typeof prepare>>;
      const mode = await base.authorize(tx, attempt, proof);
      await verify?.(tx);
      return mode;
    },
  };
  return runCommand(
    deps.pool,
    {
      ...principalCommandIdentity(actor),
      partition: partitionOf(owner.route),
      deadline: context.deadline,
      clock: deps.clock,
      authorization,
      receipt: watchReceipt(actor, 'content.board.watch', context.idempotencyKey, [
        input.boardId,
        input.watching,
        input.expectedRevision,
        !!input.replace,
        choiceIds,
        policyRevision,
      ]),
    },
    async (tx, command) => {
      const key = { route: owner.route, owner: owner.id, board: input.boardId };
      const row = await lockWatch.run(tx, key);
      if (!input.watching && !row) throw new ContentNotFoundError();
      const current = row ?? { watching: false, revision: 0, choice_ids: [] };
      const replacing =
        current.watching &&
        input.watching &&
        (current.choice_ids.length !== choiceIds.length ||
          current.choice_ids.some((id, index) => id !== choiceIds[index]));
      if (current.revision !== input.expectedRevision || replacing !== !!input.replace)
        throw new ProblemError('conflict');
      const changed = replacing || current.watching !== input.watching;
      await declareWatchHistory(tx, 'content.board.watch', owner, changed);
      if (!changed) return noEffect({ watching: input.watching, revision: current.revision });
      const written = await writeWatch.run(tx, {
        ...key,
        watch_id: newId(owner.route),
        watching: input.watching,
        expected: input.expectedRevision,
        created_at: authoritativeTimeValue(command.time),
        choices: choiceIds,
      });
      if (!written) throw new ProblemError('conflict');
      const value = { watching: input.watching, revision: written.revision };
      return {
        value,
        events: [
          {
            type: 'com.rezics.content.board.watch.changed.v1',
            subject: owner.id,
            data: { accountId: owner.id, boardId: input.boardId, ...value, ...(choiceIds.length ? { choiceIds } : {}) },
          },
        ],
      };
    },
  );
}
