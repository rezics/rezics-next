import { expect, test } from 'bun:test';
import { sameVndbResultRows, vndbResultJson, vndbResultRows } from './result-export';

const targetId = '11111111-1111-7111-8111-111111111111';
const state = { ordinal: 0, kind: 'entry-state', reviewId: 'state', targetId, status: 'applied' } as const;
const score = { ordinal: 0, kind: 'score', reviewId: 'score', targetId: null, status: 'unavailable' } as const;
const pending = { ordinal: 1, kind: 'entry-state', reviewId: 'pending', targetId, status: 'reviewed' } as const;
const remaining = { ordinal: 2, kind: 'score', reviewId: 'remaining', targetId: null, status: 'reviewed' } as const;
const snapshot: Parameters<typeof vndbResultRows>[0] = {
  outcomes: [
    { ordinal: 0, reviewId: 'state', status: 'applied' },
    { ordinal: 0, scoreReviewId: 'score', status: 'unavailable' },
  ],
  settledEffects: [state, score, { ...score, reviewId: 'another-review', targetId }],
  pendingEffects: [pending],
  unattemptedEffects: [pending, remaining],
  retryCommand: 'apply',
  busy: false,
  notice: { kind: 'unknown', command: { kind: 'apply', uploadId: 'private-upload', body: { rows: [] } } },
};

test('exports only current displayed VNDB effects and keeps nullable target and distinct outcome states', () => {
  const privateSnapshot = {
    ...snapshot,
    sourceXML: 'private original source',
    uploadId: 'private-upload',
  };
  const rows = vndbResultRows(privateSnapshot);
  const text = vndbResultJson(rows, 'deadline');
  expect(JSON.parse(text)).toEqual({
    provider: 'vndb',
    version: 1,
    scope: 'visible-results',
    stopped: 'deadline',
    results: [
      { ordinal: 0, effect: 'entry-state', reviewId: 'state', targetId, outcome: 'applied' },
      { ordinal: 0, effect: 'score', reviewId: 'score', targetId: null, outcome: 'unavailable' },
      { ordinal: 1, effect: 'entry-state', reviewId: 'pending', targetId, outcome: 'uncertain' },
      { ordinal: 2, effect: 'score', reviewId: 'remaining', targetId: null, outcome: 'unattempted' },
    ],
  });
  expect(text).not.toContain('private-upload');
  expect(text).not.toContain('private original source');
});

test('a refusal or an in-flight update changes the current result observation', () => {
  const unsettled = vndbResultRows(snapshot);
  const applying = vndbResultRows({ ...snapshot, busy: true });
  const refused = vndbResultRows({ ...snapshot, notice: { kind: 'rejected', status: 409 } });
  expect(applying[2]?.status).toBe('applying');
  expect(refused[2]?.status).toBe('refused');
  expect(sameVndbResultRows(unsettled, vndbResultRows(snapshot))).toBe(true);
  expect(sameVndbResultRows(unsettled, refused)).toBe(false);
  expect(sameVndbResultRows(applying, refused)).toBe(false);
});
