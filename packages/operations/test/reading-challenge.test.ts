import { expect, test } from 'bun:test';
import {
  checkReadingChallenge,
  readingNote,
  readingStop,
  readingTarget,
  spoilerReadiness,
  validPassageCoordinates,
  type ChallengeSelection,
  type ChallengePoint,
  type ReadingStop,
} from '../src/resource.ts';

const first = '01a17a3b-6e78-73b5-9efd-f4cc070cc9f0';
const repeat = '01a17a3b-6e78-73b5-9efd-f4cc070cc9f1';
const subject = '01a17a3b-6e78-73b5-9efd-f4cc070cc9f2';
const collectionId = '01a17a3b-6d8f-71f2-a0f8-f4ccbb7c7ba2';
const challenge = { members: [first, repeat], minimum: 1 };
const selection: ChallengeSelection = { ...challenge, collectionId, anchor: first };
const target = { family: 'subject', id: subject } as const;
const assignment = { day: '2027-01-01', chapter: 'The same chapter', prompt: '', challenge };
const stop = readingStop(collectionId, { id: first, target }, assignment)!;
const saved = { ...stop, finished: true };
const signal = new AbortController().signal;

test('a repeated assignment has its own completion even after the dates change', async () => {
  const read = async (_collection: string, id: string) => ({
    stop: readingStop(collectionId, { id, target }, { ...assignment, day: '2027-03-01' })!,
    revision: 5,
    challenge,
  });
  const report = await checkReadingChallenge(selection, [saved], read, signal);
  expect(report.state).toBe('complete');
  expect(report.entries.map((row) => row.finished)).toEqual([true, false]);
  const personal = await checkReadingChallenge(
    { collectionId, members: [first, repeat], minimum: 2 },
    [saved],
    read,
    signal,
  );
  expect(personal.state).toBe('active');
});

test('an omitted, replaced or inconsistent point cannot confirm even a partial threshold', async () => {
  const anchor = { revision: 3, challenge, stop };
  async function state(other?: ChallengePoint<ReadingStop>, minimum = 1) {
    const report = await checkReadingChallenge(
      selection,
      [saved],
      async (_collection, id) => (id === first ? { ...anchor, challenge: { ...challenge, minimum } } : other),
      signal,
    );
    return report.state;
  }
  expect(await state()).toBe('unavailable');
  expect(await state(anchor)).toBe('unavailable');
  const other = { ...anchor, stop: { ...stop, id: repeat } };
  expect(await state({ ...other, revision: 4 })).toBe('changed');
  expect(await state(other, 2)).toBe('changed');
  await expect(
    checkReadingChallenge({ ...selection, members: [first, first] }, [saved], async () => anchor, signal),
  ).rejects.toThrow();
});

test('the pinned release, paragraph and exact placement each bind a spoiler decision', () => {
  const href =
    '/en/books/' +
    first +
    '/read?view=chapter&release=' +
    repeat +
    '&occurrence=' +
    subject +
    '&bodyPost=' +
    first +
    '&bodyRevision=' +
    repeat +
    '&bodySha256=' +
    '3'.repeat(64);
  const passage = { index: 7, total: 20, href };
  const source = { ...assignment, passage, discussion: { thread: first, post: repeat } };
  const note = readingNote(source);
  expect(readingTarget(note)).toEqual(source);
  expect(readingTarget(note.replace('7/20@', '21/20@'))).toBeUndefined();
  expect(readingTarget(note.replace(href, href + '&returnCursor=private'))).toBeUndefined();
  const point = readingStop(collectionId, { id: first, target }, source)!;
  expect(validPassageCoordinates(point.passage!)).toBe(true);
  expect(point.passage).not.toContain('/books/');
  const mark = { ...point, finished: true };
  for (const current of [
    stop,
    { ...point, id: repeat },
    { ...point, placement: subject },
    readingStop(collectionId, { id: first, target }, { ...source, passage: { ...passage, index: 6 } }),
    readingStop(
      collectionId,
      { id: first, target },
      { ...source, passage: { ...passage, href: href.replace('release=' + repeat, 'release=' + subject) } },
    ),
  ])
    expect(spoilerReadiness({ kind: 'stop', current, saved: mark })).toBe('unknown');
  expect(spoilerReadiness({ kind: 'stop', current: point, saved: mark })).toBe('ready');
});
