import { expect, test } from 'bun:test';
import {
  parseReaderPosition,
  readerEditionId,
  reviewReaderPosition,
  type ReaderPositionSession,
} from '@rezics/progress';

const locator = {
  href: 'text/chapter.xhtml?private=value',
  type: 'application/xhtml+xml',
  locations: { progression: 0.93, totalProgression: 0.402375, position: 721 },
  text: { highlight: 'private excerpt' },
};

const media = {
  libraryItemId: 'li_7',
  episodeId: null,
  currentTime: 723.9,
  duration: 1447.8,
  progress: 0.5,
  lastUpdate: 1704067200000,
};

test('a single Readium locator supplies only the publication fraction and omits the resource and excerpt', () => {
  expect(parseReaderPosition(JSON.stringify(locator))).toEqual({
    source: 'Readium',
    reference: 'application/xhtml+xml',
    percent: '40.24',
    updatedAt: null,
  });
  for (const locations of [{ progression: 1, position: 99 }, { totalProgression: 1.1 }, { totalProgression: '0' }])
    expect(parseReaderPosition(JSON.stringify({ ...locator, locations }))).toBeNull();
  expect(parseReaderPosition(JSON.stringify({ ...locator, title: '雪'.repeat(22_000) }))).toBeNull();
});

test('a single calibre row carries a Kobo percentage, never elapsed time or a second book', () => {
  const row = {
    id: 42,
    uuid: 'a0167035-018c-4aa1-b153-7333afbf7065',
    '*koboreadpct': 57,
    '*kobolastread': '2026-12-20T20:40:00+00:00',
  };
  expect(parseReaderPosition(JSON.stringify([row]))).toEqual({
    source: 'calibre',
    reference: '42 · ' + row.uuid,
    percent: '57',
    updatedAt: '2026-12-20T20:40:00.000Z',
  });
  for (const data of [[row, row], [{ ...row, title: 'Private' }], [{ ...row, '*kobolastread': 'None' }]])
    expect(parseReaderPosition(JSON.stringify(data))).toBeNull();
});

test('Audiobookshelf keeps elapsed time separate from percent and rejects episodes and invalid offsets', () => {
  expect(parseReaderPosition(JSON.stringify(media))).toEqual({
    source: 'Audiobookshelf',
    reference: 'li_7',
    percent: '50',
    second: '723',
    updatedAt: '2024-01-01T00:00:00.000Z',
  });
  for (const invalid of [{ episodeId: 'ep_1' }, { currentTime: 2000 }, { lastUpdate: 1e16 }, locator])
    expect(parseReaderPosition(JSON.stringify({ ...media, ...invalid }))).toBeNull();
});

const edition = { id: 'edition-a', type: 'bf:Instance' };
const presentation = {
  meaning: 'known',
  dimension: 'percent',
  recording: { state: 'supported', inputRules: { min: '0', max: '100', step: '0.01' } },
};
const session = {
  id: 'reread',
  revision: 3,
  state: 'active',
  mode: 'scalar_amount',
  subjectId: 'book',
  subject: { id: 'book', type: 'schema:Book' },
  versionSubjectId: edition.id,
  versionSubject: edition,
  unit: 'page',
  total: '300',
  amount: '12',
  measures: [
    { unit: 'page', total: '300', amount: '12' },
    { unit: 'percent', total: null, amount: '50.00', presentation },
  ],
} satisfies ReaderPositionSession;
const target = { sessionId: session.id, revision: 3, editionId: edition.id, unit: 'percent' } as const;

test('a whole-publication zero is a backwards proposal for the chosen measure, never a clear or automatic replay', () => {
  const position = parseReaderPosition(JSON.stringify(media))!;
  expect(reviewReaderPosition(position, session, target)?.change).toBe('same');
  const zero = parseReaderPosition(JSON.stringify({ ...locator, locations: { totalProgression: 0 } }))!;
  expect(reviewReaderPosition(zero, session, target)).toEqual({
    change: 'behind',
    amount: '0',
    saved: '50.00',
    measureId: 'percent',
    revision: 3,
  });
  for (const changed of [
    { state: 'completed' },
    { versionSubject: null },
    { versionSubjectId: 'edition-b' },
    { revision: 4 },
    { id: 'first-read' },
    { measures: [{ unit: 'percent', total: null, amount: null }] },
  ])
    expect(reviewReaderPosition(position, { ...session, ...changed }, target)).toBeNull();
});

test('a direct edition with a projected time field can accept seconds but never inferred track offsets', () => {
  const { measures: _, ...base } = session;
  const single = {
    ...base,
    subject: edition,
    subjectId: edition.id,
    versionSubjectId: null,
    versionSubject: null,
    unit: 'second',
    total: '1447',
    amount: null,
    dimension: 'elapsed_seconds',
    meaning: 'known',
    recordingState: 'supported',
    inputRules: { min: '0', step: '1' },
  };
  const elapsed = { ...target, unit: 'second' } as const;
  expect(readerEditionId(single)).toBe(edition.id);
  const audio = parseReaderPosition(JSON.stringify(media))!;
  expect(reviewReaderPosition(audio, single, elapsed)?.change).toBe('first');
  expect(reviewReaderPosition(audio, { ...single, total: '722' }, elapsed)).toBeNull();
  expect(reviewReaderPosition(audio, { ...single, recordingState: 'unsupported' }, elapsed)).toBeNull();
  expect(reviewReaderPosition(parseReaderPosition(JSON.stringify(locator))!, single, elapsed)).toBeNull();
});
