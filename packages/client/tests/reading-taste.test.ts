import { expect, test } from 'bun:test';
import type { ReadingObservation } from '@rezics/operations/reading-report';
import { finishReadingTaste, mergeReadingTaste, readReadingTaste, readReadingTastePage } from '../src/reading-taste.ts';
import { json, recordingClient } from './recording-client.ts';

const year = 2026;
function answer(mood: string[], pace: string[], score: number | null = null): ReadingObservation {
  return {
    key: crypto.randomUUID(),
    title: null,
    editionCaption: null,
    purchased: null,
    repetition: null,
    comparison: null,
    month: null,
    day: null,
    pages: null,
    seconds: null,
    percent: null,
    totalPages: null,
    score,
    dimensions: null,
    feedback: { mood, pace, warning: [], focus: [], difficulty: [], reason: [] },
  };
}
function page(rows: ReadingObservation[], next: string | null, revision = 'initial') {
  return json(200, {
    year,
    cohort: 'read',
    detail: 'feedback',
    revision,
    rows,
    next,
    unsupported: 0,
    examined: Math.max(rows.length, 1),
  });
}

test('taste counts answered completions across sparse pages, with independent denominators and no score inference', async () => {
  const { client, sent } = recordingClient([
    page([answer(['dark'], ['slow'], 20)], 'skip'),
    page([], 'final'),
    page([answer(['hopeful'], [], 0), answer(['hopeful', 'funny'], []), answer([], ['fast']), answer([], [])], null),
  ]);
  expect(await readReadingTaste(client, year)).toEqual({
    year,
    basedOn: 4,
    moodAnswers: 3,
    paceAnswers: 2,
    moods: ['hopeful'],
    pace: null,
  });
  const last = new URL(sent[2]!.url);
  expect(last.pathname).toBe('/v1/libraryReadingReport');
  expect(Object.fromEntries(last.searchParams)).toEqual({
    year: String(year),
    cohort: 'read',
    detail: 'feedback',
    cursor: 'final',
  });
  expect(sent).toHaveLength(3);
});

test('changing history discards the partial suggestion and cancellation stops before another private read', async () => {
  const first = () => page([answer(['sad'], ['steady'])], 'more');
  const { client } = recordingClient([first(), page([], null, 'changed')]);
  await expect(readReadingTaste(client, year)).rejects.toMatchObject({ reason: 'changed' });
  const abort = new AbortController();
  const cancelled = recordingClient(() => {
    abort.abort();
    return first();
  });
  await expect(readReadingTaste(cancelled.client, year, abort.signal)).rejects.toThrow();
  expect(cancelled.sent).toHaveLength(1);
});

test('one private step returns counts only and a partial majority cannot become a suggestion', async () => {
  const cursor = 'step/+?=%2F';
  const { client, sent } = recordingClient([
    page([answer(['hopeful', 'hopeful'], ['steady'], 20), answer(['unrecognized'], [])], cursor),
    page([answer(['sad'], [], 0)], null),
  ]);
  const first = await readReadingTastePage(client, { year });
  expect(sent).toHaveLength(1);
  expect(first).toEqual({
    year,
    revision: 'initial',
    cursor: null,
    next: cursor,
    examined: 2,
    basedOn: 1,
    moodAnswers: 1,
    paceAnswers: 1,
    moodCounts: { hopeful: 1 },
    paceCounts: { steady: 1 },
  });
  const current = mergeReadingTaste(null, first);
  expect(finishReadingTaste(current)).toBeNull();
  const last = await readReadingTastePage(client, { year, cursor });
  expect(new URL(sent[1]!.url).searchParams.get('cursor')).toBe(cursor);
  expect(() => mergeReadingTaste(null, last)).toThrow();
  expect(() => mergeReadingTaste(current, first)).toThrow();
  expect(() => mergeReadingTaste(current, { ...last, year: year - 1 })).toThrow();
  const complete = mergeReadingTaste(current, last);
  expect(() => mergeReadingTaste(complete, last)).toThrow();
  expect(finishReadingTaste(complete)).toEqual({
    year,
    basedOn: 2,
    moodAnswers: 2,
    paceAnswers: 1,
    moods: [],
    pace: 'steady',
  });
});

test('a cycle through sparse pages stops before a repeated request can count a completion twice', async () => {
  const { client, sent } = recordingClient([
    page([], 'first'),
    page([answer(['moving'], [])], 'second'),
    page([], 'first'),
  ]);
  await expect(readReadingTaste(client, year)).rejects.toMatchObject({ reason: 'unavailable' });
  expect(sent).toHaveLength(3);
});
