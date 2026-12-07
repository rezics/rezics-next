import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { proveFreshBirths, readMixedAcks } from './mixed-create-receipts.mjs';

const actorId = '10000000-0000-4000-8000-000000000000';
const subjectId = '20000000-0000-4000-8000-000000000000';
const transactionId = '30000000-0000-4000-8000-000000000000';
const report = {
  profile: 'capacity',
  createAckCapture: 'baseline-a',
  runIncarnation: '0123456789abcdef',
  windowStartMs: 1000,
  durationSeconds: 1,
  dispatched: 20,
  operations: { create: { successful: 2, successfulInWindow: 1, successfulAfterWindow: 1 } },
};
const first = {
  capture: 'baseline-a',
  run: report.runIncarnation,
  windowStartMs: 1000,
  ordinal: 6,
  actorId,
  subjectId,
  startedAtMs: 1010,
  acknowledgedAtMs: 1020,
  scoredAtMs: 1021,
  responseSha256: 'a'.repeat(64),
};
const last = {
  ...first,
  ordinal: 16,
  subjectId: '40000000-0000-4000-8000-000000000000',
  startedAtMs: 1900,
  acknowledgedAtMs: 1999,
  scoredAtMs: 2000,
};
const line = (a) => 'Mixed Create ACK ' + JSON.stringify(a);
const read = (a = first, b = last) => readMixedAcks(JSON.stringify({ msg: line(b) }) + '\n' + line(a), report);
const heads = {
  capture: 'baseline-a',
  database: 'fixture',
  databaseOid: '2',
  systemId: '1',
  postmasterStart: '100',
  heads: [{ home: 0, epoch: 2, position: '10' }],
  readFinishedMs: 999,
};
const endHeads = { ...heads, heads: [{ home: 0, epoch: 2, position: '12' }], readStartedMs: 2100 };
const native = [
  {
    ordinal: 6,
    actorId,
    subjectId,
    transactionId,
    epoch: 2,
    partitionNo: 0,
    position: '11',
    receiptCreatedUs: '1019500',
    matchedReceiptCount: 1,
    createdEventCount: 1,
    matchedCreatePayloadCount: 1,
    positionCreateEventCount: 1,
  },
  {
    ordinal: 16,
    actorId,
    subjectId: last.subjectId,
    transactionId: '50000000-0000-4000-8000-000000000000',
    epoch: 2,
    partitionNo: 0,
    position: '12',
    receiptCreatedUs: '1999001',
    matchedReceiptCount: 1,
    createdEventCount: 1,
    matchedCreatePayloadCount: 1,
    positionCreateEventCount: 1,
  },
];

test('reconciles both drained ACKs and only gives the in-window Book to publisher grading', () => {
  const acks = read();
  assert.deepEqual(
    acks.map((a) => [a.ordinal, a.expectedLabel, a.timely]),
    [
      [6, 'q0123456789abcdefw6', true],
      [16, 'q0123456789abcdefwg', false],
    ],
  );
  const proof = proveFreshBirths(acks, native, heads, endHeads, report);
  assert.equal(proof.durableAckCount, 1);
  assert.equal(proof.totalSuccessfulThroughDrain, 2);
  assert.deepEqual(proof.nativeCuts.heads, [{ home: 0, epoch: 2, beforePosition: '10', afterPosition: '12' }]);
  assert.equal(
    proof.durableAckCohortSha256,
    createHash('sha256')
      .update(subjectId + '\n')
      .digest('hex'),
  );
});

test('refuses missing, duplicate, cross-window, wrong-run or incorrectly scored ACKs', () => {
  assert.throws(() => readMixedAcks(line(first), report), /counters/);
  assert.throws(() => read(first, first), /Repeated/);
  assert.throws(() => read(first, { ...last, capture: 'candidate-a' }), /capture or window/);
  assert.throws(() => read(first, { ...last, run: '0000000000000000' }), /input runs/);
  assert.throws(() => read(first, { ...last, ordinal: 15 }), /ordinal/);
  assert.throws(() => read(first, { ...last, scoredAtMs: 1999 }), /counters/);
});

test('the ordinary Book journey proves the same Create slots as the capacity mix', () => {
  const book = { ...report, profile: 'book-journey' };
  const acks = readMixedAcks([line(first), line(last)].join('\n'), book);
  assert.equal(proveFreshBirths(acks, native, heads, endHeads, book).durableAckCount, 1);
  assert.throws(() => readMixedAcks([line(first), line(last)].join('\n'), { ...book, profile: 'extended' }), /capture/);
});

test('the writer diagnostic reconciles every arrival slot with its own durable receipt', () => {
  const writer = { ...report, profile: 'create-only', dispatched: 2 };
  const log = [line({ ...first, ordinal: 0 }), line({ ...last, ordinal: 1 })].join('\n');
  const acks = readMixedAcks(log, writer);
  assert.deepEqual(
    acks.map(({ expectedLabel }) => expectedLabel),
    ['q0123456789abcdefw0', 'q0123456789abcdefw1'],
  );
  const rows = native.map((row, ordinal) => ({ ...row, ordinal }));
  assert.equal(proveFreshBirths(acks, rows, heads, endHeads, writer).durableAckCount, 1);
  assert.throws(() => readMixedAcks(line({ ...first, ordinal: 2 }), writer), /ordinal/);
  assert.throws(() => readMixedAcks(log, { ...report, dispatched: 2 }), /ordinal/);
});

test('rejects a genuine old 201, a second Create event, and a receipt outside its request', () => {
  const grade = (row, upper = endHeads) => proveFreshBirths(read(), [row, native[1]], heads, upper, report);
  assert.throws(() => grade({ ...native[0], position: '10' }), /outside the native cuts/);
  assert.throws(() => grade({ ...native[0], receiptCreatedUs: '1009000' }), /outside the original request/);
  assert.throws(() => grade({ ...native[0], positionCreateEventCount: 2 }), /Incomplete/);
  assert.throws(() => grade({ ...native[0], matchedCreatePayloadCount: 0 }), /Incomplete/);
  assert.throws(
    () => grade(native[0], { ...endHeads, heads: [{ home: 0, epoch: 3, position: '30' }] }),
    /changed epoch/,
  );
  assert.throws(() => grade(native[0], { ...endHeads, databaseOid: '3' }), /database identity/);
});
