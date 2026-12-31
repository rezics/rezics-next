import { PERSONAL_AGENT_CLIENT_ID } from '@rezics/auth-contract';
import {
  isReadingFeedback,
  ReadingFeedbackChangeSchema,
  type OwnReadingFeedback,
  type ReadingFeedback,
  type ReadingFeedbackChange,
} from '@rezics/operations/reading-signals';
import { Value } from 'typebox/value';
import type { KernelClock } from '../clock.ts';
import { authoritativeTimeValue, type CommandEvent, type CommandTransaction } from '../command/command.ts';
import { jsonObjectParameter } from '../database/json.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccountActor, Actor } from '../request/access.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import { createLibraryCommandRunner, requireRoute } from './command-support.ts';
import { withHostedReadingOwnerHome } from './hosted-reading.ts';
import { isReadingCreator } from './reading-creator.ts';
import { readingSubject, type SignalDependencies } from './reading-signals.ts';
import { adjustReadingTotals } from './reading-totals.ts';
import get from './reading-feedback-get.sql';
import insert from './reading-feedback-insert.sql';
import update from './reading-feedback-update.sql';
import remove from './reading-feedback-delete.sql';
import purge from './reading-feedback-purge.sql';

type Row = {
  subject_id: string;
  revision: string;
  feedback: unknown;
  shared: boolean;
  creator_credit_id: string | null;
};
export function presentReadingFeedback(row: Row): OwnReadingFeedback {
  if (!isReadingFeedback(row.feedback) || (row.creator_credit_id && (!row.shared || !row.feedback.warnings)))
    throw new ProblemError('dependency_unavailable');
  return {
    subjectId: row.subject_id,
    revision: row.revision,
    feedback: row.feedback,
    shared: row.shared,
    ...(row.creator_credit_id ? { creatorCreditId: row.creator_credit_id } : {}),
  };
}

function owner(actor: Actor, action: string): AccountActor {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  if (
    routeOf(actor.accountId) === null ||
    !actor.scopes.includes(action) ||
    (actor.requestedBy !== null && actor.requestedBy !== actor.accountId)
  )
    throw new ProblemError('forbidden');
  return actor;
}

function report(item: ReadingFeedbackChange | null): ReadingFeedback | null {
  if (!item?.shared) return null;
  if (!item.creatorCreditId) return item.feedback;
  // A declaration does not also count as a reader warning or an all-clear vote.
  const { warnings: _warnings, ...rest } = item.feedback;
  return Object.keys(rest).length ? rest : null;
}

async function replaceReport(
  tx: CommandTransaction,
  route: number,
  subjectId: string,
  previous: OwnReadingFeedback | null,
  next: ReadingFeedbackChange | null,
): Promise<CommandEvent[]> {
  const before = report(previous);
  const after = report(next);
  if (!before && !after) return [];
  const partition = partitionOf(route);
  await adjustReadingTotals(tx, partition, subjectId, before, after);
  return [{ type: 'com.rezics.library.reading-totals.changed.v1', subject: subjectId, data: { partition, subjectId } }];
}

export async function purgeReadingFeedback(tx: CommandTransaction, route: number, accountId: string) {
  const rows = await nativeSourceQuery(tx, purge, { route, account_id: accountId });
  const events: CommandEvent[] = [];
  // DELETE RETURNING has no guaranteed order. Lock shared counters in subject order across erasures.
  for (const row of rows.toSorted((a, b) => a.subject_id.localeCompare(b.subject_id)))
    events.push(...(await replaceReport(tx, route, row.subject_id, presentReadingFeedback(row), null)));
  return { removed: rows.length, events };
}

type Edit = ReadingFeedbackChange | { revision: string };
export function createReadingFeedback(deps: SignalDependencies & { clock?: KernelClock }) {
  const commands = createLibraryCommandRunner(deps);
  return {
    read(actor: Actor, subjectId: string, deadline: number, signal?: AbortSignal) {
      const viewer = owner(actor, 'progress_session:list');
      return withHostedReadingOwnerHome(
        deps,
        viewer,
        deadline,
        async (client, { route }) => {
          const row = await nativeSourceQuery(client, get, {
            route,
            account_id: viewer.accountId,
            subject_id: subjectId,
          });
          return { item: row ? presentReadingFeedback(row) : null };
        },
        signal,
      );
    },
    change(actor: Actor, subjectId: string, edit: Edit, requestKey: string, deadline: number) {
      const action = 'progress_session:update';
      const viewer = owner(actor, action);
      const route = requireRoute(viewer.accountId);
      const key = { route, account_id: viewer.accountId, subject_id: subjectId };
      const next = 'feedback' in edit ? edit : null;
      const privateOnly = viewer.clientId === PERSONAL_AGENT_CLIENT_ID;
      if (privateOnly && (!next || next.shared || next.creatorCreditId)) throw new ProblemError('forbidden');
      if (
        next &&
        (!Value.Check(ReadingFeedbackChangeSchema, next) ||
          !isReadingFeedback(next.feedback) ||
          (next.creatorCreditId && (!next.shared || !next.feedback.warnings)))
      )
        throw new ProblemError('invalid_request');
      return commands.ownAccountPrepared(
        viewer,
        {
          action,
          kind: next ? 'library.reading-feedback.put' : 'library.reading-feedback.delete',
          requestKey,
          input: { subjectId, edit },
          deadline,
          async prepare() {
            // Always permit removal or making a retained report private after disclosure is lost.
            if (!next || (!next.shared && next.revision !== null)) return true;
            const current = await readingSubject(deps, viewer, subjectId, deadline);
            if (!current) return false;
            if (
              next.creatorCreditId &&
              !(await isReadingCreator(deps, viewer.accountId, subjectId, next.creatorCreditId, deadline))
            )
              return false;
            await current.verify();
            return true;
          },
        },
        async (tx, _context, admitted) => {
          if (!admitted) throw new ProblemError('forbidden');
          const previous = await nativeSourceQuery(tx, get, key);
          if ((previous?.revision ?? null) !== edit.revision) throw new ProblemError('conflict');
          // Replacing a shared answer would withdraw a public contribution or a creator declaration.
          if (privateOnly && (previous?.shared || previous?.creator_credit_id)) throw new ProblemError('forbidden');
          const values = next
            ? {
                ...key,
                revision: newId(route),
                feedback: jsonObjectParameter(next.feedback),
                shared: next.shared,
                creator_credit_id: next.creatorCreditId ?? null,
              }
            : null;
          const written = values
            ? edit.revision === null
              ? await nativeSourceQuery(tx, insert, values)
              : await nativeSourceQuery(tx, update, { ...values, expected: edit.revision })
            : await nativeSourceQuery(tx, remove, {
                ...key,
                expected: edit.revision!,
                at: authoritativeTimeValue(_context.time),
              });
          if (!written) throw new ProblemError('conflict');
          const events = await replaceReport(
            tx,
            route,
            subjectId,
            previous ? presentReadingFeedback(previous) : null,
            next,
          );
          if (next?.creatorCreditId)
            events.push({
              type: 'com.rezics.library.reading-declaration.changed.v1',
              subject: subjectId,
              data: { subjectId, revision: written.revision },
            });
          events.push({ type: 'com.rezics.library.reading-feedback.changed.v1', subject: viewer.accountId, data: {} });
          return { value: { subjectId, revision: written.revision }, events };
        },
      );
    },
  };
}
