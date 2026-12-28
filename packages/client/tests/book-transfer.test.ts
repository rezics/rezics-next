import { expect, test } from 'bun:test';
import {
  applyBookBatch,
  bookChoice,
  bookLookup,
  bookTransferBatches,
  parseBookTransfer,
  previewBookBatch,
  reliableBookChoices,
  selectBookFields,
  type BookMatch,
} from '@rezics/client/book-transfer';
import { json, recordingClient } from './recording-client.ts';

const targetId = '019a1b2c-3d4e-7f00-8a00-000000000001';
const sessionId = '019a1b2c-3d4e-7f00-8a00-000000000002';
const row = parseBookTransfer(
  'Title,Authors,ISBN/UID,Read Status,Last Date Read,Star Rating,Tags,Review,Owned?\n' +
    'The shore,Sam,9780306406157,read,2024/02/29,4.25,summer,Personal notes,Yes',
).rows[0]!;
const lookup = bookLookup(row);
const candidate = {
  id: targetId,
  label: row.title,
  existingState: null,
  states: [{ id: 'completed', label: 'Read' }],
};
const match: BookMatch = { ordinal: 0, basis: 'isbn', match: 'exact', candidates: [candidate] };
const choice = reliableBookChoices([row], [match]).get(0)!;
const omit = { completions: false, ratings: false, reviews: false, labels: false };
const preview = (existing = false) =>
  json(200, {
    after: -1,
    total: 1,
    next: null,
    rows: [
      {
        ...lookup,
        ...match,
        rowToken: 'short-lived',
        duplicateOf: null,
        candidates: [{ ...candidate, existingState: existing ? 'completed' : null }],
      },
    ],
  });

test('catalogue matching projects only five cells and bulk review excludes ambiguity across windows', async () => {
  const { client, sent } = recordingClient([preview(), preview(true)]);
  const reviewed = await previewBookBatch(client, [lookup]);
  expect(reviewed).toEqual([match]);
  expect(await sent[0]!.json()).toEqual({
    csv: 'Title,Author,ISBN,ISBN13,Exclusive Shelf\r\n"The shore","Sam","","9780306406157","read"',
    after: -1,
  });
  const onlyStatus = selectBookFields(row, choice, omit);
  expect(onlyStatus).toEqual({ lookup, choice, journal: null, labels: [] });
  expect(await applyBookBatch(client, { confirmed: true, rows: [onlyStatus] })).toEqual([
    { ordinal: 0, targetId, entry: 'kept', history: null, labels: null },
  ]);
  expect(sent.map((request) => new URL(request.url).pathname)).toEqual(
    Array(2).fill('/v1/libraryImports/goodreads:preview'),
  );
  const other = { ...row, ordinal: 8, isbn13: '9780804429573' };
  expect(reliableBookChoices([row, other], [match, { ...match, ordinal: 8 }]).size).toBe(0);
  for (const unsafe of [
    { ...match, basis: 'title' as const },
    { ...match, match: 'incomplete' as const },
    { ...match, candidates: [{ ...candidate, label: 'Another title' }] },
    { ...match, candidates: [{ ...candidate, existingState: 'planned' }] },
  ])
    expect(reliableBookChoices([row], [unsafe]).size).toBe(0);
  expect(bookChoice({ ...match, basis: 'title' }, targetId, 'completed')?.automatic).toBe(false);
});

const active = {
  id: sessionId,
  subjectId: targetId,
  versionSubjectId: null,
  mode: 'scalar_amount',
  unit: 'page',
  state: 'active',
  revision: 1,
};
const completed = {
  ...active,
  state: 'completed',
  revision: 2,
  completedAt: '2026-01-01T00:00:00Z',
  presentation: { meaning: 'known', recording: { state: 'supported' } },
};
const blank = {
  sessionId,
  revision: 0,
  startDate: null,
  finishDate: null,
  assessment: { meaningRevision: 1, units: null },
  reflection: null,
};
const saved = {
  ...blank,
  revision: 1,
  finishDate: row.finishDate,
  assessment: { meaningRevision: 1, units: 17 },
  reflection: row.reflection,
};
const page = () => json(200, { next: null, hasVersionHistory: false, progressSessions: [completed] });
const done = () => json(200, { progressSession: completed });

test('a linked reading or unavailable version check holds new readings, resumed starts and supplements', async () => {
  const selected = selectBookFields(row, choice, { ...omit, completions: true, ratings: true });
  for (const history of [
    { progressSessions: [], hasVersionHistory: true },
    { progressSessions: [active], hasVersionHistory: true },
    { progressSessions: [completed], hasVersionHistory: true },
    { progressSessions: [] },
  ]) {
    const { client, sent } = recordingClient([preview(true), json(200, { next: null, ...history })]);
    expect(await applyBookBatch(client, { confirmed: true, rows: [selected] })).toMatchObject([
      { entry: 'kept', history: { outcome: 'conflict', sessionId: null } },
    ]);
    expect(sent).toHaveLength(2);
    const query = new URL(sent[1]!.url).searchParams;
    expect(query.get('subjectId')).toBe(targetId);
    expect(query.get('checkHistory')).toBe('VERSION');
  }
});

test('a missing score uses a guarded supplement and confirming it again makes no journal write', async () => {
  const score = selectBookFields(row, choice, { ...omit, ratings: true });
  const command = { confirmed: true as const, rows: [score] };
  const dated = { ...blank, revision: 1, finishDate: row.finishDate };
  const scored = () => json(200, { journal: { ...dated, revision: 2, assessment: saved.assessment } });
  const { client, sent } = recordingClient([
    preview(true),
    page(),
    json(200, { journal: dated }),
    done(),
    json(200, { journal: { sessionId, changed: true, revision: 2 } }),
    scored(),
    done(),
    preview(true),
    page(),
    scored(),
    done(),
  ]);
  for (const outcome of ['verified', 'present'])
    expect(await applyBookBatch(client, command)).toMatchObject([{ history: { outcome, sessionId } }]);
  const writes = sent.filter((request) => request.method === 'PATCH');
  expect(writes).toHaveLength(1);
  expect(await writes[0]!.json()).toEqual({ revision: 1, onlyIfNoOtherHistory: true, assessment: { units: 17 } });
});

test('a score alone can never authorize a new reading, replace a score or carry private text', async () => {
  const score = selectBookFields(row, choice, { ...omit, ratings: true });
  const command = { confirmed: true as const, rows: [score] };
  expect(score.journal).toMatchObject({ complete: false, reflection: null, units: 17 });
  const { client, sent } = recordingClient([
    preview(true),
    json(200, { progressSessions: [], next: null, hasVersionHistory: false }),
    preview(true),
    page(),
    json(200, { journal: { ...saved, assessment: { meaningRevision: 1, units: 10 } } }),
    done(),
  ]);
  for (let i = 0; i < 2; i++)
    expect(await applyBookBatch(client, command)).toMatchObject([{ history: { outcome: 'conflict' } }]);
  expect(sent.every((req) => req.method === 'GET' || req.url.endsWith(':preview'))).toBe(true);
  const labels = Array.from({ length: 9 }, (_, i) => 'Label ' + i);
  expect(bookTransferBatches([{ ...score, labels }])).toEqual([
    [{ ...score, labels: labels.slice(0, 8) }],
    [{ ...score, journal: null, labels: labels.slice(8) }],
  ]);
});
