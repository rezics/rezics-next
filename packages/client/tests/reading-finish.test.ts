import { expect, test } from 'bun:test';
import { finishReading, parseReadingFinishInput, type ReadingFinishInput } from '@rezics/client/reading-finish';
import { json, recordingClient } from './recording-client.ts';

const subjectId = '019a1b2c-3d4e-7f00-8a00-000000000001';
const versionSubjectId = '019a1b2c-3d4e-7f00-8a00-000000000002';
const sessionId = '019a1b2c-3d4e-7f00-8a00-000000000003';
const keys = { start: crypto.randomUUID(), complete: crypto.randomUUID(), journal: crypto.randomUUID() };
const target = { subjectId, versionSubjectId };
const base = {
  sessionId,
  startDate: null,
  finishDate: null,
  reflection: null,
  assessment: { meaningRevision: 1, units: null },
};
const session = (state: string, revision: number, status = 200) =>
  json(status, {
    progressSession: { ...target, id: sessionId, mode: 'scalar_amount', unit: 'page', state, revision },
  });

test('a lost journal reply replays the same reviewed import even when its session is already complete', async () => {
  const journal = {
    revision: 0,
    startDate: { year: 2023 },
    finishDate: { year: 2024, month: 2 },
    assessment: { units: 0 },
  };
  const input: ReadingFinishInput = { ...target, onlyIfNoHistory: true, keys, journal };
  const { client, sent } = recordingClient([
    session('active', 1, 201),
    session('active', 1),
    json(200, { journal: { ...base, revision: 0 } }),
    session('completed', 2),
    new Response(null, { status: 503 }),
    session('active', 1, 201),
    session('completed', 2),
    session('completed', 2),
    json(200, { journal: { sessionId, revision: 1, changed: true } }),
    json(200, { journal: { ...base, ...journal, revision: 1, assessment: { meaningRevision: 1, units: 0 } } }),
    session('completed', 2),
  ]);
  expect(await finishReading(client, input)).toEqual({ kind: 'uncertain', step: 'journal', sessionId });
  expect(await finishReading(client, input)).toEqual({ kind: 'verified', step: 'verify', sessionId });
  const writes = sent.filter((request) => request.method !== 'GET');
  const commands = [
    { ...target, mode: 'scalar_amount', unit: 'page', onlyIfNoHistory: true },
    { revision: 1, onlyIfNoOtherHistory: true },
    { ...journal, onlyIfNoOtherHistory: true },
  ];
  expect(await Promise.all(writes.map((request) => request.json()))).toEqual([...commands, ...commands]);
  const headers = [keys.start, keys.complete, keys.journal].map((key) => JSON.stringify(key));
  expect(writes.map((request) => request.headers.get('idempotency-key'))).toEqual([...headers, ...headers]);
});

test('a stale journal prevents completion and a newer correction invalidates a replayed receipt', async () => {
  const input = {
    ...target,
    existing: { sessionId, revision: 9 },
    keys,
    journal: { revision: 3, reflection: 'Again' },
  };
  const { client, sent } = recordingClient([
    session('active', 9),
    json(200, { journal: { ...base, revision: 4 } }),
    session('completed', 10),
    session('completed', 10),
    json(200, { journal: { sessionId, revision: 4, changed: true } }),
    json(200, { journal: { ...base, reflection: 'Again', startDate: { year: 2021 }, revision: 5 } }),
  ]);
  expect(await finishReading(client, input)).toEqual({ kind: 'changed', step: 'complete', sessionId });
  expect(sent.every((request) => request.method === 'GET')).toBe(true);
  expect(await finishReading(client, input)).toEqual({ kind: 'changed', step: 'verify', sessionId });
  expect(await sent.find((request) => request.method === 'PATCH')?.json()).toEqual(input.journal);
});

test('invalid dates, clears and ambiguous command keys cannot start a reading', async () => {
  const input = { ...target, keys, journal: { revision: 0 } };
  const { client, sent } = recordingClient();
  const journal = { revision: 0, finishDate: { year: 2023, month: 2, day: 29 } };
  expect((await finishReading(client, { ...input, journal })).kind).toBe('refused');
  expect(sent).toHaveLength(0);
  expect(parseReadingFinishInput({ ...input, journal: { revision: 0, reflection: null } })).toBeNull();
  expect(parseReadingFinishInput({ ...input, keys: { ...keys, complete: keys.start } })).toBeNull();
});

test('finishing an existing read must preserve the private reflection even if the finish date matches', async () => {
  const finishDate = { year: 2024, month: 2, day: 29 };
  const { client } = recordingClient([
    session('active', 6),
    json(200, { journal: { ...base, reflection: 'First impression', revision: 2 } }),
    session('completed', 7),
    json(200, { journal: { sessionId, revision: 3, changed: true } }),
    json(200, { journal: { ...base, finishDate, revision: 3 } }),
    session('completed', 7),
  ]);
  const result = await finishReading(client, {
    ...target,
    keys,
    existing: { sessionId, revision: 6 },
    journal: { revision: 2, finishDate },
  });
  expect(result).toEqual({ kind: 'changed', step: 'verify', sessionId });
});
