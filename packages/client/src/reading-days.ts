import {
  isReadingDayChange,
  isReadingDayPage,
  isReadingDayReceipt,
  todayInZone,
  type ReadingDayChange,
  type ReadingDayPage,
  type ReadingDayQuery,
  type ReadingDayReceipt,
} from '@rezics/operations/reading-day';
import type { KernelClient } from './index.ts';
import { isPlatformClosedError } from './platform-closed.ts';
export {
  isReadingDay,
  todayInZone,
  type ReadingDayChange,
  type ReadingDayPage,
  type ReadingDayQuery,
  type ReadingDayReceipt,
} from '@rezics/operations/reading-day';

export type DayEvidence = Readonly<{ started: boolean; finished: boolean; revision: string | null }>;
export type ReadingStreak = Readonly<{
  today: string;
  zone: string;
  current: number;
  through: string | null;
  longest: number;
  days: number;
  daysByDate: ReadonlyMap<string, DayEvidence>;
  canEdit: boolean;
}>;
export class ReadingDayError extends Error {
  constructor(readonly reason: 'denied' | 'changed' | 'unavailable') {
    super('Reading days ' + reason);
  }
}
export type ReadingDayReader = (query: ReadingDayQuery, signal: AbortSignal) => Promise<ReadingDayPage>;
export function readingDayReader(client: KernelClient, authorization?: string): ReadingDayReader {
  return async (query, signal) => {
    let response;
    try {
      response = await client.libraryReadingDays.get({
        query,
        ...(authorization ? { headers: { authorization } } : {}),
        fetch: { cache: 'no-store', redirect: 'manual', signal },
      });
    } catch (error) {
      signal.throwIfAborted();
      throw new ReadingDayError(isPlatformClosedError(error) ? 'denied' : 'unavailable');
    }
    if (response.status !== 200 || response.error)
      throw new ReadingDayError(
        response.status === 401 || response.status === 403
          ? 'denied'
          : response.status === 409
            ? 'changed'
            : 'unavailable',
      );
    if (!isReadingDayPage(response.data, query)) throw new ReadingDayError('unavailable');
    return response.data;
  };
}

/** Arithmetic is over Gregorian dates. Adjacent local dates can span 23 or 25 hours. */
function summarize(
  daysByDate: Map<string, DayEvidence>,
  zone: string,
  observedAt: number,
  canEdit: boolean,
): ReadingStreak {
  const today = todayInZone(zone, new Date(observedAt));
  if (!today) throw new ReadingDayError('unavailable');
  const ordinal = (date: string) => Date.parse(date + 'T00:00:00Z') / 86400000;
  let last = -Infinity,
    run = 0,
    longest = 0,
    days = 0,
    through: string | null = null;
  for (const date of [...daysByDate.keys()].sort()) {
    if (date > today) break;
    const day = ordinal(date);
    run = day === last + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    last = day;
    through = date;
    days++;
  }
  const current = ordinal(today) - last <= 1 ? run : 0;
  return { today, zone, daysByDate, current, through: current ? through : null, longest, days, canEdit };
}

/** Walk one complete owner generation. A retry repeats the unconsumed page.
 * Only distinct exact days survive, without titles, journal text or session identities. */
export function createReadingDayWalk(zone: string) {
  if (!todayInZone(zone, new Date(0))) throw new RangeError('Choose an IANA time zone');
  const days = new Map<string, DayEvidence>();
  let query: ReadingDayQuery | null = { source: 'checkins' };
  let generation: string | undefined,
    canEdit: boolean | undefined,
    examined = 0n,
    busy = false;
  return {
    get examined() {
      return String(examined);
    },
    async step(read: ReadingDayReader, signal: AbortSignal): Promise<ReadingStreak | null> {
      if (!query || busy) throw new Error('Reading days already running or finished');
      busy = true;
      try {
        signal.throwIfAborted();
        const page = await read({ ...query }, signal);
        signal.throwIfAborted();
        if (!isReadingDayPage(page, query)) throw new ReadingDayError('unavailable');
        if (generation !== undefined && (page.generation !== generation || page.canEdit !== canEdit))
          throw new ReadingDayError('changed');
        generation = page.generation;
        canEdit = page.canEdit;
        for (const row of page.rows) {
          const previous = days.get(row.day);
          days.set(row.day, {
            started: previous?.started === true || row.kind === 'started',
            finished: previous?.finished === true || row.kind === 'finished',
            revision: row.revision ?? previous?.revision ?? null,
          });
        }
        examined += BigInt(page.examined);
        if (page.next !== null) {
          query = { source: page.source, cursor: page.next };
          return null;
        }
        if (page.source === 'checkins') {
          query = { source: 'journal' };
          return null;
        }
        query = null;
        return summarize(days, zone, page.observedAt, page.canEdit);
      } finally {
        busy = false;
      }
    },
  };
}

export async function readReadingStreak(client: KernelClient, zone: string, signal = new AbortController().signal) {
  const walk = createReadingDayWalk(zone);
  const reader = readingDayReader(client);
  for (;;) {
    const result = await walk.step(reader, signal);
    if (result) return result;
  }
}

export type ReadingDayOutcome =
  | { kind: 'applied'; receipt: ReadingDayReceipt }
  | { kind: 'changed' | 'denied' | 'invalid' | 'uncertain' | 'erased' | 'key_conflict' };

/** Keep the same authenticated principal, input and key after an uncertain result.
 * A receipt acknowledges the original change. Read current evidence independently. */
export async function changeReadingDay(
  client: KernelClient,
  change: ReadingDayChange,
  key: string,
  signal = new AbortController().signal,
  authorization?: string,
): Promise<ReadingDayOutcome> {
  if (!isReadingDayChange(change) || typeof key !== 'string' || !/^[\x20-\x7e]{1,255}$/.test(key))
    return { kind: 'invalid' };
  signal.throwIfAborted();
  const body = { ...change };
  try {
    const response = await client.libraryReadingDays.put(body, {
      headers: { 'idempotency-key': JSON.stringify(key), ...(authorization ? { authorization } : {}) },
      fetch: { redirect: 'manual', cache: 'no-store', signal },
    });
    if (response.status === 200 && !response.error && isReadingDayReceipt(response.data, body))
      return { kind: 'applied', receipt: response.data };
    if (response.status === 409) return { kind: 'changed' };
    if (response.status === 401 || response.status === 403) return { kind: 'denied' };
    if (response.status === 400) return { kind: 'invalid' };
    if (response.status === 410) return { kind: 'erased' };
    if (response.status === 422) return { kind: 'key_conflict' };
  } catch (error) {
    if (isPlatformClosedError(error)) return { kind: 'denied' };
  }
  return { kind: 'uncertain' };
}
