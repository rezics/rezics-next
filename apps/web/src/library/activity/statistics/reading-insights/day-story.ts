import { createReadingDayWalk, type ReadingDayPage, type ReadingDayReader } from '@rezics/client/reading-days';
import type { ReadingDaysApi } from './day-api';

// Yesterday ends a run across the spring daylight-saving change.
// The first journal entry and a check-in deliberately share one day.
export function exampleReadingDays(loseFirstReply = false): ReadingDaysApi {
  const zone = 'America/Los_Angeles';
  let sequence = 0;
  const revision = () => '52a981de-f669-7ca9-b888-' + String(++sequence).padStart(12, '0');
  const dates = new Map(
    [
      '2026-02-02',
      '2026-02-17',
      '2026-02-19',
      '2026-02-26',
      '2026-02-28',
      '2026-03-06',
      '2026-03-07',
      '2026-03-08',
    ].map((date) => [date, revision()] as const),
  );
  const accepted = new Set<string>();
  const journal: ReadingDayPage['rows'] = [
    { day: '2026-03-06', kind: 'started', revision: null },
    { day: '2026-03-09', kind: 'finished', revision: null },
  ];
  const read: ReadingDayReader = async ({ source }) => {
    const rows =
      source === 'journal'
        ? journal
        : [...dates].map(([day, revision]) => ({ day, revision, kind: 'checkin' as const }));
    return {
      source,
      rows,
      canEdit: true,
      observedAt: Date.parse('2026-03-11T05:00:00Z'),
      examined: rows.length,
      generation: String(sequence).padStart(64, '0'),
      next: null,
    };
  };
  return {
    current: () => true,
    zone,
    async read(signal, progress) {
      const walk = createReadingDayWalk(zone);
      for (;;) {
        const result = await walk.step(read, signal);
        if (result) return result;
        progress(walk.examined);
      }
    },
    async write({ from, to, revision: expected }, key) {
      if (accepted.has(key)) return 'applied';
      if ((from && dates.get(from) !== expected) || (to && dates.has(to))) return 'changed';
      if (from) dates.delete(from);
      if (to) dates.set(to, revision());
      else sequence++;
      accepted.add(key);
      if (loseFirstReply) {
        loseFirstReply = false;
        return 'uncertain';
      }
      return 'applied';
    },
  };
}
