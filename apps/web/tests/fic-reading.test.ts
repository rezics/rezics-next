import { expect, test } from 'bun:test';
import type { FicItem, FicPoint } from '@rezics/operations/fic';
import { ficAddress, ficQuery } from '../src/library/fic/address';
import { findFic, initialFilter, type Filter } from '../src/library/fic/discovery/match';
import { addYearPage, startYear, yearText } from '../src/library/fic/discovery/recap';
import { ficDraft, needsNewReveal, pointReadiness, withProgress, withReading } from '../src/library/fic/model';
import { compareFicFile, portableFile, portableVersion, readFicFile } from '../src/library/fic/portable';
import { savedLinks } from '../src/library/fic/saved-links';
import type { FicShelf } from '../src/library/fic/shelf';
import { emptyToday, nextToday, todayCards } from '../src/library/fic/today';

const id = (n: number) => '01a1c111-1000-7000-8000-' + String(n).padStart(12, '0');
const point: FicPoint = { version: 'Café', unit: 'chapter', chapter: 8, subjectId: id(10) };
const time = '2026-02-21T12:00:00.000Z';
const entry: FicItem = {
  id: id(1),
  revision: 1,
  label: 'Lanterns',
  postIds: [id(2), id(3)],
  createdAt: time,
  updatedAt: time,
};

test('only the same confirmed edition and sequence can clear a boundary', () => {
  expect(pointReadiness(point, { ...point, version: ' Cafe\u0301 ' })).toBe('ready');
  expect(pointReadiness(point, { ...point, chapter: 7 })).toBe('waiting');
  for (const other of [
    { ...point, subjectId: id(11) },
    { ...point, unit: 'episode' as const },
    { ...point, version: 'Cafe' },
    { version: point.version, unit: point.unit, chapter: 100 },
  ]) {
    expect(pointReadiness(point, other)).toBe('unknown');
  }
  expect(pointReadiness({ ...point, unit: 'route' }, { ...point, unit: 'route', chapter: 9 })).toBe('unknown');
  const held = { ...entry, waiting: point, canon: { ...point, chapter: 7 } };
  expect(findFic(held, { ...initialFilter(), text: 'lantern' })).toBeUndefined();
  expect(nextToday(emptyToday, [held]).held).toEqual([held]);
});

test('a finished version gains a new reading and a correction does not replace that reread', () => {
  const first = {
    status: 'finished',
    startedAt: '2025-12-30',
    finishedAt: '2025-12-31',
    chapter: 8,
    note: 'First pass',
  } as const;
  const draft = withReading(ficDraft(entry), first);
  const again = withProgress(draft, { status: 'reading', chapter: 1 }, '2026-01-01');
  const moved = withProgress(again, { status: 'paused', chapter: 3 }, '2026-01-02');
  expect(needsNewReveal(draft, again)).toBe(true);
  expect(needsNewReveal(again, moved)).toBe(false);
  expect(needsNewReveal(moved, again)).toBe(true);
  expect(needsNewReveal({ ...entry, canon: point }, { ...entry, canon: { ...point, unit: 'episode' } })).toBe(true);
  const corrected = withReading(moved, { ...first, chapter: 9 }, 0);
  expect(draft.readings).toEqual([first]);
  expect(corrected.readings).toEqual([
    { ...first, chapter: 9 },
    { status: 'paused', startedAt: '2026-01-01', chapter: 3 },
  ]);
  const finished = withProgress(corrected, { status: 'finished', finishedAt: '2026-01-03' }, '2026-01-03');
  expect(finished.readings?.[1]).toMatchObject({ chapter: 3, startedAt: '2026-01-01' });
  const year = addYearPage(startYear('2026'), [{ ...entry, ...finished }]);
  expect(year).toMatchObject({ finishes: 1, entries: 1, repeats: 1, linked: 1 });
  expect(
    yearText(year, ['repeats'], {
      year: 'Year',
      recordedFinishes: 'Dated finishes',
      entries: 'Items',
      repeats: 'Rereads',
      finishes: 'Finishes',
    }),
  ).toBe('Year · 2026\nDated finishes\nRereads · 1');
});

test('the last reading sets personal status even when the cue and latest date belong to a different reading', () => {
  const paused = { status: 'paused', startedAt: '2026-01-12', note: 'Clock tower' } as const;
  const stopped = { status: 'dropped', startedAt: '2026-01-01' } as const;
  const item: FicItem = { ...entry, completion: 'ongoing', readings: [paused, stopped] };
  const filter: Filter = { ...initialFilter(), text: 'clock', completion: 'ongoing', readingStatus: 'paused' };
  expect(findFic(item, filter)).toBeUndefined();
  expect(findFic(item, { ...filter, readingStatus: 'dropped' })?.notes?.indices).toEqual([0]);
  expect(findFic({ ...item, readings: [paused] }, filter)?.result).toBe('match');
  expect(findFic(entry, { ...initialFilter(), readingStatus: 'later' })?.result).toBe('match');
});

test('a private cue locates every matching reading without disclosing the notes in search reasons', () => {
  const read = { status: 'finished', startedAt: '2026-01-12', note: 'At the Café  Azul.' } as const;
  const item = { ...entry, readings: [read, { ...read, note: 'A different scene' }, read] };
  const filter = { ...initialFilter(), text: 'Cafe\u0301 azul' };
  const found = findFic(item, filter);
  expect(found?.notes).toEqual({ revision: item.revision, indices: [0, 2] });
  expect(found?.reasons).toEqual([{ field: 'readingNotes', unknown: false }]);
  expect(findFic({ ...item, label: 'Café Azul' }, filter)?.notes).toEqual(found?.notes);
  expect(findFic({ ...item, waiting: point }, filter)).toBeUndefined();
  expect(findFic({ ...item, waiting: point, canon: { ...point, chapter: 3 } }, filter)).toBeUndefined();
});

test('a pairing keeps its order and separators and a missing warning list cannot prove a negative', () => {
  const filter: Filter = {
    ...initialFilter(),
    clauses: [
      { mode: 'include', field: 'relationship', value: 'A / B' },
      { mode: 'exclude', field: 'warnings', value: 'Violence' },
    ],
  };
  expect(findFic({ ...entry, relationship: 'A/B' }, filter)?.result).toBe('unknown');
  expect(findFic({ ...entry, relationship: 'A/B', warnings: [] }, filter)?.result).toBe('match');
  for (const relationship of ['B / A', 'A & B'])
    expect(findFic({ ...entry, relationship, warnings: [] }, filter)).toBeUndefined();
});

test('a personal file can move with its notes but cannot inject group links or concealed Connect fields', () => {
  const read = (value: unknown) => readFicFile(new TextEncoder().encode(JSON.stringify(value)));
  const file = portableFile([portableVersion({ ...entry, note: 'Come back later', warnings: [] })]);
  expect(read(file)).toEqual({
    format: 'rezics-fic-v1',
    versions: [{ label: entry.label, note: 'Come back later', warnings: [] }],
  });
  expect(read({ ...file, versions: [ficDraft(entry)] })).toBeUndefined();
  const link = { format: 'rezics-fic-link-v1', source: 'https://stories.example/works/3' };
  expect(read(link)).toEqual(link);
  expect(read({ ...link, title: 'Private title' })).toBeUndefined();
  expect(read({ ...link, source: link.source + '?ticket=test' })).toBeUndefined();
  expect(ficAddress({ view: 'fic', task: 'transfer', source: link.source })).toBeUndefined();
  expect(ficAddress({ view: 'fic', task: 'ask', realm: id(1) })).toBeUndefined();
  expect(ficAddress({ view: 'fic', task: 'ask' })).toEqual({ view: 'fic', task: 'ask' });
  expect(ficQuery({ task: 'ask' })).toBe('view=fic&task=ask');
  expect(ficAddress({ view: 'fic', post: id(1), subject: id(2) })).toBeUndefined();
  expect(ficAddress({ view: 'fic', post: id(1) })).toEqual({ view: 'fic', post: id(1) });
});

test('one saved copy can explain only one matching diary row across pages', () => {
  const reading = { status: 'finished', startedAt: '2025-12-29', finishedAt: '2025-12-30' } as const;
  const copy = { ...entry, readings: [reading] };
  const same = {
    readings: [{ finishedAt: reading.finishedAt, startedAt: reading.startedAt, status: reading.status }],
    label: entry.label,
  };
  const held = { ...entry, id: id(4), waiting: point };
  const check = compareFicFile(
    [
      { label: entry.label, readings: [{ ...reading, finishedAt: '2026-01-01' }] },
      same,
      same,
      same,
      portableVersion(held),
    ],
    new Map([[1, id(5)]]),
  );
  const first = check.reduce(check.initial, [held, { ...copy, id: id(5) }]);
  expect(first.size).toBe(0);
  const next = check.reduce(first, [copy]);
  expect([...next.values()]).toEqual([2]);
  expect([...check.reduce(next, [copy, { ...copy, id: id(6) }]).values()]).toEqual([2, 3]);
});

test('one unavailable suggestion cannot hide a second route or exhaust the whole landing view', () => {
  const later = { ...entry, id: id(4), postIds: [id(5), id(6)], updatedAt: '2025-02-01T10:11:12.000Z' };
  const cards = todayCards(nextToday(nextToday(emptyToday, [later]), [entry]));
  expect([...cards]).toEqual([
    [entry.id, entry.postIds],
    [later.id, [id(5)]],
  ]);
});

test('current sender search resumes inside one record and refuses to switch versions after a change', async () => {
  const row = { ...entry, postIds: Array.from({ length: 13 }, (_, i) => id(30 + i)) };
  const shelf: FicShelf = {
    kind: 'account',
    isCurrent: () => true,
    list: async ({ cursor }) => (cursor ? { items: [row], next: null } : { items: [], next: 'second' }),
    get: async () => {
      throw Error('No version lookup');
    },
    commit: async () => {
      throw Error('No write');
    },
  };
  const requests: string[] = [];
  const search = (after?: string) =>
    savedLinks(
      shelf,
      after,
      'JUN',
      async (postId) => {
        requests.push(postId);
        return postId === id(42) ? { author: 'Jun Park', group: { title: 'Readers' } } : null;
      },
      new AbortController().signal,
    );
  const first = await search();
  expect(first).toMatchObject({ rows: [], checked: 12, unavailable: 12 });
  const last = await search(first.next);
  expect(last.rows.map((r) => r.postId)).toEqual([id(42)]);
  expect(requests).toEqual(row.postIds);
  expect(last.next).toBeUndefined();
  row.revision++;
  await expect(search(first.next)).rejects.toMatchObject({ code: 'changed' });
});
