import { expect, mock, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { vndbReviewHref, vndbReviewSearch } from './address';
import { createVndbJourney } from './controller';
import type { VndbCommand, VndbPage, VndbPort, VndbRow } from './contract';
import { m } from '../../paraglide/messages.js';
import { VndbPendingReview } from './pending';

mock.module('cloudflare:workers', () => ({ env: {} }));
const { VndbRowReview } = await import('./row');

const uploadId = '00000000-0000-4000-8000-000000000001';
const targetId = '00000000-0000-4000-8000-000000000002';
const reviewId = '00000000-0000-4000-8000-000000000003';
const address = { uploadId, offset: 0 };

// Authored native-format controls, not a real person's export or seeded acceptance.
function authoredRow(ordinal = 0): VndbRow {
  return {
    ordinal,
    kind: 'vn',
    identifier: { provider: 'vndb', kind: 'vn', value: 'v123' },
    title: 'Authored control',
    labels: ['Playing'],
    suggestedRole: 'active',
    fields: {},
    evidence: {},
    retainedReason: '',
    match: { status: 'unmatched', candidates: [] },
    target: null,
    decision: null,
    scoreDecision: null,
    consumptionDateReview: null,
    consumptionDateOutcome: null,
    nativeScore: {
      question: null,
      currentVote: { state: 'unavailable' },
      sourceReason: 'Retained source',
      exactUnits: null,
      admission: { status: 'unavailable', reason: 'native-question-unavailable' },
    },
    fieldsTreatment: { state: 'review', score: 'retained', other: 'retained' },
  };
}

function setup(rows: VndbRow[], overrides: Partial<VndbPort> = {}) {
  const calls: VndbCommand[] = [];
  const unavailable = async () => ({ kind: 'unavailable' as const, status: 503 });
  const page: VndbPage = {
    uploadId,
    state: 'active',
    expiresAt: '2099-01-01T00:00:00Z',
    total: rows.length,
    rows,
    next: null,
  };
  const controller = new AbortController();
  const journey = createVndbJourney({
    visit: {
      subject: targetId,
      csrfToken: 'authored',
      controller,
      current: () => !controller.signal.aborted,
      retire: () => controller.abort(),
    },
    port: {
      preview: async (command) => {
        calls.push(command);
        return unavailable();
      },
      page: async (command) => {
        calls.push(command);
        return { kind: 'page', value: page };
      },
      review: unavailable,
      apply: unavailable,
      source: unavailable,
      cancel: unavailable,
      delete: async (command) => {
        calls.push(command);
        return unavailable();
      },
      ...overrides,
    },
  });
  return { journey, calls, page };
}

test('a bounded review address contains only the upload identity and page offset', () => {
  const href = new URL(vndbReviewHref({ uploadId, offset: 8 }), 'https://example.invalid');
  expect(vndbReviewSearch(Object.fromEntries(href.searchParams))).toEqual({ uploadId, offset: 8 });
  expect(vndbReviewSearch({})).toEqual({});
  for (const input of [
    { uploadId: 'v123' },
    { uploadId, offset: -1 },
    { uploadId, offset: 5000 },
    { uploadId, offset: 0.5 },
    { uploadId, offset: [] },
    { offset: 0 },
  ])
    expect(() => vndbReviewSearch(input)).toThrow('Invalid VNDB review address');
});

function stateRow(status: 'reviewed' | 'applied'): VndbRow {
  const source = authoredRow();
  source.decision = {
    reviewId,
    status,
    targetId,
    state: 'playing',
    baseline: null,
    replace: false,
    action: 'state',
    progress: null,
  };
  return source;
}

test('reopening reads retained decisions without another upload or mutation and restores known state results', async () => {
  const completed = stateRow('applied');
  const { journey, calls } = setup([completed, authoredRow(1)]);
  const snap = await journey.reopen(address);
  expect(calls).toEqual([{ kind: 'page', ...address }]);
  expect(snap.outcomes).toEqual([{ ordinal: 0, reviewId, status: 'applied' }]);
  expect(snap.page?.rows[0]?.decision?.progress).toBeNull();
  expect(snap.settledEffects[0]?.targetId).toBe(targetId);
  expect(snap.selectedEffects).toBe(0);
  expect(snap.page?.rows[1]?.match.status).toBe('unmatched');
  expect(snap.reviewCurrent).toBe(true);
});

test('a reopened in-flight decision reconciles the original review and freezes an unknown apply retry', async () => {
  const source = authoredRow();
  source.decision = {
    reviewId,
    status: 'applying',
    targetId,
    state: 'playing',
    baseline: null,
    replace: true,
    action: 'state',
    progress: null,
  };
  const attempts: VndbCommand[] = [];
  const { journey } = setup([source], {
    apply: async (command) => {
      attempts.push(command);
      return attempts.length === 1
        ? { kind: 'unknown', command }
        : {
            kind: 'applied',
            value: { uploadId, outcomes: [{ ordinal: 0, reviewId, status: 'applied', progress: null }], stopped: null },
          };
    },
  });
  expect((await journey.reopen(address)).selectedEffects).toBe(1);
  journey.openConfirm();
  expect((await journey.confirm()).retryCommand).toBe('apply');
  expect((await journey.reopen({ uploadId, offset: 8 })).retryCommand).toBe('apply');
  const snap = await journey.retryUnknown();
  expect(attempts[0]).toBe(attempts[1]);
  expect(attempts[1]).toEqual({ kind: 'apply', uploadId, body: { rows: [{ ordinal: 0, reviewId }] } });
  expect(snap.applied).toBe(1);
});

test('a paused import waits for an unknown cancellation and resumes only on request after refusal', async () => {
  let applies = 0;
  let cancellations = 0;
  const { journey } = setup([stateRow('reviewed')], {
    apply: async () => ({
      kind: 'applied',
      value:
        ++applies === 1
          ? { uploadId, outcomes: [], stopped: 'deadline' }
          : { uploadId, outcomes: [{ ordinal: 0, reviewId, status: 'applied', progress: null }], stopped: null },
    }),
    cancel: async (command) =>
      ++cancellations === 1 ? { kind: 'unknown', command } : { kind: 'conflict', status: 409 },
  });
  await journey.reopen(address);
  journey.openConfirm();
  expect((await journey.confirm()).stopped).toBe('deadline');
  expect((await journey.cancelAdmission()).retryCommand).toBe('cancel');
  expect((await journey.resume()).stopped).toBe('deadline');
  expect((await journey.retryUnknown()).notice?.kind).toBe('conflict');
  expect(applies).toBe(1);
  expect((await journey.resume()).applied).toBe(1);
  expect(applies).toBe(2);
});

test('a refused read hides private rows and a missing address allows a fresh preview without first deleting it', async () => {
  for (const failure of [
    { kind: 'not-found', status: 404 },
    { kind: 'denied', status: 403 },
    { kind: 'unavailable', status: 503 },
  ] as const) {
    const { journey, calls } = setup([], { page: async () => failure });
    const snap = await journey.reopen(address);
    expect(snap.notice).toEqual(failure);
    expect(snap.page).toBeNull();
    expect(snap.rows).toEqual([]);
    expect(snap.reviewCurrent).toBe(false);
    expect(calls).toEqual([]);
    if (failure.kind === 'not-found') {
      expect(snap.uploadId).toBeNull();
      await journey.preview('<vndb/>');
      expect(calls.map((command) => command.kind)).toEqual(['preview']);
    }
  }
});

test('reopen reconciles deliberate zero votes and restores acknowledged score results', async () => {
  const source = authoredRow();
  source.scoreDecision = {
    reviewId,
    status: 'applying',
    targetId,
    action: 'vote',
    units: 0,
    question: {
      id: targetId,
      revision: 1,
      meaning: 'enjoyment',
      label: 'Enjoyment',
      grain: 'work',
      scale: { min: 0, max: 20, step: 1 },
      aggregateEffect: 'public-standard-aggregate',
    },
    currentVote: { state: 'absent' },
    consent: 'adopt-native-vote',
    sourceReason: 'deliberate units',
    nativeAdmission: 'conditional',
  };
  const commands: VndbCommand[] = [];
  const { journey } = setup([source], {
    apply: async (command) => {
      commands.push(command);
      return {
        kind: 'applied',
        value: { uploadId, outcomes: [{ ordinal: 0, scoreReviewId: reviewId, status: 'applied' }], stopped: null },
      };
    },
  });
  expect((await journey.reopen(address)).selectedEffects).toBe(1);
  journey.openConfirm();
  expect((await journey.confirm()).applied).toBe(1);
  expect(commands).toEqual([{ kind: 'apply', uploadId, body: { rows: [{ ordinal: 0, scoreReviewId: reviewId }] } }]);
  source.scoreDecision.status = 'applied';
  const restored = await setup([source]).journey.reopen(address);
  expect(restored.outcomes).toEqual([{ ordinal: 0, scoreReviewId: reviewId, status: 'applied' }]);
  expect(restored.settledEffects[0]?.targetId).toBe(targetId);
  expect(restored.selectedEffects).toBe(0);
});

test('journey propagates internal defects and releases busy state', async () => {
  for (const error of [new Error('internal defect'), new TypeError('internal defect')]) {
    const { journey } = setup([], {
      page: async () => {
        throw error;
      },
    });
    await expect(journey.reopen(address)).rejects.toBe(error);
    expect(journey.snapshot().busy).toBe(false);
    expect(journey.snapshot().retryCommand).toBeNull();
  }
});

test('review keeps an explicit unmatched target selectable only while native readback discloses it', async () => {
  const source = authoredRow();
  source.decision = {
    reviewId,
    status: 'reviewed',
    targetId,
    state: 'playing',
    baseline: null,
    replace: false,
    action: 'state',
    progress: null,
  };
  source.target = { targetId, states: [{ id: 'playing', labels: { en: 'Playing' } }], baseline: null };
  const render = () =>
    renderToStaticMarkup(
      createElement(VndbRowReview, {
        row: source,
        busy: false,
        onReview: () => {},
      }),
    );
  const withTarget = render();
  expect(withTarget).toContain(m.library_vndb_use_reviewed_target());
  expect(withTarget).toContain('v123');
  source.target = null;
  expect(render()).not.toContain(m.library_vndb_use_reviewed_target());
  const { journey, page } = setup([source, authoredRow(1)]);
  page.total = 10;
  page.next = 2;
  const snap = await journey.reopen(address);
  expect(renderToStaticMarkup(createElement(VndbPendingReview, { snap }))).toContain(
    m.library_vndb_rows_pending({ count: 1, unseen: 8 }),
  );
});

test('an explicit match refreshes the native target and vote without replacing the acknowledged review', async () => {
  const source = authoredRow();
  const decision = {
    reviewId,
    status: 'reviewed' as const,
    targetId,
    state: 'playing',
    baseline: null,
    replace: false,
    action: 'state' as const,
    progress: null,
  };
  const commands: VndbCommand[] = [];
  const { journey, page } = setup([source], {
    review: async (command) => {
      commands.push(command);
      page.rows = [
        {
          ...source,
          decision,
          target: { targetId, states: [{ id: 'playing', labels: { en: 'Playing' } }], baseline: null },
          nativeScore: {
            ...source.nativeScore,
            currentVote: { state: 'set', units: 0, revision: 2, at: '2026-11-06T00:00:00Z' },
          },
        },
      ];
      return { kind: 'reviewed', value: decision };
    },
  });
  await journey.reopen(address);
  const snap = await journey.review({ ordinal: 0, action: 'state', targetId, state: 'playing', replace: false });
  expect(commands).toHaveLength(1);
  expect(snap.page?.rows[0]?.target?.targetId).toBe(targetId);
  expect(snap.page?.rows[0]?.nativeScore.currentVote).toMatchObject({ state: 'set', units: 0 });
  expect(snap.page?.rows[0]?.match.status).toBe('unmatched');
  expect(snap.page?.rows[0]?.decision).toEqual(decision);
  expect(snap.page?.rows[0]?.decision?.progress).toBeNull();
  expect(snap.selectedEffects).toBe(1);
});

test('a changed rating question or vote revision withdraws only the vote on a fresh read', async () => {
  const { vndbLifecycleReviewedRow } = await import('./lifecycle');
  for (const change of ['question', 'vote'] as const) {
    const row = vndbLifecycleReviewedRow();
    const score = row.scoreDecision;
    if (!score || !('action' in score)) throw new Error('Expected a saved vote');
    const vote = { state: 'set' as const, units: 0, revision: 4, at: '2026-11-04T00:01:00Z' };
    row.scoreDecision = { ...score, currentVote: vote };
    row.nativeScore = {
      ...row.nativeScore,
      currentVote: change === 'vote' ? { ...vote, revision: 5 } : vote,
      question: change === 'question' ? { ...score.question, revision: score.question.revision + 1 } : score.question,
    };
    const snap = await setup([row]).journey.reopen(address);
    expect(snap.unattemptedEffects.map((effect) => effect.kind)).toEqual(['entry-state']);
    expect(snap.rows[0]?.scoreDecision).toBeNull();
    expect(snap.scoreNotices[0]?.reason).toBe(
      change === 'question' ? 'native-score-basis-changed' : 'native-current-vote-changed',
    );
  }
});

test('refused VNDB replacement cannot restore its former vote from the same upload', async () => {
  const { vndbLifecycleReviewedRow } = await import('./lifecycle');
  const row = vndbLifecycleReviewedRow();
  const { journey } = setup([row]);
  expect((await journey.reopen(address)).selectedEffects).toBe(2);
  const refused = await journey.review({
    ordinal: 0,
    action: 'score',
    targetId,
    questionId: row.nativeScore.question!.id,
    questionRevision: row.nativeScore.question!.revision,
    selection: { kind: 'vote', units: 0 },
    consent: 'adopt-native-vote',
  });
  expect(refused.notice?.kind).toBe('unavailable');
  expect((await journey.loadPage(0)).page?.rows[0]?.scoreDecision).toBeNull();
  const current = await journey.reopen(address);
  expect(current.unattemptedEffects.map((effect) => effect.kind)).toEqual(['entry-state']);
  expect(row.scoreDecision?.status).toBe('reviewed');
  await journey.review({ ordinal: 0, action: 'skip' });
  expect((await journey.loadPage(0)).selectedEffects).toBe(0);
});

test('a changed match does not keep the former target or vote while its page is unavailable', async () => {
  const { vndbLifecycleReviewedRow } = await import('./lifecycle');
  const row = vndbLifecycleReviewedRow();
  const next = { ...row.decision!, targetId: crypto.randomUUID(), reviewId: crypto.randomUUID() };
  let refreshed = false;
  const { journey, page } = setup([row], {
    review: async () => ({ kind: 'reviewed', value: next }),
    page: async () => {
      if (refreshed) return { kind: 'unavailable', status: 503 };
      refreshed = true;
      return { kind: 'page', value: page };
    },
  });
  await journey.reopen(address);
  const current = await journey.review({
    ordinal: 0,
    action: 'state',
    targetId: next.targetId,
    state: 'playing',
    replace: false,
  });
  expect(current.page?.rows[0]).toMatchObject({ target: null, scoreDecision: null, decision: next });
  expect(current.unattemptedEffects.map((effect) => effect.targetId)).toEqual([next.targetId]);
});
