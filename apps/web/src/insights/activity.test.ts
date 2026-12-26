import { expect, test } from 'bun:test';
import { comparison, dailyActivity, periods, type BookActivity, type RealmActivity } from './activity';

const observedAt = '2026-12-12T12:00:00Z';
const realm: RealmActivity = {
  kind: 'realm',
  id: 'realm',
  title: 'Winter Workshop',
  observedAt,
  more: false,
  pending: { count: 0, more: false, oldest: null },
  filings: [
    { id: 'today', target: 'thread', createdAt: '2026-12-12T00:00:00Z', outcome: null, resolvedAt: null },
    {
      id: 'withdrawn',
      target: 'post',
      createdAt: '2026-12-11T23:59:59.999999Z',
      outcome: 'withdrawn',
      resolvedAt: '2026-12-12T01:00:00Z',
    },
    { id: 'pending', target: 'post', createdAt: '2026-12-05T00:00:00Z', outcome: null, resolvedAt: null },
    {
      id: 'late',
      target: 'post',
      createdAt: '2026-12-05T01:00:00+02:00',
      outcome: 'actioned',
      resolvedAt: '2026-12-06T12:00:00Z',
    },
    {
      id: 'old',
      target: 'thread',
      createdAt: '2026-10-01T00:00:00Z',
      outcome: 'dismissed',
      resolvedAt: '2026-12-04T23:59:59Z',
    },
  ],
};

test('complete UTC weeks keep filing, open status and moderator decision dates separate', () => {
  const { current, previous } = comparison(realm, '7');
  expect(current.measures.get('filed')).toEqual({ value: 2, partial: false });
  expect(current.measures.get('pending')?.value).toBe(1);
  expect(current.measures.get('resolved')?.value).toBe(1);
  expect(previous.measures.get('filed')?.value).toBe(1);
  expect(previous.measures.get('resolved')?.value).toBe(1);
  expect(current.events.map((event) => event.kind)).toEqual(['filing', 'resolution', 'filing']);
  expect(comparison(realm, '28').current.measures.get('resolved')?.value).toBe(2);
});

test('28-day comparison remains adjacent across a leap day and excludes the in-progress day', () => {
  const { current, previous } = periods('2024-03-01T01:00:00+01:00', '28');
  expect(new Date(current.until).toISOString()).toBe('2024-03-01T00:00:00.000Z');
  expect(new Date(current.from).toISOString()).toBe('2024-02-02T00:00:00.000Z');
  expect(current.from).toBe(previous.until);
  expect(previous.until - previous.from).toBe(current.until - current.from);
});

test('a sparse page is inconclusive in both periods and for resolutions of older reports', () => {
  const { current, previous } = comparison({ ...realm, filings: [], more: true }, '7');
  for (const summary of [current, previous]) {
    expect([...summary.measures.values()].every((count) => count.partial)).toBe(true);
    expect(summary.events).toEqual([]);
  }
});

test('classification coverage is local to its period and independent from source coverage', () => {
  const activity: BookActivity = {
    kind: 'book',
    id: 'book',
    title: null,
    createdAt: '2026-11-01T09:30:00Z',
    observedAt,
    more: false,
    changes: [
      { id: 'A', createdAt: '2026-12-11T12:00:00Z', change: 'release' },
      { id: 'B', createdAt: '2026-12-05T12:00:00Z', change: 'withdrawal' },
      { id: 'C', createdAt: '2026-12-01T12:00:00Z', change: 'unclassified' },
    ],
  };
  const { current, previous } = comparison(activity, '7');
  expect(current.measures.get('changes')).toEqual({ value: 2, partial: false });
  expect(current.measures.get('releases')).toEqual({ value: 1, partial: false });
  expect(current.measures.get('withdrawals')).toEqual({ value: 1, partial: false });
  expect(previous.measures.get('changes')).toEqual({ value: 1, partial: false });
  expect(previous.measures.get('withdrawals')?.partial).toBe(true);
  expect(comparison({ ...activity, more: true }, '28').current.measures.get('changes')).toEqual({
    value: 3,
    partial: true,
  });
});

test('UTC columns preserve the exact decision, filing and publication records in each date window', () => {
  const windows = comparison(realm, '7');
  const recent = dailyActivity(windows.current);
  const previous = dailyActivity(windows.previous);
  expect(recent).toHaveLength(7);
  expect(previous.at(-1)?.segments).toEqual(
    new Map([
      ['resolution', 1],
      ['filing', 1],
    ]),
  );
  expect(recent[0]?.events).toEqual([windows.current.events[2]!]);
  expect(recent[1]?.segments.get('resolution')).toBe(1);
  expect(recent[2]?.events).toEqual([]);
  expect(recent.at(-1)?.segments).toEqual(new Map([['filing', 1]]));
  expect(recent.flatMap((bucket) => bucket.events)).toHaveLength(3);
  expect(new Date(previous.at(-1)!.from).toISOString()).toBe('2026-12-04T00:00:00.000Z');
});

test('an unclassified revision stays inspectable alongside a release, including on leap day', () => {
  const { current } = comparison(
    {
      kind: 'book',
      id: 'book',
      title: null,
      createdAt: '2026-11-01T09:30:00Z',
      more: true,
      observedAt: '2024-03-01T01:00:00Z',
      changes: [
        { id: 'A', createdAt: '2024-03-01T00:00:00Z', change: 'withdrawal' },
        { id: 'B', createdAt: '2024-02-29T23:59:59.999Z', change: 'release' },
        { id: 'C', createdAt: '2024-02-29T00:00:00Z', change: 'unclassified' },
      ],
    },
    '28',
  );
  const days = dailyActivity(current);
  expect(days).toHaveLength(28);
  expect(days.at(-1)?.segments).toEqual(
    new Map([
      ['release', 1],
      ['unclassified', 1],
    ]),
  );
  expect(days.at(-1)?.events).toEqual(current.events);
  expect(days[0]?.from).toBe(current.period.from);
  expect(days.slice(0, -1).every((bucket) => !bucket.events.length)).toBe(true);
});
