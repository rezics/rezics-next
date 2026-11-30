import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeSubjectWorkerBacklog } from './subject-worker-backlog.mjs';

const consumer = 'subject.fixture.active';
const otherConsumer = 'subject.fixture.shadow';
const home = (partition, through) => ({ partition, through });
const scan = (...homes) => ({ kind: 'scan', homes });
const claim = (partition, through) => ({ kind: 'claim', partition, through });
const release = (partition, outcome = 'read') => ({ kind: 'release', partition, outcome });
const edge = (sequence, atMs, detail, target = consumer, session = 'worker-a') => ({
  session,
  sequence,
  atMs,
  consumer: target,
  ...detail,
});
const reduce = (observations, intervalMs, anchorBirths = [{ home: 7, position: '10' }]) =>
  summarizeSubjectWorkerBacklog({ observations, intervalMs, consumer, anchorBirths });
const readyEvidence = (observedMs, unobservedMs, withAnchorMs, continuouslyBacked, bins) => ({
  observedMs,
  unobservedMs,
  withAnchorMs,
  continuouslyBacked,
  byBackedHomesAtLeast: bins.map(([homesAtLeast, durationMs]) => ({ homesAtLeast, durationMs })),
});

test('distinct exact Book anchors corroborate continuous readiness while other consumers preserve continuity', () => {
  const result = reduce(
    [
      edge(0, 90, scan(home(7, '10'), home(8, '9'), home(9, '6'))),
      edge(1, 100, claim(7, '10')),
      edge(2, 110, scan(home(99, '4')), otherConsumer),
      edge(3, 115, release(7)),
      edge(4, 120, scan(home(7, '11'), home(8, '9'), home(9, '6'))),
      edge(5, 125, claim(8, '9')),
      edge(6, 130, claim(99, '4'), otherConsumer),
      edge(7, 135, claim(9, '6')),
      edge(8, 142, release(99), otherConsumer),
    ],
    [100, 140],
    [
      { home: 7, position: '10' },
      { home: 8, position: 9n },
    ],
  );
  assert.deepEqual(result, {
    intervalMs: [100, 140],
    consumer,
    ready: readyEvidence(40, 0, 40, true, [
      [1, 35],
      [2, 5],
    ]),
    busy: {
      observedMs: 40,
      unobservedMs: 0,
      exactMs: 40,
      byGrantsAtLeast: [
        { grantsAtLeast: 0, durationMs: 10 },
        { grantsAtLeast: 1, durationMs: 25 },
        { grantsAtLeast: 2, durationMs: 5 },
      ],
    },
  });
});

test('matching scan heads use exact native positions and do not extend to poll boundaries', () => {
  const result = reduce(
    [
      edge(0, 100, scan(home(7, '9007199254740992'), home(8, '600'))),
      edge(1, 110, scan(home(7, '9007199254740993'))),
      edge(2, 125, scan(), otherConsumer),
    ],
    [95, 130],
    [
      { home: 7, position: '9007199254740994' },
      { home: 7, position: '9007199254740993' },
    ],
  );
  assert.deepEqual(
    result.ready,
    readyEvidence(25, 10, 15, false, [
      [0, 10],
      [1, 15],
    ]),
  );
  assert.deepEqual(result.busy, {
    observedMs: 25,
    unobservedMs: 10,
    exactMs: 25,
    byGrantsAtLeast: [{ grantsAtLeast: 0, durationMs: 25 }],
  });
});

test('gaps and resets censor readiness while a post-gap known grant supplies only a positive lower bound', () => {
  const result = reduce(
    [
      edge(0, 100, scan(home(7, '10'), home(8, '9'))),
      edge(1, 104, claim(8, '9')),
      edge(2, 106, scan(), otherConsumer),
      edge(4, 110, release(8)),
      edge(5, 110, scan(home(7, '10'), home(8, '9'))),
      edge(6, 112, claim(8, '9')),
      edge(7, 114, { kind: 'reset' }, otherConsumer),
      edge(8, 116, release(8, 'interrupted')),
      edge(9, 118, scan(home(7, '10'))),
      edge(10, 120, scan(home(7, '10'))),
    ],
    [100, 124],
  );
  assert.deepEqual(result.ready, readyEvidence(12, 12, 12, false, [[1, 12]]));
  assert.deepEqual(result.busy, {
    observedMs: 10,
    unobservedMs: 14,
    exactMs: 6,
    byGrantsAtLeast: [
      { grantsAtLeast: 0, durationMs: 4 },
      { grantsAtLeast: 1, durationMs: 6 },
    ],
  });
});

test('same-time reset, missing edge or runner replacement forbids continuous evidence', () => {
  const ready = scan(home(7, '10'));
  for (const trace of [
    [edge(1, 110, { kind: 'reset' }), edge(2, 110, ready), edge(3, 120, ready)],
    [edge(1, 110, ready), edge(3, 110, ready), edge(4, 120, ready)],
    [edge(1, 110, ready), edge(0, 110, ready, consumer, 'worker-b'), edge(1, 120, ready, consumer, 'worker-b')],
  ]) {
    const result = reduce([edge(0, 100, ready), ...trace], [100, 120]);
    assert.deepEqual(result.ready, readyEvidence(20, 0, 20, false, [[1, 20]]));
  }
});

test('an empty anchor roster still reports grants, and a release does not restore readiness', () => {
  const events = [
    edge(0, 100, scan(home(7, '10'))),
    edge(1, 105, claim(7, '10')),
    edge(2, 110, release(7)),
    edge(3, 115, scan(), otherConsumer),
  ];
  const result = reduce(events, [100, 115]);
  assert.deepEqual(
    result.ready,
    readyEvidence(15, 0, 5, false, [
      [0, 10],
      [1, 5],
    ]),
  );
  const empty = reduce(events, [100, 115], []);
  assert.deepEqual(empty.ready, readyEvidence(15, 0, 0, false, [[0, 15]]));
  assert.deepEqual(empty.busy, {
    observedMs: 15,
    unobservedMs: 0,
    exactMs: 15,
    byGrantsAtLeast: [
      { grantsAtLeast: 0, durationMs: 10 },
      { grantsAtLeast: 1, durationMs: 5 },
    ],
  });
});

test('a parked home uses no active grant until its linked resumption', () => {
  const result = reduce(
    [
      edge(0, 100, scan(home(7, '10'), home(8, '9'))),
      edge(1, 104, claim(7, '10')),
      edge(2, 108, release(7, 'parked')),
      edge(3, 110, claim(8, '9')),
      edge(4, 114, release(8)),
      edge(5, 122, { ...claim(7, '10'), resumed: true, parkedGrantSequence: 1 }),
      edge(6, 130, release(7)),
    ],
    [100, 130],
    [
      { home: 7, position: '10' },
      { home: 8, position: '9' },
    ],
  );
  assert.deepEqual(
    result.ready,
    readyEvidence(30, 0, 10, false, [
      [0, 20],
      [1, 6],
      [2, 4],
    ]),
  );
  assert.deepEqual(result.busy, {
    observedMs: 30,
    unobservedMs: 0,
    exactMs: 30,
    byGrantsAtLeast: [
      { grantsAtLeast: 0, durationMs: 14 },
      { grantsAtLeast: 1, durationMs: 16 },
    ],
  });
});

test('a retained suffix cannot establish zero busy grants before or after an isolated claim pair', () => {
  const result = reduce(
    [edge(7, 102, scan(home(7, '10'))), edge(8, 105, claim(7, '10')), edge(9, 108, release(7)), edge(10, 110, scan())],
    [100, 111],
  );
  assert.deepEqual(
    result.ready,
    readyEvidence(8, 3, 3, false, [
      [0, 5],
      [1, 3],
    ]),
  );
  assert.deepEqual(result.busy, {
    observedMs: 3,
    unobservedMs: 8,
    exactMs: 0,
    byGrantsAtLeast: [{ grantsAtLeast: 1, durationMs: 3 }],
  });
});

test('contradictory anchor, scan and grant traces are rejected', () => {
  const intervalMs = [100, 120];
  assert.throws(() => reduce([], intervalMs, [{ home: 7, position: '9223372036854775808' }]), /anchor/);
  assert.throws(() => reduce([edge(0, 100, scan(home(7, '10'), home(7, '11')))], intervalMs), /head positions/);
  assert.throws(() => reduce([edge(0, 100, scan()), edge(0, 110, scan())], intervalMs), /sequence/);
  assert.throws(() => reduce([edge(0, 110, scan()), edge(1, 100, scan())], intervalMs), /unordered/);
  assert.throws(() => reduce([edge(0, 100, claim(7, '10')), edge(1, 110, claim(7, '11'))], intervalMs), /overlapping/);
  assert.throws(() => reduce([edge(0, 100, release(7))], intervalMs), /lacks its claim/);
});
