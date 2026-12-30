import {
  isReadingDayChange,
  todayInZone,
  type ReadingDayChange,
  type ReadingDayReceipt,
} from '@rezics/operations/reading-day';
import type { Pool } from 'pg';
import { GrantDeniedError } from '../access/contract/errors.ts';
import type { KernelClock } from '../clock.ts';
import { authoritativeTimeValue } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access, Actor } from '../request/access.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import { newId, routeOf } from '../route/route.ts';
import { createLibraryCommandRunner } from './command-support.ts';
import { READING_DAY_CHANGED_EVENT } from './events.ts';
import remove from './reading-day-delete.sql';
import insert from './reading-day-insert.sql';
import move from './reading-day-move.sql';

type Dependencies = { pool: Pool; access: Access; clock: KernelClock };

export async function changeReadingDay(
  deps: Dependencies,
  actor: Actor,
  input: ReadingDayChange,
  requestKey: string,
  deadline: number,
) {
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const route = routeOf(actor.accountId);
  if (route === null || !actor.scopes.includes('progress_session:update')) throw new ProblemError('forbidden');
  if (!isReadingDayChange(input)) throw new ProblemError('invalid_request');
  const { from, to, zone, revision } = input;
  const owner = { route, account_id: actor.accountId };
  const runner = createLibraryCommandRunner(deps);
  try {
    return await runner.ownAccount<ReadingDayReceipt>(
      actor,
      {
        action: 'progress_session:update',
        kind: 'library.reading_day.change',
        input: { from, to, zone, revision },
        requestKey,
        deadline,
      },
      async (tx, command) => {
        // Replays return the original result before this clock and revision check.
        if (to !== null) {
          const today = todayInZone(zone, new Date(authoritativeTimeValue(command.time)));
          if (!today || to > today) throw new ProblemError('invalid_request');
        }
        let changed;
        if (from === null && to !== null) {
          changed = await nativeSourceQuery(tx, insert, { ...owner, day: to, revision: newId(route) });
        } else if (from !== null && revision !== null) {
          const expected = { ...owner, day: from, revision };
          changed =
            to === null
              ? await nativeSourceQuery(tx, remove, { ...expected, at: authoritativeTimeValue(command.time) })
              : await nativeSourceQuery(tx, move, { ...expected, new_day: to, new_revision: newId(route) });
        }
        if (!changed) throw new ProblemError('conflict');
        return {
          value: { from, to, revision: to === null ? null : changed.revision },
          events: [{ type: READING_DAY_CHANGED_EVENT, subject: owner.account_id, data: {} }],
        };
      },
    );
  } catch (error) {
    if (error instanceof GrantDeniedError) throw new ProblemError('forbidden');
    // A competing move or insert can occupy the destination. Translate only this key after rollback.
    if (
      error instanceof Error &&
      'code' in error &&
      error.code === '23505' &&
      'constraint' in error &&
      error.constraint === 'reading_day_pkey'
    )
      throw new ProblemError('conflict');
    throw error;
  }
}
