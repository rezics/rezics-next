import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeSearchWorkerWindow } from './search-worker-receipts.mjs';
import { summarizeSubjectBookBacklog } from './subject-book-backlog.mjs';

const scope = {
  runId: 'fixture-run',
  clock: 'fixture-monotonic',
  workload: 'ordinary-subject-books',
  release: 'bundled-release',
  consumer: 'search_fixturesubjects_g1',
  incarnation: 'active-physical-index',
  resetRevision: '12',
  complete: true,
};
const workerPid = 21;
const book = (id, home, position) => ({
  id,
  home,
  epoch: 2,
  birth: { epoch: 2, position },
  settlement: null,
  checkpoint: null,
});
const a = book('old-pending', 7, '8');
const b = book('later-covered', 8, '15');
const c = book('later-born', 9, '20');
const checkpoint = { consumer: scope.consumer, home: b.home, epoch: b.epoch, position: '17' };
const edge = (sequence, atMs, detail) => ({
  session: 'same-worker',
  consumer: scope.consumer,
  sequence,
  atMs,
  ...detail,
});

function capture() {
  return {
    clock: 'worker-monotonic',
    workerPid,
    ordinarySubjectQueue: {
      consumer: scope.consumer,
      incarnation: scope.incarnation,
      intervalMs: [10, 95],
      books: [],
      scheduleObservations: [
        edge(0, 10, {
          kind: 'scan',
          homes: [
            { partition: 7, through: '10' },
            { partition: 8, through: '20' },
            { partition: 9, through: '30' },
          ],
        }),
        edge(1, 30, { kind: 'claim', partition: 8, through: '20' }),
        edge(2, 50, { kind: 'claim', partition: 7, through: '10' }),
        edge(3, 70, { kind: 'release', partition: 8, outcome: 'read' }),
        edge(4, 90, { kind: 'release', partition: 7, outcome: 'read' }),
      ],
    },
    bookBacklogEvidence: {
      before: {
        cut: { ...scope, readBracketMs: [100, 110], books: structuredClone([a, b]) },
        workerSample: { pid: workerPid, sampledAtMs: 40, fixtureBracketMs: [120, 125] },
      },
      after: {
        cut: { ...scope, readBracketMs: [200, 210], books: structuredClone([c, { ...b, checkpoint }, a]) },
        workerSample: { pid: workerPid, sampledAtMs: 80, fixtureBracketMs: [180, 185] },
      },
    },
  };
}

test('Book backlog uses only persistent births in the worker interval inside qualified cuts', () => {
  const { ordinarySubjectBookBacklog: result } = summarizeSearchWorkerWindow(capture());
  assert.deepEqual(result.intervalMs, [40, 80]);
  assert.deepEqual(result.anchors, [{ id: 'old-pending', home: 7, position: '8' }]);
  assert.equal(result.trace.ready.withAnchorMs, 10);
  assert.equal(result.trace.ready.continuouslyBacked, false);
});

test('an outside sample, changed owner or reset, or missing Book cannot qualify backlog', () => {
  for (const alter of [
    ({ bookBacklogEvidence: { before } }) => (before.workerSample.fixtureBracketMs = [106, 109]),
    ({ bookBacklogEvidence: { after } }) => (after.workerSample.fixtureBracketMs = [201, 204]),
    ({ bookBacklogEvidence: { after } }) => (after.workerSample.pid = 26),
    ({ bookBacklogEvidence: { after } }) => (after.cut.resetRevision = '13'),
    ({ bookBacklogEvidence: { before } }) => (before.cut.clock = 'other-clock'),
    ({ bookBacklogEvidence: { after } }) => (after.cut.books[2].epoch = 3),
    ({ bookBacklogEvidence: { after } }) => after.cut.books.pop(),
    ({ ordinarySubjectQueue }) => (ordinarySubjectQueue.incarnation = 'different-physical-index'),
    ({ ordinarySubjectQueue }) => (ordinarySubjectQueue.intervalMs = [45, 95]),
  ]) {
    const report = capture();
    alter(report);
    assert.equal(summarizeSubjectBookBacklog(report), null);
  }
});
