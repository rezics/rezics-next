import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeSubjectQueue } from './subject-queue-readout.mjs';

const consumer = 'subject.fixture.current';
const incarnation = 'physical-fixture-current';
const firstId = 'a8e6a3be-c746-423f-b925-1e3076aaa11a';
const secondId = 'c7a73968-e42d-48c5-8238-d6c3779077d9';

function sample(overrides = {}) {
  return { intervalMs: [100, 200], consumer, incarnation, books: [], ...overrides };
}

function book(id, home, position = '42') {
  return { id, home, birth: { epoch: 3, position } };
}

function settle(original, atMs, overrides = {}) {
  return {
    atMs,
    id: original.id,
    home: original.home,
    incarnation,
    epoch: original.birth.epoch,
    sourcePosition: '45',
    physicalVersion: '45',
    visibleTransactionId: 'e768e085-4251-4ed4-ad7f-8117cb68ac57',
    settledTransactionId: 'e768e085-4251-4ed4-ad7f-8117cb68ac57',
    ...overrides,
  };
}

function checkpoint(original, atMs, overrides = {}) {
  return {
    atMs,
    consumer,
    home: original.home,
    epoch: original.birth.epoch,
    position: original.birth.position,
    ...overrides,
  };
}

const phase = (state, from, to) => ({ state, intervalMs: [from, to] });

test('time occupancy uses distinct ready homes and retains unobserved gaps', () => {
  const result = summarizeSubjectQueue(
    sample({
      readiness: [
        { intervalMs: [90, 115], homes: [] },
        { intervalMs: [115, 130], homes: [7, 7] },
        { intervalMs: [130, 150], homes: [8, 7, 8] },
        { intervalMs: [160, 220], homes: [7, 9, 8, 7] },
      ],
    }),
  );
  assert.deepEqual(result.readiness, {
    zeroMs: 15,
    oneMs: 15,
    twoMs: 20,
    threeOrMoreMs: 40,
    unobservedMs: 10,
    shares: { zero: 0.15, one: 0.15, two: 0.2, threeOrMore: 0.4, unobserved: 0.1 },
  });
  assert.equal(summarizeSubjectQueue(sample()).readiness.unobservedMs, 100);
});

test('an independent home completes while the faulted Book is in recorded backoff', () => {
  const faulted = book(firstId, 7);
  const independent = book(secondId, 8);
  const first = {
    ...faulted,
    durableAtMs: 100,
    settlement: settle(faulted, 176),
    checkpoint: checkpoint(faulted, 180),
    phases: [
      phase('ready', 104, 108),
      phase('processing', 108, 120),
      phase('backoff', 120, 160),
      phase('processing', 161, 180),
    ],
  };
  const second = {
    ...independent,
    durableAtMs: 125,
    settlement: settle(independent, 147),
    checkpoint: checkpoint(independent, 152),
    phases: [phase('ready', 125, 130), phase('processing', 130, 152)],
  };
  const result = summarizeSubjectQueue(sample({ books: [first, second] }));
  assert.deepEqual(result.books, [
    {
      ...faulted,
      settlement: first.settlement,
      checkpoint: first.checkpoint,
      durableToSettlementMs: 76,
      durableToCheckpointMs: 80,
      phasesMs: { ready: 4, backoff: 40, processing: 31, unobserved: 5 },
    },
    {
      ...independent,
      settlement: second.settlement,
      checkpoint: second.checkpoint,
      durableToSettlementMs: 22,
      durableToCheckpointMs: 27,
      phasesMs: { ready: 5, backoff: 0, processing: 22, unobserved: 0 },
    },
  ]);
  assert.ok(second.checkpoint.atMs < first.phases[2].intervalMs[1]);
});

test('each frontier requires its own custody proof', () => {
  const faulted = book(firstId, 7);
  const independent = book(secondId, 8);
  const badSettlement = settle(faulted, 130, { physicalVersion: '46' });
  const goodCheckpoint = checkpoint(faulted, 140, { position: '46' });
  const goodSettlement = settle(independent, 150);
  const staleCheckpoint = checkpoint(independent, 160, { position: '41' });
  const result = summarizeSubjectQueue(
    sample({
      books: [
        { ...faulted, durableAtMs: 120, settlement: badSettlement, checkpoint: goodCheckpoint },
        { ...independent, durableAtMs: 145, settlement: goodSettlement, checkpoint: staleCheckpoint },
      ],
    }),
  );
  const [first, second] = result.books;
  assert.equal(first.settlement, null);
  assert.equal(first.durableToSettlementMs, null);
  assert.deepEqual(first.checkpoint, goodCheckpoint);
  assert.equal(first.durableToCheckpointMs, 20);
  assert.deepEqual(first.phasesMs, { ready: null, backoff: null, processing: null, unobserved: 20 });
  assert.deepEqual(second.settlement, goodSettlement);
  assert.equal(second.durableToSettlementMs, 5);
  assert.equal(second.checkpoint, null);
  assert.equal(second.durableToCheckpointMs, null);
  assert.deepEqual(second.phasesMs, { ready: null, backoff: null, processing: null, unobserved: null });
});

test('native checkpoint positions retain integer precision beyond the external version range', () => {
  const original = book(firstId, 7, '9007199254740993');
  const [observed] = summarizeSubjectQueue(
    sample({
      books: [
        {
          ...original,
          settlement: settle(original, 130, {
            sourcePosition: '9007199254740995',
            physicalVersion: '9007199254740995',
          }),
          checkpoint: checkpoint(original, 140, { position: '9007199254740992' }),
        },
      ],
    }),
  ).books;
  assert.equal(observed.settlement, null);
  assert.equal(observed.checkpoint, null);
  const current = checkpoint(original, 150);
  assert.deepEqual(
    summarizeSubjectQueue(sample({ books: [{ ...original, checkpoint: current }] })).books[0].checkpoint,
    current,
  );
});

test('matching coordinates and current incarnation matter even when versions and positions agree', () => {
  const original = book(firstId, 7);
  for (const mismatch of [
    { id: secondId },
    { home: 8 },
    { incarnation: 'physical-fixture-retired' },
    { epoch: 2 },
    { settledTransactionId: '4a80adce-fa9a-4d9a-8362-c14307838c41' },
  ]) {
    const [observed] = summarizeSubjectQueue(
      sample({ books: [{ ...original, settlement: settle(original, 120, mismatch) }] }),
    ).books;
    assert.equal(observed.settlement, null);
  }
  for (const mismatch of [{ consumer: 'subject.fixture.retired' }, { home: 8 }, { epoch: 2 }]) {
    const [observed] = summarizeSubjectQueue(
      sample({ books: [{ ...original, checkpoint: checkpoint(original, 130, mismatch) }] }),
    ).books;
    assert.equal(observed.checkpoint, null);
  }
});

test('censoring preserves observed phase time and does not turn missing phases into zeros', () => {
  const original = book(firstId, 7);
  const result = summarizeSubjectQueue(
    sample({
      books: [
        {
          ...original,
          durableAtMs: 95,
          phases: [phase('ready', 98, 105), phase('processing', 105, 112)],
          settlement: settle(original, 120),
          checkpoint: checkpoint(original, 130),
        },
      ],
    }),
  );
  const [observed] = result.books;
  assert.equal(observed.durableToSettlementMs, null);
  assert.equal(observed.durableToCheckpointMs, null);
  assert.deepEqual(observed.phasesMs, { ready: 5, backoff: null, processing: 7, unobserved: null });
});

test('first-observed frontiers preserve independent proof without supplying exact elapsed time', () => {
  const first = book(firstId, 7);
  const second = book(secondId, 8);
  const firstObserved = { timing: 'first-observed' };
  const firstSettlement = settle(first, 162, firstObserved);
  const secondCheckpoint = checkpoint(second, 150, firstObserved);
  const [observedSettlement, observedCheckpoint] = summarizeSubjectQueue(
    sample({
      books: [
        { ...first, durableAtMs: 110, settlement: firstSettlement, checkpoint: checkpoint(first, 140) },
        { ...second, durableAtMs: 120, settlement: settle(second, 130), checkpoint: secondCheckpoint },
      ],
    }),
  ).books;
  assert.deepEqual(observedSettlement.settlement, firstSettlement);
  assert.equal(observedSettlement.durableToSettlementMs, null);
  assert.equal(observedSettlement.durableToCheckpointMs, 30);
  assert.deepEqual(observedCheckpoint.checkpoint, secondCheckpoint);
  assert.equal(observedCheckpoint.durableToSettlementMs, 10);
  assert.equal(observedCheckpoint.durableToCheckpointMs, null);
  assert.equal(observedCheckpoint.phasesMs.unobserved, null);

  const checkpointBeforeReadback = checkpoint(first, 139, firstObserved);
  const [twoObservations] = summarizeSubjectQueue(
    sample({
      books: [
        {
          ...first,
          durableAtMs: 110,
          settlement: firstSettlement,
          checkpoint: checkpointBeforeReadback,
        },
      ],
    }),
  ).books;
  assert.deepEqual(twoObservations.settlement, firstSettlement);
  assert.deepEqual(twoObservations.checkpoint, checkpointBeforeReadback);
  assert.equal(twoObservations.durableToSettlementMs, null);
  assert.equal(twoObservations.durableToCheckpointMs, null);
});

test('enqueue brackets are retained only within the window and never supply a durable instant', () => {
  const original = book(firstId, 7);
  const report = (enqueueBracketMs) =>
    summarizeSubjectQueue(
      sample({
        books: [
          { ...original, enqueueBracketMs, settlement: settle(original, 130), checkpoint: checkpoint(original, 140) },
        ],
      }),
    ).books[0];

  for (const bracket of [
    [105, 120],
    [110, 110],
  ]) {
    const observed = report(bracket);
    assert.deepEqual(observed.enqueueBracketMs, bracket);
    assert.equal(observed.durableToSettlementMs, null);
    assert.equal(observed.durableToCheckpointMs, null);
  }
  for (const bracket of [undefined, [110], [90, 110], [110, 210], [110, 105], [110, Infinity]]) {
    assert.equal(Object.hasOwn(report(bracket), 'enqueueBracketMs'), false);
  }
});

test('qualified negative and positive reads give independent interval-censored ages', () => {
  const original = book(firstId, 7);
  const point = (previousNegativeReadStartedAtMs) => ({ timing: 'first-observed', previousNegativeReadStartedAtMs });
  const settlement = settle(original, 157, point(140));
  const covering = checkpoint(original, 147, point(125));
  const [observed] = summarizeSubjectQueue(
    sample({
      books: [{ ...original, enqueueBracketMs: [120, 130], durableAtMs: 125, settlement, checkpoint: covering }],
    }),
  ).books;
  assert.deepEqual(observed.settlement, settlement);
  assert.deepEqual(observed.checkpoint, covering);
  assert.deepEqual(observed.durableToSettlementBoundsMs, [10, 37]);
  assert.deepEqual(observed.durableToCheckpointBoundsMs, [0, 27]);
  assert.equal(observed.durableToSettlementMs, null);
  assert.equal(observed.durableToCheckpointMs, null);
  assert.deepEqual(observed.phasesMs, { ready: null, backoff: null, processing: null, unobserved: null });
});

test('unverified or invalid frontier brackets are omitted without losing the other frontier', () => {
  const original = book(firstId, 7);
  const observedPoint = { timing: 'first-observed', previousNegativeReadStartedAtMs: 130 };
  const settlement = settle(original, 150, observedPoint);
  const covering = checkpoint(original, 160, observedPoint);
  const report = (overrides) =>
    summarizeSubjectQueue(
      sample({
        books: [{ ...original, enqueueBracketMs: [110, 120], settlement, checkpoint: covering, ...overrides }],
      }),
    ).books[0];

  for (const point of [
    checkpoint(original, 160, { timing: 'first-observed' }),
    checkpoint(original, 160, { ...observedPoint, previousNegativeReadStartedAtMs: '130' }),
    checkpoint(original, 160, { ...observedPoint, previousNegativeReadStartedAtMs: Infinity }),
    checkpoint(original, 160, { ...observedPoint, previousNegativeReadStartedAtMs: 95 }),
    checkpoint(original, 160, { ...observedPoint, previousNegativeReadStartedAtMs: 161 }),
    checkpoint(original, 210, observedPoint),
    checkpoint(original, 105, { ...observedPoint, previousNegativeReadStartedAtMs: 100 }),
    checkpoint(original, 160, { ...observedPoint, epoch: 4 }),
    checkpoint(original, 160, { previousNegativeReadStartedAtMs: 130 }),
  ]) {
    const observed = report({ checkpoint: point });
    assert.equal(Object.hasOwn(observed, 'durableToCheckpointBoundsMs'), false);
    assert.deepEqual(observed.durableToSettlementBoundsMs, [10, 40]);
  }

  const foreignSettlement = settle(original, 150, { ...observedPoint, physicalVersion: '46' });
  const observed = report({ settlement: foreignSettlement });
  assert.equal(observed.settlement, null);
  assert.equal(Object.hasOwn(observed, 'durableToSettlementBoundsMs'), false);
  assert.deepEqual(observed.durableToCheckpointBoundsMs, [10, 50]);

  for (const invalid of [
    { enqueueBracketMs: undefined },
    { enqueueBracketMs: [120, 110] },
    { enqueueBracketMs: [95, 120] },
    { enqueueBracketMs: [110, 205] },
    { durableAtMs: 109 },
    { durableAtMs: 121 },
  ]) {
    const censored = report(invalid);
    assert.equal(Object.hasOwn(censored, 'durableToSettlementBoundsMs'), false);
    assert.equal(Object.hasOwn(censored, 'durableToCheckpointBoundsMs'), false);
  }
  const beforeEnqueue = report({
    durableAtMs: 118,
    checkpoint: checkpoint(original, 115, { ...observedPoint, previousNegativeReadStartedAtMs: 114 }),
  });
  assert.equal(Object.hasOwn(beforeEnqueue, 'durableToCheckpointBoundsMs'), false);
  assert.deepEqual(beforeEnqueue.durableToSettlementBoundsMs, [10, 40]);
});

test('overlapping intervals cannot double count clipped readiness or phases', () => {
  assert.throws(() =>
    summarizeSubjectQueue(
      sample({
        readiness: [
          { intervalMs: [90, 110], homes: [7] },
          { intervalMs: [105, 120], homes: [8] },
        ],
      }),
    ),
  );
  const original = book(firstId, 7);
  assert.throws(() =>
    summarizeSubjectQueue(
      sample({
        books: [
          {
            ...original,
            durableAtMs: 100,
            checkpoint: checkpoint(original, 150),
            phases: [phase('ready', 90, 110), phase('processing', 105, 125)],
          },
        ],
      }),
    ),
  );
});
