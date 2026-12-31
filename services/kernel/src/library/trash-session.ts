import { GrantDeniedError } from '../access/contract/errors.ts';
import { authoritativeTimeValue, commandAttemptDeadline } from '../command/command.ts';
import { consumeTrash, type TrashAdapter, type TrashItem } from '../command/trash.ts';
import { partitionReadClient, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf } from '../route/route.ts';
import { createLibraryCommandRunner } from './command-support.ts';
import { readLibraryProfileSourceObservation, sameLibraryProfileAnchor } from './profile-source.ts';
import { enterShelfWrite } from './shelf-counter-owner.ts';
import { createShelfHeads } from './shelf-heads.ts';
import { resolveSubject } from './subject-anchor.ts';
import read from './trash-session-read.sql';
import restore from './trash-session-restore.sql';

function locator(item: TrashItem) {
  return { route: item.route, account_id: item.ownerId, session_id: item.id, deletion_id: item.deletionId };
}

export const sessionTrash: TrashAdapter = {
  kinds: ['library_session'],
  async preview(tx, item) {
    const row = await read.run(tx, locator(item));
    return row
      ? { title: row.started ?? item.id, ...(row.journal_reflection ? { text: row.journal_reflection } : {}) }
      : null;
  },
  async restoreNative(item, ctx) {
    try {
      return await createLibraryCommandRunner(ctx).ownAccountPrepared(
        ctx.actor,
        {
          action: 'progress_session:update',
          kind: 'progress_session.restore',
          requestKey: ctx.idempotencyKey,
          deadline: ctx.deadline,
          input: locator(item),
          async prepare(attempt) {
            const deadline = commandAttemptDeadline(attempt);
            const row = await withBoundedReadOnlyTransaction(ctx.pool, deadline, async (db) =>
              read.run(await partitionReadClient(db, partitionOf(item.route)), locator(item)),
            );
            if (!row) throw new ProblemError('not_found');
            // Like reopening, restoring admits no new progress value. Preserve the exact historical pin.
            const deps = { ...ctx, deadline, at: attempt.time };
            const before = await readLibraryProfileSourceObservation(deps, row.subject_id);
            if (
              !before ||
              (row.version_subject_id &&
                !(await resolveSubject(ctx, ctx.actor, row.version_subject_id, attempt.time, deps)))
            )
              throw new ProblemError('not_found');
            const after = await readLibraryProfileSourceObservation(deps, row.subject_id);
            if (!after || !sameLibraryProfileAnchor(before.anchor, after.anchor)) throw new ProblemError('conflict');
            return row.subject_id;
          },
        },
        async (tx, command, subjectId) => {
          // Restoring a completed occurrence can take the shared completion counter after the session row.
          const write = { client: tx, route: item.route, accountId: item.ownerId };
          await enterShelfWrite(write);
          await createShelfHeads().ensure(write, subjectId);
          if (!(await consumeTrash(tx, item))) throw new ProblemError('not_found');
          const session = await restore.run(tx, {
            ...locator(item),
            transaction_id: command.transactionId,
            time: authoritativeTimeValue(command.time),
          });
          if (!session) throw new ProblemError('conflict');
          return {
            value: { id: item.id, revision: session.revision },
            events: [
              {
                type: 'com.rezics.library.progress_session.updated.v1',
                subject: item.ownerId,
                data: { sessionId: item.id },
              },
            ],
          };
        },
      );
    } catch (error) {
      if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
      throw error;
    }
  },
};
