import { expect, test } from 'bun:test';
import { chronologicalGroups, recordedDayLabel } from '../src/library/activity/private-diary/timeline';

test('date grouping preserves native order, duplicate occurrences and adjacent boundaries', () => {
  const rows = [
    { id: 'repeat', at: '2026-11-13T23:30:00.000Z' },
    { id: 'repeat', at: '2026-11-13T01:00:00.000Z' },
    { id: 'older', at: '2026-11-02T09:00:00.000Z' },
    { id: 'native-order', at: '2026-11-13T00:00:00.000Z' },
  ];
  const groups = chronologicalGroups(rows, (row) => row.at);
  expect(groups.map(({ date, offset }) => ({ date, offset }))).toEqual([
    { date: '2026-11-13', offset: 0 },
    { date: '2026-11-02', offset: 2 },
    { date: '2026-11-13', offset: 3 },
  ]);
  expect(groups.flatMap((group) => group.rows)).toEqual(rows);
  expect(groups[0]!.rows).toHaveLength(2);
  expect(chronologicalGroups([], () => '')).toEqual([]);
});

test('recorded date headings use an explicit UTC day in all supported locales', () => {
  for (const locale of ['en', 'de', 'es', 'fr', 'ja', 'ko', 'zh-Hans', 'zh-Hant']) {
    expect(recordedDayLabel('2026-11-13', locale)).toBe(
      new Intl.DateTimeFormat(locale, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
      }).format(new Date('2026-11-13T00:00:00Z')),
    );
  }
});

test('offsets around midnight group by the recorded UTC year without changing the original instants', () => {
  const rows = ['2027-01-01T00:30:00.123456+08:00', '2026-12-31T16:29:00Z', '2026-12-30T12:00:00Z'];
  expect(chronologicalGroups(rows, (at) => at)).toEqual([
    { date: '2026-12-31', offset: 0, rows: rows.slice(0, 2) },
    { date: '2026-12-30', offset: 2, rows: rows.slice(2) },
  ]);
});
