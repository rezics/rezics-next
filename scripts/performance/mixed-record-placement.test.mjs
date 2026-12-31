import assert from 'node:assert/strict';
import test from 'node:test';
import { hotspotCost, modelPlacement, queueDrain } from './mixed-record-placement.mjs';

test('fixed fields alone can reject a device but cannot establish fit', () => {
  const device = { deviceBytes: 2 ** 40 };
  const { placements } = modelPlacement({ budgets: { 1000000000: device, 10000000000: device } });
  assert.deepEqual(
    placements.map((p) => [p.records, p.committedRows, p.documentsPerProjection, p.fixedFloorBytes, p.overBudget]),
    [
      [1e9, 2_440_000_000, 1e8, '170320000000', null],
      [3e9, 7_320_000_000, 3e8, '510960000000', null],
      [1e10, 24_400_000_000, 1e9, '1703200000000', true],
    ],
  );
  assert.ok(placements.every((p) => p.peakWithReserveBytes === null && p.headroomBytes === null));
});

test('physical samples replace the floor and price both indexes separately from target overlap', () => {
  const sample = {
    records: 300,
    tablesBytes: 60_000,
    indexesBytes: 15_000,
    retentionBytes: 3_000,
    subjectBytes: 1_500,
    discoveryBytes: 3_001,
  };
  const budget = {
    deviceBytes: '275000000009',
    walBytes: 1,
    scratchBytes: 2,
    rebuildBytes: 3,
    replicaBytes: 0,
    reserveBytes: 4,
  };
  const plan = () => modelPlacement({ sample, budgets: { 1000000000: budget } }).placements[0];
  assert.equal(plan().modeledBytes.discoveryBytes, '10003333334');
  assert.equal(plan().peakWithReserveBytes, '275003333344');
  assert.equal(plan().headroomBytes, '-3333335');
  assert.equal(plan().overBudget, true);
  budget.deviceBytes = '9007199254740993';
  assert.equal(plan().overBudget, false);
  budget.rebuildBytes = null;
  assert.deepEqual(plan().missing, ['rebuildBytes']);
  assert.equal(plan().overBudget, null);
  sample.tablesBytes = 40_000;
  assert.throws(plan, /committed basket/);
  assert.throws(() => modelPlacement({ sample: { records: 2 ** 54 } }), /integer/);
});

test('drain subtracts continuing arrivals and distinguishes overload from missing service', () => {
  const queue = { windowMs: 1000, arrivals: 97, completions: 100, backlog: 10, oldestMs: 16, deadlineMs: 15 };
  assert.equal(queueDrain(queue).drainMs, '3334');
  assert.equal(queueDrain(queue).oldestPastDeadline, true);
  for (const completions of [97, 96]) {
    const result = queueDrain({ ...queue, completions });
    assert.equal(result.positiveMargin, false);
    assert.equal(result.drainMs, null);
  }
  assert.equal(queueDrain({ ...queue, completions: null }).positiveMargin, null);
  assert.equal(queueDrain({ ...queue, backlog: 0 }).drainMs, '0');
});

test('relay windows retain microseconds until the final drain estimate is rounded up', () => {
  const queue = { windowUs: '1000001', arrivals: '99', completions: '100', backlog: '1001' };
  assert.equal(queueDrain(queue).drainMs, '1001002');
  assert.equal(queueDrain({ ...queue, windowUs: '9007199254740993', backlog: '1000' }).drainMs, '9007199254740993');
  assert.equal(queueDrain({ ...queue, windowUs: null }).drainMs, null);
  assert.throws(() => queueDrain({ ...queue, windowMs: 1000 }), /either windowMs or windowUs/);
});

test('one serial hot key may saturate while the worker pool has spare capacity', () => {
  const hot = { windowMs: 1000, writes: 101, copiesPerWrite: 10, slotUsPerCopy: 1000 };
  assert.equal(hotspotCost({ ...hot, slots: 1 }).spareSlotUs, '-10000');
  assert.equal(hotspotCost({ ...hot, slots: 2 }).spareSlotUs, '990000');
  assert.equal(hotspotCost(hot).spareSlotUs, null);
});
