import {
  isReadingDayPage,
  isReadingDayQuery,
  readingDayPageLimit,
  type ReadingDayPage,
  type ReadingDayQuery,
} from '@rezics/operations/reading-day';
import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Actor, Access } from '../request/access.ts';
import { AuthenticationError } from '../request/authentication-error.ts';
import { withRequestDeadline } from '../request/deadline.ts';
import { routeOf } from '../route/route.ts';
import { decodeCursor, encodeCursor } from '../tokens/cursor.ts';
import type { KeyRing } from '../tokens/seal.ts';
import journal from './reading-day-journal.sql';
import checkins from './reading-day-page.sql';
import { readingObservation } from './reading-observation.ts';
import { readBookProfilePin } from './viewer-book-completion.ts';

export async function readReadingDaysPage(
  deps: { pool: Pool; clock: KernelClock; access: Access; tokens: KeyRing },
  actor: Actor,
  query: ReadingDayQuery,
  deadline: number,
  signal: AbortSignal,
): Promise<ReadingDayPage> {
  if (!isReadingDayQuery(query)) throw new ProblemError('invalid_request');
  if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
  const account_id = actor.accountId,
    route = routeOf(account_id);
  if (route === null) throw new ProblemError('forbidden');
  const { source } = query;
  const binding = {
    operation: 'library_reading_day.list',
    parameters: {
      account_id,
      source,
      client: actor.clientId,
      caller: actor.requestedBy,
      epoch: actor.authnEpoch,
      scopes: JSON.stringify([...new Set(actor.scopes)].sort()),
    },
  };
  const snapshot = readingObservation(deps, actor, route, deadline, signal);
  return withRequestDeadline(deadline, async () => {
    const page = await snapshot(async (client, epoch, generation, empty) => {
      let after = source === 'journal' ? '00000000-0000-0000-0000-000000000000' : '-infinity';
      if (query.cursor) {
        const cursor = decodeCursor(deps.tokens, binding, query.cursor, deps.clock().getTime());
        if (!cursor.ok) throw new ProblemError(cursor.reason === 'expired' ? 'stale_cursor' : 'invalid_cursor');
        if (cursor.epoch !== epoch || cursor.after[0] !== generation) throw new ProblemError('stale_cursor');
        if (typeof cursor.after[1] !== 'string') throw new ProblemError('invalid_cursor');
        after = cursor.after[1];
      }
      const rows: ReadingDayPage['rows'] = [];
      const input = { route, account_id, cap: readingDayPageLimit + 1 };
      let count: number;
      if (source === 'journal') {
        const records = await nativeSourceQuery(client, journal, { ...input, after_id: after });
        count = records.length;
        for (const entry of records.slice(0, readingDayPageLimit)) {
          if (!entry.id) throw new ProblemError('dependency_unavailable');
          after = entry.id;
          if (!readBookProfilePin(entry.pin)) continue;
          if (entry.started) rows.push({ day: entry.started, kind: 'started', revision: null });
          if (entry.finished) rows.push({ day: entry.finished, kind: 'finished', revision: null });
        }
      } else {
        const records = await nativeSourceQuery(client, checkins, { ...input, after_day: after });
        count = records.length;
        for (const entry of records.slice(0, readingDayPageLimit)) {
          if (!entry.day) throw new ProblemError('dependency_unavailable');
          after = entry.day;
          rows.push({ day: entry.day, kind: 'checkin', revision: entry.revision });
        }
      }
      if (count && empty) throw new ProblemError('dependency_unavailable');
      const next =
        count > readingDayPageLimit
          ? encodeCursor(deps.tokens, binding, { epoch, after: [generation, after] }, deps.clock().getTime())
          : null;
      return { rows, generation, next, source, examined: Math.min(readingDayPageLimit, count) };
    });
    return snapshot(async (_client, _epoch, generation) => {
      if (generation !== page.generation) throw new ProblemError('conflict');
      const result = {
        ...page,
        canEdit: actor.scopes.includes('progress_session:update'),
        observedAt: deps.clock().getTime(),
      };
      if (!isReadingDayPage(result, query) || Buffer.byteLength(JSON.stringify(result)) > 32768)
        throw new ProblemError('dependency_unavailable');
      return result;
    });
  });
}
