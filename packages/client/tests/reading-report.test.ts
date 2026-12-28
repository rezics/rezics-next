import { expect, test } from 'bun:test';
import {
  createReadingReport,
  readReadingReport,
  readingReportImage,
  readingReportReader,
  type ReadingObservation,
  type ReadingReportPage,
  type ReadingReportQuery,
} from '@rezics/client/reading-report';
import { json, recordingClient } from './recording-client.ts';

function row(key: string, fields: Partial<ReadingObservation> = {}): ReadingObservation {
  return {
    key,
    title: null,
    editionCaption: null,
    purchased: null,
    repetition: null,
    comparison: null,
    month: null,
    day: null,
    score: null,
    pages: null,
    seconds: null,
    percent: null,
    totalPages: null,
    dimensions: null,
    feedback: null,
    ...fields,
  };
}

function page(rows: ReadingObservation[], fields: Partial<ReadingReportPage> = {}): ReadingReportPage {
  return {
    year: 2026,
    cohort: 'read',
    detail: 'activity',
    revision: 'before',
    rows,
    examined: rows.length,
    unsupported: 0,
    next: null,
    ...fields,
  };
}

test('a range spans New Year, counts rereads, and intersects only matching identities with present holdings', async () => {
  const { client } = recordingClient([
    Response.json(
      page([
        row('outside', { month: 12, day: 30, pages: '10' }),
        row('same', { month: 12, day: 31, pages: '9007199254740992.75' }),
        row('partial', { month: 12, pages: '30' }),
      ]),
    ),
    Response.json(
      page(
        [
          row('same', { month: 1, day: 1, percent: '100', totalPages: '650' }),
          row('other', { month: 1, day: 1, pages: '0.25', seconds: '0' }),
          row('later', { month: 1, day: 2, seconds: '10' }),
          row('unknown'),
        ],
        { year: 2027 },
      ),
    ),
    Response.json(
      page([row('same', { purchased: true }), row('other'), row('outside', { purchased: true }), row('later')], {
        cohort: 'owned',
      }),
    ),
  ]);
  const report = await readReadingReport(client, {
    year: 2026,
    range: { from: '2026-12-31', through: '2027-01-01' },
    cohorts: ['owned'],
  });
  expect(report.series[0]).toMatchObject({
    books: '3',
    finishDays: 2,
    streak: 2,
    unallocatedDays: '2',
    pages: '9007199254740993',
    missingPages: '1',
    seconds: '0',
    missingSeconds: '2',
  });
  expect(report.series[1]).toMatchObject({ cohort: 'owned', books: '4', pages: null, seconds: null });
  expect(report).toMatchObject({ ownedAndFinished: '2', purchasedAndFinished: '1', unknownPurchaseAndFinished: '1' });
});

test('two intervals can start in the same year without sharing dates, titles or a cursor', async () => {
  const range = { from: '2026-01-01', through: '2026-01-15' };
  const compareRange = { from: '2026-12-31', through: '2027-01-01' };
  const walk = createReadingReport({ year: 2026, range, compareRange, reviewBooks: true });
  const signal = new AbortController().signal;
  const reader = async (query: ReadingReportQuery) => {
    const { year, titles } = query;
    const rows =
      year === 2026
        ? [
            row('january', { month: 1, day: 15, title: titles ? 'Book in January' : null }),
            row('december', { month: 12, day: 31, title: titles ? 'Book in December' : null }),
            row('uncertain', { month: 1 }),
          ]
        : [row('january', { month: 1, day: 1 }), row('outside', { month: 1, day: 2 })];
    return page(rows, { year });
  };
  const seen: [number, string | undefined][] = [];
  const step = () =>
    walk.step((query) => {
      seen.push([query.year, query.titles]);
      return reader(query);
    }, signal);
  expect(await step()).toBeNull();
  expect(await step()).toBeNull();
  const report = await step();
  expect(seen).toEqual([
    [2026, 'show'],
    [2026, undefined],
    [2027, undefined],
  ]);
  expect(report?.series.map(({ books, streak, unallocatedDays }) => [books, streak, unallocatedDays])).toEqual([
    ['1', 1, '1'],
    ['2', 2, '1'],
  ]);
  expect(report?.review?.entries.map(({ label }) => label)).toEqual(['Book in January']);
  expect(() => createReadingReport({ year: 2026, range, compareRange: range })).toThrow();
  expect(() => createReadingReport({ year: 2026, compareRange })).toThrow();
});

test('retry resumes the failed cursor and an empty source window cannot end the report', async () => {
  const cursor = 'more/+?%2F';
  const { client, sent } = recordingClient([
    Response.json(page([row('first', { pages: '19' })], { next: cursor })),
    json(503, { code: 'overloaded' }),
    Response.json(page([], { examined: 64, unsupported: 2, next: 'last' })),
    Response.json(page([row('last', { seconds: '4512' })])),
  ]);
  const walk = createReadingReport({ year: 2026 });
  const reader = readingReportReader(client);
  const signal = new AbortController().signal;
  expect(await walk.step(reader, signal)).toBeNull();
  await expect(walk.step(reader, signal)).rejects.toMatchObject({ reason: 'unavailable' });
  expect(walk.examined).toBe('1');
  expect(await walk.step(reader, signal)).toBeNull();
  const report = await walk.step(reader, signal);
  expect(report?.series[0]).toMatchObject({ books: '2', pages: '19', seconds: '4512', unsupported: '2', streak: null });
  expect(sent.map((request) => new URL(request.url).searchParams.get('cursor'))).toEqual([
    null,
    cursor,
    cursor,
    'last',
  ]);
});

test('a correction between the selected year and the comparison prevents a mixed report', async () => {
  const walk = createReadingReport({ year: 2026, compareYear: 2025 });
  const signal = new AbortController().signal;
  expect(await walk.step(async () => page([row('moved')]), signal)).toBeNull();
  await expect(
    walk.step(async () => page([row('moved')], { year: 2025, revision: 'after' }), signal),
  ).rejects.toMatchObject({ reason: 'changed' });
  expect(walk.examined).toBe('1');
});

test('image selection recomputes all measures for one exact edition and omits hidden fields from SVG and alt text', async () => {
  const title = 'Private namesake';
  const feedback = { mood: ['reflective'], focus: [], warning: [], pace: [], difficulty: [], reason: [] };
  const first = page(
    [
      row('paper', { title, month: 3, day: 5, pages: '123456', feedback }),
      row('audio', { title, month: 3, day: 6, seconds: '7200', feedback: { ...feedback, mood: ['dark'] } }),
    ],
    { detail: 'feedback', next: 'reread' },
  );
  const signal = new AbortController().signal;
  await expect(
    createReadingReport({ year: 2026, chart: 'mood' }).step(async () => first, signal),
  ).rejects.toMatchObject({ reason: 'unavailable' });

  const walk = createReadingReport({ year: 2026, chart: 'mood', reviewBooks: true });
  expect(await walk.step(async () => first, signal)).toBeNull();
  const report = await walk.step(
    async () =>
      page(
        [
          row('paper', { title, month: 3, day: 7, pages: '4', feedback }),
          row('unnamed', { month: 3, day: 8, pages: '99', feedback }),
        ],
        { detail: 'feedback' },
      ),
    signal,
  );
  const review = report!.review!;
  expect(review.entries.map(({ id }) => id).sort()).toEqual(['audio', 'paper']);
  expect(review.unnamed).toBe('1');
  expect(review.selected(new Set()).books).toBe('0');
  const selection = review.selected(new Set(['paper', 'unnamed']));
  expect(selection).toMatchObject({
    books: '2',
    pages: '123460',
    seconds: null,
    streak: 1,
    groups: [{ key: 'reflective', count: '2' }],
  });
  const data = { ...selection, month: null, breakdown: { title: 'Moods & <notes>', rows: selection.groups } };
  const counts = readingReportImage(data, { books: true });
  const details = readingReportImage(data, { pages: true, breakdown: true });
  for (const output of [counts.alt, counts.svg]) {
    expect(output).not.toContain('123460');
    expect(output).not.toContain('reflective');
  }
  for (const output of [details.alt, details.svg]) {
    expect(output).toContain('123460');
    expect(output).toContain('reflective');
    expect(output).not.toContain('dark');
    expect(output).not.toContain(title);
  }
  expect(details.svg).toContain('Moods &amp; &lt;notes&gt;');
  expect(() => readingReportImage(data, {})).toThrow(RangeError);
});

function measured(key: string, characters: string | null, totalPages?: string): ReadingObservation {
  return row(key, {
    title: key,
    totalPages: totalPages ?? null,
    dimensions: {
      book: null,
      edition: null,
      editionYear: null,
      country: [],
      tag: [],
      genre: [],
      author: [],
      translator: [],
      language: [],
      originalLanguage: null,
      publishedYear: null,
      publication: null,
      pages: null,
      words: '45000',
      characters,
    },
  });
}

test('character groups keep their exact width across pages, comparisons, filters and private image choices', async () => {
  const widths = { characters: 1000 };
  const walk = createReadingReport({
    year: 2026,
    chart: 'characters',
    bucketWidths: widths,
    compareYear: 2025,
    reviewBooks: true,
  });
  widths.characters = 5000;
  const first = [measured('large', '9007199254740993'), measured('unknown', null)];
  const final = [measured('edge', '1000'), measured('before', '999')];
  const signal = new AbortController().signal;
  expect(await walk.step(async () => page(first, { detail: 'catalogue', next: 'last' }), signal)).toBeNull();
  expect(await walk.step(async () => page(final, { detail: 'catalogue' }), signal)).toBeNull();
  const report = await walk.step(
    async () =>
      page(
        [
          row('old', {
            dimensions: measured('old', '2000').dimensions,
          }),
        ],
        { detail: 'catalogue', year: 2025 },
      ),
    signal,
  );
  const current = report!.series[0];
  expect(current.missingGroup).toBe('1');
  expect(current.groups.map(({ label }) => label)).toEqual(['< 1000', '1000–1999', '3000+']);
  expect(report!.series[1]!.groups[0]!.label).toBe('2000–2999');
  const selected = report!.review!.selected(new Set(['edge', 'unknown']));
  expect(selected.groups).toEqual([current.groups[1]!]);
  const image = readingReportImage(
    {
      ...selected,
      month: null,
      breakdown: { title: 'Character count', rows: selected.groups },
    },
    { breakdown: true },
  );
  expect(image.alt).toContain('1000–1999');
  expect(image.svg).not.toContain('3000+');

  const filter = { chart: 'characters' as const, key: current.groups[1]!.key };
  const cross = createReadingReport({ year: 2026, chart: 'words', bucketWidths: { words: 20000 }, filters: [filter] });
  const result = await cross.step(
    async () =>
      page(
        [...first, ...final].map((item) => ({ ...item, title: null })),
        {
          detail: 'catalogue',
        },
      ),
    signal,
  );
  expect(result!.series[0].books).toBe('1');
  expect(result!.series[0].groups[0]!.label).toBe('40000–59999');
  expect(() => createReadingReport({ year: 2026, bucketWidths: widths, filters: [filter] })).toThrow(RangeError);
  expect(() => createReadingReport({ year: 2026, filters: [{ ...filter, chart: 'words' }] })).toThrow(RangeError);
});

test('page bands do not floor fractional totals or permit unbounded widths', async () => {
  for (const length of [0, 0.5, 1_000_000_001, Infinity]) {
    expect(() => createReadingReport({ year: 2026, chart: 'length', bucketWidths: { length } })).toThrow(RangeError);
  }
  const walk = createReadingReport({ year: 2026, chart: 'length', bucketWidths: { length: 250 }, reviewBooks: true });
  const result = await walk.step(
    async () =>
      page([measured('fractional', '1234', '249.9'), measured('exact', null, '250.000000')], { detail: 'catalogue' }),
    new AbortController().signal,
  );
  expect(result!.series[0]).toMatchObject({ missingGroup: '1', groups: [{ label: '250–499', count: '1' }] });
});
