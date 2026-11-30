import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeSearchWorkerWindow } from './search-worker-receipts.mjs';
import { summarizeSubjectCohort } from './subject-cohort-readout.mjs';

const scope = {
  runId: 'fixture-owned-run',
  clock: 'fixture-monotonic',
  workload: 'ordinary-book-create',
  release: 'release-digest',
  consumer: 'subject.fixture.current',
  incarnation: 'physical-fixture-current',
  resetRevision: '0',
};

function book(id, home, position) {
  return {
    id,
    home,
    epoch: 3,
    birth: position === null ? null : { epoch: 3, position },
    settlement: null,
    checkpoint: null,
  };
}

function settled(book, position) {
  const { id, home, epoch } = book;
  return {
    id,
    home,
    epoch,
    incarnation: scope.incarnation,
    sourcePosition: position,
    physicalVersion: position,
    visibleTransactionId: `settlement-${id}-${position}`,
    settledTransactionId: `settlement-${id}-${position}`,
  };
}

function checkpoint(book, position) {
  return { consumer: scope.consumer, home: book.home, epoch: book.epoch, position };
}

function cut(readBracketMs, books, overrides = {}) {
  return { ...scope, complete: true, readBracketMs, books: structuredClone(books), ...overrides };
}

function sample(mode = 'steady-window') {
  const a = book('a', 7, '10');
  const b = book('b', 8, '24');
  const c = book('c', 7, '52');
  const initialC = { ...c, settlement: settled(c, '58'), checkpoint: checkpoint(c, '61') };
  const firstA = { ...a, settlement: settled(a, '13') };
  const firstB = { ...b, checkpoint: checkpoint(b, '25') };
  const firstC = { ...c, settlement: settled(c, '64'), checkpoint: checkpoint(c, '65') };
  const secondA = { ...firstA, checkpoint: checkpoint(a, '66') };
  const secondB = { ...firstB, settlement: settled(b, '27') };
  return {
    mode,
    cuts: [
      cut([100, 105], [a, book('b', 8, null), initialC]),
      cut([200, 210], [firstB, firstA, firstC]),
      cut([310, 320], [secondA, secondB, firstC]),
    ],
  };
}

test('disjoint complete steady cuts count distinct births and each independent frontier', () => {
  assert.deepEqual(summarizeSubjectCohort(sample()), {
    mode: 'steady-window',
    scope,
    windows: [
      {
        startReadBracketMs: [100, 105],
        endReadBracketMs: [200, 210],
        deltas: { births: 1, settlements: 1, checkpoints: 1 },
        outstandingCheckpointWork: { intervalMs: [105, 200], booksAtLeast: 1, homesAtLeast: 1 },
        rateBoundsPerSecond: {
          births: [1000 / 110, 1000 / 95],
          settlements: [1000 / 110, 1000 / 95],
          checkpoints: [1000 / 110, 1000 / 95],
        },
      },
      {
        startReadBracketMs: [200, 210],
        endReadBracketMs: [310, 320],
        deltas: { births: 0, settlements: 1, checkpoints: 1 },
        outstandingCheckpointWork: { intervalMs: [210, 310], booksAtLeast: 0, homesAtLeast: 0 },
        rateBoundsPerSecond: {
          births: [0, 0],
          settlements: [1000 / 120, 1000 / 100],
          checkpoints: [1000 / 120, 1000 / 100],
        },
      },
    ],
  });
});

test('fault cuts retain distinct deltas without claiming a throughput measurement', () => {
  const observed = summarizeSubjectCohort(sample('fault-injection'));
  assert.equal(observed.mode, 'fault-injection');
  assert.deepEqual(
    observed.windows.map(({ deltas }) => deltas),
    [
      { births: 1, settlements: 1, checkpoints: 1 },
      { births: 0, settlements: 1, checkpoints: 1 },
    ],
  );
  assert.ok(observed.windows.every((window) => !Object.hasOwn(window, 'rateBoundsPerSecond')));
});

function finiteDrain() {
  const a = book('a', 7, '10');
  const b = book('b', 8, '13');
  return {
    mode: 'finite-drain',
    cuts: [
      cut([100, 105], [a, b]),
      cut(
        [200, 210],
        [
          { ...a, settlement: settled(a, '16'), checkpoint: checkpoint(a, '18') },
          { ...b, settlement: settled(b, '17'), checkpoint: checkpoint(b, '19') },
        ],
      ),
    ],
    resumeBracketMs: [110, 112],
    workerSamples: {
      before: { pid: 42, sampledAtMs: 1200, fixtureBracketMs: [91, 99] },
      after: { pid: 42, sampledAtMs: 1342, fixtureBracketMs: [211, 219] },
    },
  };
}

test('finite drain records both frontiers without claiming rate or converting worker time', () => {
  const capture = finiteDrain();
  const { id, home, birth, settlement, checkpoint } = capture.cuts[1].books[0];
  const { ordinarySubjectCohort: observation, ordinarySubjectQueue: queue } = summarizeSearchWorkerWindow({
    ordinarySubjectCohort: capture,
    ordinarySubjectQueue: {
      consumer: scope.consumer,
      incarnation: scope.incarnation,
      intervalMs: [80, 230],
      books: [
        {
          id,
          home,
          birth,
          enqueueBracketMs: [90, 95],
          settlement: { ...settlement, atMs: 190, timing: 'first-observed', previousNegativeReadStartedAtMs: 100 },
          checkpoint: { ...checkpoint, atMs: 210, timing: 'first-observed', previousNegativeReadStartedAtMs: 100 },
        },
      ],
    },
  });
  assert.deepEqual(observation, {
    mode: 'finite-drain',
    scope,
    windows: [
      {
        startReadBracketMs: [100, 105],
        endReadBracketMs: [200, 210],
        deltas: { births: 0, settlements: 2, checkpoints: 2 },
        outstandingCheckpointWork: { intervalMs: [105, 200], booksAtLeast: 0, homesAtLeast: 0 },
      },
    ],
    resumeBracketMs: [110, 112],
    workerClockEnclosure: { pid: 42, intervalMs: [1200, 1342] },
  });
  assert.deepEqual(queue.books[0].durableToSettlementBoundsMs, [5, 100]);
  assert.deepEqual(queue.books[0].durableToCheckpointBoundsMs, [5, 120]);
  assert.equal(queue.books[0].durableToSettlementMs, null);
  assert.equal(queue.books[0].durableToCheckpointMs, null);
});

test('finite drain requires the entire fixed roster pending before resume and both frontiers complete after', () => {
  for (const adjust of [
    (capture) => (capture.cuts[0].books[0].birth = null),
    (capture) => (capture.cuts[0].books[0].settlement = capture.cuts[1].books[0].settlement),
    (capture) => (capture.cuts[0].books[1].checkpoint = capture.cuts[1].books[1].checkpoint),
    (capture) => (capture.cuts[1].books[0].settlement = null),
    (capture) => (capture.cuts[1].books[1].checkpoint = null),
    (capture) => (capture.resumeBracketMs = [104, 107]),
    (capture) => (capture.resumeBracketMs = [199, 201]),
    (capture) => (capture.resumeBracketMs = undefined),
  ]) {
    const capture = finiteDrain();
    adjust(capture);
    assert.equal(summarizeSubjectCohort(capture), null);
  }
});

test('a missing or incomparable worker clock does not supply a drain enclosure', () => {
  for (const adjust of [
    (capture) => delete capture.workerSamples,
    ({ workerSamples }) => (workerSamples.after.pid = 43),
    ({ workerSamples }) => (workerSamples.before.fixtureBracketMs[1] = 101),
    ({ workerSamples }) => (workerSamples.after.fixtureBracketMs[0] = 209),
    ({ workerSamples }) => (workerSamples.after.sampledAtMs = 1200),
    ({ workerSamples }) => (workerSamples.before.pid = -42),
  ]) {
    const capture = finiteDrain();
    adjust(capture);
    assert.equal(summarizeSubjectCohort(capture).workerClockEnclosure, null);
  }
});

test('paced writes report observed births and frontiers without treating the offer plan as a rate', () => {
  const capture = sample('paced-writes');
  capture.workerSamples = {
    before: { pid: 12, sampledAtMs: 1120, fixtureBracketMs: [92, 99] },
    after: { pid: 12, sampledAtMs: 1400, fixtureBracketMs: [321, 327] },
  };
  const { ordinarySubjectCohort: cohort } = summarizeSearchWorkerWindow({ ordinarySubjectCohort: capture });
  assert.deepEqual(cohort.workerClockEnclosure, { pid: 12, intervalMs: [1120, 1400] });
  assert.deepEqual(
    cohort.windows.map(({ deltas }) => deltas),
    [
      { births: 1, settlements: 1, checkpoints: 1 },
      { births: 0, settlements: 1, checkpoints: 1 },
    ],
  );
  assert.ok(cohort.windows.every((window) => !Object.hasOwn(window, 'rateBoundsPerSecond')));
});

test('outstanding checkpoint work counts persistent Books and their distinct homes over the inner interval', () => {
  const a = book('a', 7, '10');
  const b = book('b', 7, '11');
  const c = book('c', 8, '20');
  const d = book('d', 9, '30');
  const unborn = book('new', 10, null);
  const capture = {
    mode: 'fault-injection',
    cuts: [
      cut([100, 105], [a, b, c, d, unborn]),
      cut(
        [200, 210],
        [
          { ...a, settlement: settled(a, '12') },
          b,
          c,
          { ...d, checkpoint: checkpoint(d, '31') },
          book('new', 10, '40'),
        ],
      ),
    ],
  };
  const [window] = summarizeSubjectCohort(capture).windows;
  assert.deepEqual(window.outstandingCheckpointWork, { intervalMs: [105, 200], booksAtLeast: 3, homesAtLeast: 2 });
  assert.deepEqual(window.deltas, { births: 1, settlements: 1, checkpoints: 1 });
});

test('a scope change or censored cut makes the cohort incomparable', () => {
  for (const field of Object.keys(scope)) {
    const capture = sample();
    capture.cuts[2][field] += '-changed';
    assert.equal(summarizeSubjectCohort(capture), null, field);
  }
  for (const readBracketMs of [[90, 110], [105, 110], [200, 190], [200, Infinity], [200], ['200', 210]]) {
    const capture = sample();
    capture.cuts[1].readBracketMs = readBracketMs;
    assert.equal(summarizeSubjectCohort(capture), null, JSON.stringify(readBracketMs));
  }
  const capture = sample();
  capture.cuts[2].complete = false;
  assert.equal(summarizeSubjectCohort(capture), null);
  assert.equal(summarizeSubjectCohort({ ...capture, cuts: capture.cuts.slice(0, 1) }), null);
  const empty = sample();
  for (const cut of empty.cuts) cut.books = [];
  assert.equal(summarizeSubjectCohort(empty), null);
  assert.equal(summarizeSubjectCohort({ ...sample(), mode: 'assumed-sustained' }), null);
});

test('fixed unique Book origins and cumulative positive custody cannot regress', () => {
  for (const change of [
    (books) => books.pop(),
    (books) => (books[0] = books[1]),
    (books) => (books[1] = book('a', 9, '10')),
    (books) => (books[1] = { ...book('a', 7, '10'), epoch: 4, birth: { epoch: 4, position: '10' } }),
    (books) => (books[1].birth.position = '11'),
    (books) => (books[1].settlement = null),
    (books) => (books[0].checkpoint = null),
    (books) => (books[2].settlement = settled(books[2], '63')),
    (books) => (books[2].checkpoint = checkpoint(books[2], '64')),
  ]) {
    const capture = sample();
    // The third cut is reordered again, with b then a then c.
    const books = [capture.cuts[2].books[1], capture.cuts[2].books[0], capture.cuts[2].books[2]];
    capture.cuts[2].books = books;
    change(books);
    assert.equal(summarizeSubjectCohort(capture), null);
  }
});

test('foreign or malformed custody cannot establish either frontier', () => {
  for (const evidence of [
    { id: 'another' },
    { home: 8 },
    { incarnation: 'retired' },
    { epoch: 4 },
    { physicalVersion: '14' },
    { settledTransactionId: 'different-transaction' },
    { sourcePosition: '9007199254740992', physicalVersion: '9007199254740992' },
  ]) {
    const capture = sample();
    const a = capture.cuts[1].books[1];
    a.settlement = { ...a.settlement, ...evidence };
    assert.equal(summarizeSubjectCohort(capture), null);
  }
  for (const evidence of [
    { position: '23' },
    { consumer: 'another' },
    { epoch: 4 },
    { home: 7 },
    { position: '9223372036854775808' },
  ]) {
    const capture = sample();
    const b = capture.cuts[1].books[0];
    b.checkpoint = { ...b.checkpoint, ...evidence };
    assert.equal(summarizeSubjectCohort(capture), null);
  }
  const capture = sample();
  capture.cuts[1].books[0].birth = null;
  assert.equal(summarizeSubjectCohort(capture), null);
});

test('the aggregate receipt includes an optional cohort without changing legacy captures', () => {
  assert.equal(Object.hasOwn(summarizeSearchWorkerWindow({}), 'ordinarySubjectCohort'), false);
  const capture = sample('fault-injection');
  assert.deepEqual(
    summarizeSearchWorkerWindow({ ordinarySubjectCohort: capture }).ordinarySubjectCohort,
    summarizeSubjectCohort(capture),
  );
  assert.equal(summarizeSearchWorkerWindow({ ordinarySubjectCohort: null }).ordinarySubjectCohort, null);
});
