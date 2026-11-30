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
