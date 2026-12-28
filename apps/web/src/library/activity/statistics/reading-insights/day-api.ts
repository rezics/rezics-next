import {
  createReadingDayWalk,
  ReadingDayError,
  type ReadingStreak,
  type ReadingDayChange,
  type ReadingDayReader,
} from '@rezics/client/reading-days';

export interface ReadingDaysApi {
  current: () => boolean;
  zone: string;
  read: (signal: AbortSignal, progress: (examined: string) => void) => Promise<ReadingStreak>;
  write: (
    change: ReadingDayChange,
    key: string,
    signal: AbortSignal,
  ) => Promise<'applied' | 'changed' | 'uncertain' | 'denied' | 'unavailable'>;
}

type Visit = { viewer: string; zone: string; current: () => boolean; credential: () => string | null };

/** Keep the exact pending change, sealed sender and cursor in this visit only. */
export function readingDaysApi({ viewer, zone, current, credential }: Visit): ReadingDaysApi {
  let walk: ReturnType<typeof createReadingDayWalk> | undefined;
  let pending: { key: string; change: ReadingDayChange; credential: string; expectedCredential: string } | undefined;
  let writing = false;
  const page: ReadingDayReader = async (query, signal) => {
    const { readDayPage } = await import('./day-server');
    if (!current()) throw new ReadingDayError('denied');
    const response = await readDayPage({ data: { viewer, query }, signal });
    if (!current()) throw new ReadingDayError('denied');
    if (response.kind !== 'ready') throw new ReadingDayError(response.kind);
    return response.page;
  };
  return {
    current,
    zone,
    async read(signal, progress) {
      if (!current() || pending) throw new ReadingDayError('denied');
      walk ??= createReadingDayWalk(zone);
      const active = walk;
      try {
        for (;;) {
          const result = await active.step(page, signal);
          if (!current()) throw new ReadingDayError('denied');
          if (result) {
            walk = undefined;
            return { ...result, canEdit: result.canEdit && !!credential() };
          }
          progress(active.examined);
        }
      } catch (error) {
        if (error instanceof ReadingDayError && error.reason !== 'unavailable') walk = undefined;
        throw error;
      }
    },
    async write(change, key, signal) {
      if (!current() || change.zone !== zone || writing) return 'denied';
      const expectedCredential = credential();
      if (!expectedCredential || (pending && pending.expectedCredential !== expectedCredential)) {
        pending = undefined;
        return 'denied';
      }
      if (pending && (pending.key !== key || JSON.stringify(pending.change) !== JSON.stringify(change)))
        return 'denied';
      writing = true;
      walk = undefined;
      try {
        const origin = { expectedReader: viewer, expectedCredential };
        const headers = { 'x-csrf-token': expectedCredential };
        if (!pending) {
          const { preparePrivateReadingCommand } = await import('../reading-command');
          if (!current() || credential() !== expectedCredential) return 'denied';
          const receipt = await preparePrivateReadingCommand({ data: origin, headers, signal });
          if (receipt.state !== 'ready') return receipt.state === 'retired' ? 'denied' : 'unavailable';
          pending = { key, change: { ...change }, credential: receipt.credential, expectedCredential };
        }
        const { writePrivateReadingDay } = await import('./day-server');
        if (!current() || credential() !== expectedCredential) {
          pending = undefined;
          return 'denied';
        }
        const outcome = await writePrivateReadingDay({ data: { ...origin, ...pending }, headers, signal });
        if (outcome !== 'uncertain') pending = undefined;
        return current() ? outcome : 'denied';
      } catch {
        return pending ? 'uncertain' : 'unavailable';
      } finally {
        writing = false;
      }
    },
  };
}
