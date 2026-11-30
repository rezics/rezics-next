import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeSearchWorkerWindow } from './search-worker-receipts.mjs';

function sample() {
  const generations = [
    { generation: 3, state: 'active' },
    { generation: 4, state: 'ready' },
  ];
  return {
    correctPerSecond: 85,
    uniqueCommitted: 1700,
    rebuildAtStart: { generations },
    rebuildAtEnd: { generations },
    birthsAndSettlements: [
      { g: 3, born: 1700, settled: 170 },
      { g: 4, born: 1700, settled: 1650 },
    ],
    observedBacklog: {
      3: { intervalSeconds: [5, 20], birthsPerSecond: 85, settledPerSecond: 3, backlogGrowthPerSecond: 82 },
    },
    visibility: {
      observed: 0,
      createFailures: 0,
      notObservedAfterAck: 1,
      maxObservationMs: 30_000,
      observedLatencyMs: {},
    },
  };
}

test('reports active settlement separately from high shadow progress and acknowledged writes', () => {
  const summary = summarizeSearchWorkerWindow(sample());
  assert.equal(summary.foreground.durableUniqueCommits, 1700);
  assert.equal(summary.live.settlements, 170);
  assert.equal(summary.live.sampledRate.settledPerSecond, 3);
  assert.deepEqual(summary.live.sampledRate.intervalSeconds, [5, 20]);
  assert.equal(summary.other[0].settlements, 1650);
  assert.equal(summary.observedVisibility.notObservedAfterAck, 1);
  assert.equal(summary.freshnessAcceptance, 'not-evaluated');
  assert.equal(summary.ordinarySubjectQueue, null);
});

test('an ordinary Subject capture preserves missing readiness separately from the route aggregate', () => {
  const window = sample();
  window.ordinarySubjectQueue = {
    intervalMs: [0, 100],
    consumer: 'subject.fixture.current',
    incarnation: 'subject-physical-uuid',
    books: [],
    readiness: [{ intervalMs: [40, 60], homes: [7, 8] }],
  };
  const summary = summarizeSearchWorkerWindow(window);
  assert.equal(summary.live.settlements, 170);
  assert.equal(summary.ordinarySubjectQueue.readiness.twoMs, 20);
  assert.equal(summary.ordinarySubjectQueue.readiness.unobservedMs, 80);
  assert.equal(summary.freshnessAcceptance, 'not-evaluated');
});

test('reads captured ordinary scheduler observations without crediting Book completion', () => {
  const window = sample();
  const consumer = 'subject.fixture.current';
  const schedule = [
    [
      20,
      {
        kind: 'scan',
        homes: [
          { partition: 7, through: '14' },
          { partition: 8, through: '8' },
        ],
      },
    ],
    [40, { kind: 'claim', partition: 7, through: '14' }],
    [60, { kind: 'claim', partition: 8, through: '8' }],
    [65, { kind: 'release', partition: 7, outcome: 'read' }],
    [80, { kind: 'reset' }],
    [85, { kind: 'release', partition: 8, outcome: 'failed' }],
  ];
  window.ordinarySubjectQueue = {
    intervalMs: [0, 100],
    consumer,
    incarnation: 'subject-physical-uuid',
    books: [{ id: 'observed-original', home: 7, birth: { epoch: 1, position: '12' } }],
    scheduleObservations: schedule.map(([atMs, event], sequence) => ({
      ...event,
      atMs,
      sequence,
      consumer,
      session: 'worker-fixture',
    })),
  };
  const queue = summarizeSearchWorkerWindow(window).ordinarySubjectQueue;
  assert.deepEqual(queue.readiness.shares, { zero: 0.2, one: 0.2, two: 0.2, threeOrMore: 0, unobserved: 0.4 });
  assert.deepEqual(queue.observedGrants, [
    { partition: 7, through: '14', claimedAtMs: 40, releasedAtMs: 65, outcome: 'read' },
    { partition: 8, through: '8', claimedAtMs: 60, releasedAtMs: 85, outcome: 'failed' },
  ]);
  assert.deepEqual(queue.observedReadyWaits, [
    { partition: 7, through: '14', observedReadyAtMs: 20, claimedAtMs: 40, observedReadyToClaimMs: 20 },
    { partition: 8, through: '8', observedReadyAtMs: 20, claimedAtMs: 60, observedReadyToClaimMs: 40 },
  ]);
  assert.equal(queue.books[0].settlement, null);
  assert.equal(queue.books[0].checkpoint, null);
  assert.equal(queue.books[0].durableToCheckpointMs, null);
});

test('a cutover does not credit either generation as continuously live', () => {
  const window = sample();
  window.rebuildAtEnd = { generations: [{ generation: 4, state: 'active' }] };
  const summary = summarizeSearchWorkerWindow(window);
  assert.equal(summary.live, null);
  assert.deepEqual(
    summary.other.map((row) => row.role),
    ['unqualified', 'unqualified'],
  );
});

test('observed visibility without route and owner custody does not qualify freshness', () => {
  const window = sample();
  window.visibility.observed = 1;
  window.visibility.notObservedAfterAck = 0;
  const summary = summarizeSearchWorkerWindow(window);
  assert.equal(summary.observedVisibility.observations, 1);
  assert.equal(summary.freshnessAcceptance, 'not-evaluated');
  assert.equal(summarizeSearchWorkerWindow({ ...window, visibility: null }).observedVisibility, null);
});
