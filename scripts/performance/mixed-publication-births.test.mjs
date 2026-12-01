import assert from 'node:assert/strict';
import test from 'node:test';
import { capturePublicationBirths, changedRanges, gradePublicationBirths } from './mixed-publication-births.mjs';

const native = {
  capture: 'one',
  database: 'db',
  databaseOid: '17322',
  systemId: '9103311203495726179',
  postmasterStart: '1764440000.123456',
};
const before = {
  ...native,
  readStartedMs: 100,
  readFinishedMs: 101,
  heads: Array.from({ length: 4096 }, (_, home) => ({ home, epoch: 1, position: home === 3 ? '4' : '0' })),
};
const after = structuredClone(before);
after.heads[3].position = '7';
after.readStartedMs = 201;
after.readFinishedMs = 202;
const ranges = changedRanges(before, after);
const change = (row) => ({ home: 3, epoch: 1, position: '5', eventSeq: 0, eventCount: 1, isBirth: false, ...row });
const birth = (number, type, row) =>
  change({
    eventId: '00000000-0000-7000-8000-c9120000000' + number,
    subjectId: '00000000-0000-7000-8000-00300000000' + number,
    transactionId: '10000000-0000-7000-8000-c9120000000' + number,
    birthType: type,
    isBirth: true,
    ...row,
  });
const rows = [
  birth(1, 'schema:Book', { eventCount: 2 }),
  change({ eventSeq: 1, eventCount: 2 }),
  change({ position: '6' }),
  birth(2, 'schema:Person', { position: '7' }),
];

test('covers every native position and counts the Book without ACK evidence', () => {
  assert.deepEqual(ranges, [{ home: 3, epoch: 1, lo: '4', hi: '7' }]);
  const result = gradePublicationBirths(ranges, rows);
  assert.equal(result.positionsChecked, 3);
  assert.equal(result.eventsChecked, 4);
  assert.equal(result.bookBirthCount, 1);
  assert.equal(result.otherBirthCount, 1);
  assert.deepEqual(
    result.births.map((birth) => birth.subjectId),
    [rows[0].subjectId, rows[3].subjectId],
  );
  assert(!Object.hasOwn(result, 'durableAckCount'));
});

test('rejects a missing entire position, partial envelope, and coordinates outside the cut', () => {
  assert.throws(
    () =>
      gradePublicationBirths(
        ranges,
        rows.filter((row) => row.position !== '6'),
      ),
    /Gap/,
  );
  assert.throws(
    () =>
      gradePublicationBirths(
        ranges,
        rows.filter((row) => row.eventSeq !== 1),
      ),
    /Gap/,
  );
  assert.throws(() => gradePublicationBirths(ranges, rows.slice(0, -1)), /Incomplete/);
  assert.throws(() => gradePublicationBirths(ranges, rows.concat(change({ home: 4 }))), /outside/);
  assert.throws(
    () => gradePublicationBirths(ranges, [rows[0], { ...rows[1], eventCount: 3 }, ...rows.slice(2)]),
    /malformed/,
  );
});

test('a position advance with no envelope does not prove an empty commit', () => {
  assert.throws(() => gradePublicationBirths([{ home: 0, epoch: 1, lo: '4', hi: '5' }], []), /Incomplete/);
});

test('refuses unresolved or corrupt Subject births', () => {
  for (const override of [
    { subjectId: null },
    { birthType: null },
    { transactionId: null },
    { eventId: 'not-a-native-uuid' },
    { eventId: rows[0].eventId },
    { subjectId: rows[0].subjectId },
  ])
    assert.throws(
      () => gradePublicationBirths(ranges, [...rows.slice(0, -1), { ...rows[3], ...override }]),
      /Subject birth/,
    );
  assert.throws(() => gradePublicationBirths(ranges, [{ ...rows[0], epoch: 2 }, ...rows.slice(1)]), /malformed/);
});

test('invalid cut, changed database or capture, epoch reset and position regression refuse', () => {
  assert.throws(() => changedRanges({ ...before, heads: before.heads.slice(1) }, after), /incomplete/);
  assert.throws(() => changedRanges(before, { ...after, databaseOid: '2' }), /identity changed/);
  assert.throws(() => changedRanges(before, { ...after, capture: 'two' }), /identity changed/);
  assert.throws(() => changedRanges(before, { ...after, readStartedMs: 101 }), /overlap/);
  const reset = structuredClone(after);
  reset.heads[0] = { home: 0, epoch: 2, position: '0' };
  assert.throws(() => changedRanges(before, reset), /Reset or regressed home 0/);
  const regressed = structuredClone(after);
  regressed.heads[3].position = '3';
  assert.throws(() => changedRanges(before, regressed), /Reset or regressed home 3/);
});

test('observes live closing heads and all census rows inside a single read-only RR cut', async () => {
  const calls = [];
  const replies = [{}, { rows: [native] }, { rows: after.heads }, { rows }, {}];
  const db = {
    query: async (...args) => {
      calls.push(args);
      return replies.shift();
    },
  };
  const ticks = [301, 302];
  const result = await capturePublicationBirths(db, before, after, 'audit SQL', () => ticks.shift());
  assert.equal(result.bookBirthCount, 1);
  assert.equal(result.after.readStartedMs, 301);
  assert.deepEqual(
    calls.map(([sql]) => sql.split(' ')[0]),
    ['BEGIN', 'SELECT', 'SELECT', 'audit', 'COMMIT'],
  );
  assert.match(calls[0][0], /REPEATABLE READ READ ONLY/);
  assert.deepEqual(JSON.parse(calls[3][1][0]), ranges);
});

test('refuses a provided postcut that differs, and never emits a partial census', async () => {
  const calls = [];
  const replies = [{}, { rows: [native] }, { rows: before.heads }, {}];
  const db = {
    query: async (...args) => {
      calls.push(args);
      return replies.shift();
    },
  };
  await assert.rejects(
    capturePublicationBirths(db, before, after, 'audit SQL', () => 301),
    /differ/,
  );
  assert.equal(calls.at(-1)[0], 'ROLLBACK');
  assert.equal(calls.length, 4);
});
