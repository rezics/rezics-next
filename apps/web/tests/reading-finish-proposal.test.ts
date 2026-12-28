import { expect, test } from 'bun:test';
import { initialDraft, propose, type Selection } from '../src/library/activity/reading-finish/proposal';
import type { Shelf } from '../src/library/activity/reading-finish/port';

const subjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000042';
const versionSubjectId = '0192f3a0-6c1e-7b2a-9d4e-000000000043';
const sessionId = '0192f3a0-6c1e-7b2a-9d4e-000000000044';
const incarnationId = '0192f3a0-6c1e-7b2a-9d4e-000000000045';
const shelf: Shelf = {
  entry: { subjectId, revision: 7, incarnationId, state: 'in_progress', audience: 'private' },
  stateOptions: [{ id: 'completed', label: { text: 'Finished', lang: 'en' } }],
};

test('a dated reread preserves independent private fields and never proposes a shelf change by default', () => {
  const selection: Selection = {
    session: {
      id: sessionId,
      revision: 5,
      subjectId,
      versionSubjectId,
      subject: null,
      versionSubject: null,
      mode: 'scalar_amount',
      unit: 'page',
      state: 'active',
      amount: '55',
      total: null,
      completedUnitCount: 0,
      locator: null,
      position: null,
      startedAt: '2024-01-04T12:00:00.000Z',
      completedAt: null,
    },
    journal: {
      sessionId,
      revision: 2,
      startDate: { year: 2024 },
      finishDate: null,
      assessment: { units: 0, meaningRevision: 1 },
      reflection: 'Still thinking about that map.',
    },
  };
  const draft = { ...initialDraft(selection, shelf, 'public'), date: '2024-02' };
  expect(draft.score).toBe('0');
  const change = propose(subjectId, selection, shelf, draft);
  if (typeof change === 'string') throw new Error(change);
  expect(change.shelf).toBeUndefined();
  expect(change.reading.existing).toEqual({ sessionId, revision: 5 });
  expect(change.reading.versionSubjectId).toBe(versionSubjectId);
  expect(change.reading.journal).toEqual({ revision: 2, finishDate: { year: 2024, month: 2 } });
  expect(propose(subjectId, selection, shelf, { ...draft, score: '' })).toBe('score');
  expect(propose(subjectId, selection, shelf, { ...draft, reflection: '' })).toBe('reflection');
});

test('an explicit shelf change uses the observed audience and incarnation on the reviewed Subject', () => {
  const draft = initialDraft(null, shelf, 'public');
  expect(draft.date).toBe('');
  const change = propose(subjectId, null, shelf, { ...draft, date: '2021', state: 'completed', score: '0' });
  if (typeof change === 'string') throw new Error(change);
  expect(change.reading.existing).toBeUndefined();
  expect(change.reading.journal).toEqual({ revision: 0, finishDate: { year: 2021 }, assessment: { units: 0 } });
  expect(change.shelf).toMatchObject({
    subjectId,
    revision: 7,
    incarnationId,
    exactSubject: true,
    state: 'completed',
    audience: 'private',
  });
  expect(new Set([...Object.values(change.reading.keys), change.shelf?.idempotencyKey]).size).toBe(4);
});
