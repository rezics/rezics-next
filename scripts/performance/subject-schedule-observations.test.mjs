import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeSubjectQueue } from './subject-queue-readout.mjs';
import { subjectScheduleReadout } from './subject-schedule-observations.mjs';

const consumer = 'subject.fixture.active';
const other = 'subject.fixture.shadow';
const through = '9007199254740993';
const scan = (...partitions) => ({ kind: 'scan', homes: partitions.map((partition) => ({ partition, through })) });
const claim = (partition, head = through) => ({ kind: 'claim', partition, through: head });
const resume = (partition, parkedGrantSequence, head = through) => ({
  ...claim(partition, head),
  resumed: true,
  parkedGrantSequence,
});
const release = (partition, outcome = 'read') => ({ kind: 'release', partition, outcome });
const reset = { kind: 'reset' };
const edge = (sequence, atMs, detail, observedConsumer = consumer, session = 'worker-a') => ({
  session,
  sequence,
  atMs,
  consumer: observedConsumer,
  ...detail,
});
const ready = (from, to, ...homes) => ({ intervalMs: [from, to], homes });
const summarize = (observations, intervalMs = [100, 140]) =>
  subjectScheduleReadout({ intervalMs, consumer, observations });

test('all consumers preserve sequence continuity while only target work changes readiness', () => {
  const result = summarize([
    edge(0, 100, scan(99), other),
    edge(1, 102, scan(8, 7, 7)),
    edge(2, 104, claim(99), other),
    edge(3, 110, claim(7)),
    edge(4, 114, claim(8)),
    edge(5, 120, release(8)),
    edge(6, 125, release(7, 'failed')),
    edge(7, 130, release(99), other),
  ]);
  assert.deepEqual(result.readiness, [ready(102, 110, 7, 8), ready(110, 114, 8), ready(114, 130)]);
  assert.deepEqual(result.turns, [
    { partition: 8, through, claimedAtMs: 114, releasedAtMs: 120, outcome: 'read' },
    { partition: 7, through, claimedAtMs: 110, releasedAtMs: 125, outcome: 'failed' },
  ]);
});

test('sequence gaps and replacement censor readiness and unmatched claims', () => {
  const result = summarize([
    edge(0, 100, scan(7, 8)),
    edge(1, 104, claim(7)),
    edge(2, 106, scan(99), other),
    edge(4, 110, release(7)),
    edge(5, 114, scan(8)),
    edge(6, 116, claim(8)),
    edge(0, 120, release(8, 'interrupted'), consumer, 'worker-b'),
    edge(1, 124, scan(9), consumer, 'worker-b'),
    edge(2, 126, claim(9), consumer, 'worker-b'),
    edge(3, 128, release(9, 'busy'), consumer, 'worker-b'),
  ]);
  assert.deepEqual(result.readiness, [
    ready(100, 104, 7, 8),
    ready(104, 106, 8),
    ready(114, 116, 8),
    ready(124, 126, 9),
    ready(126, 128),
  ]);
  assert.deepEqual(result.turns, [{ partition: 9, through, claimedAtMs: 126, releasedAtMs: 128, outcome: 'busy' }]);
});

test('reset clears readiness and complete grants may drain across it', () => {
  const result = summarize([
    edge(0, 90, scan(7)),
    edge(1, 95, claim(7)),
    edge(2, 105, release(7)),
    edge(3, 110, scan(7)),
    edge(4, 115, claim(7)),
    edge(5, 120, reset),
    edge(6, 125, release(7, 'interrupted')),
    edge(7, 130, scan(8)),
    edge(8, 135, claim(8)),
    edge(9, 150, release(8)),
  ]);
  assert.deepEqual(result.readiness, [
    ready(100, 110),
    ready(110, 115, 7),
    ready(115, 120),
    ready(130, 135, 8),
    ready(135, 140),
  ]);
  assert.deepEqual(result.turns, [
    { partition: 7, through, claimedAtMs: 115, releasedAtMs: 125, outcome: 'interrupted' },
  ]);
});

test('claim pairs can be observed before the first ready-state scan', () => {
  assert.deepEqual(summarize([edge(4, 110, claim(7)), edge(5, 120, release(7, 'stopped'))]), {
    readiness: [],
    turns: [{ partition: 7, through, claimedAtMs: 110, releasedAtMs: 120, outcome: 'stopped' }],
    readyWaits: [],
  });
});

test('ready waits match a continuous home head even when its grant does not release', () => {
  const advanced = '9007199254740994';
  const changed = scan(8, 9);
  changed.homes.push({ partition: 7, through: advanced });
  const result = summarize([
    edge(0, 95, scan(7)),
    edge(1, 100, claim(7)),
    edge(2, 101, release(7)),
    edge(3, 103, scan(7, 8, 9)),
    edge(4, 108, changed),
    edge(5, 110, claim(7, advanced)),
    edge(6, 112, claim(8)),
    edge(7, 114, reset),
    edge(8, 117, claim(9)),
    edge(9, 118, release(9)),
    edge(10, 122, scan(10)),
    edge(12, 125, claim(10)),
    edge(13, 127, release(10)),
    edge(14, 130, scan(11)),
    edge(15, 135, claim(11, advanced)),
  ]);
  assert.deepEqual(result.readyWaits, [
    { partition: 7, through: advanced, observedReadyAtMs: 108, claimedAtMs: 110, observedReadyToClaimMs: 2 },
    { partition: 8, through, observedReadyAtMs: 103, claimedAtMs: 112, observedReadyToClaimMs: 9 },
  ]);
  assert.equal(
    result.turns.some(({ partition }) => partition === 8),
    false,
  );
});

test('parking reports separate complete waits and uses the latest previous grant on each resumption', () => {
  const scheduleObservations = [
    edge(0, 100, scan(7, 8)),
    edge(1, 104, claim(7)),
    edge(2, 108, release(7, 'parked')),
    edge(3, 110, claim(8)),
    edge(4, 114, release(8)),
    edge(5, 120, resume(7, 1)),
    edge(6, 123, release(7, 'parked')),
    edge(7, 126, resume(7, 5)),
    edge(8, 130, release(7)),
  ];
  const result = summarize(scheduleObservations);
  assert.deepEqual(
    result.readyWaits.map(({ partition, claimedAtMs }) => [partition, claimedAtMs]),
    [
      [7, 104],
      [8, 110],
    ],
  );
  assert.deepEqual(
    result.turns.map(({ partition, outcome, resumed }) => [partition, outcome, resumed]),
    [
      [7, 'parked', undefined],
      [8, 'read', undefined],
      [7, 'parked', true],
      [7, 'read', true],
    ],
  );
  assert.deepEqual(result.parkedWaits, [
    {
      partition: 7,
      through,
      session: 'worker-a',
      parkedGrantSequence: 1,
      parkedSequence: 2,
      resumedGrantSequence: 5,
      parkedAtMs: 108,
      resumedAtMs: 120,
      observedParkedMs: 12,
    },
    {
      partition: 7,
      through,
      session: 'worker-a',
      parkedGrantSequence: 5,
      parkedSequence: 6,
      resumedGrantSequence: 7,
      parkedAtMs: 123,
      resumedAtMs: 126,
      observedParkedMs: 3,
    },
  ]);
  assert.deepEqual(
    summarizeSubjectQueue({
      intervalMs: [100, 140],
      consumer,
      incarnation: 'subject-physical-uuid',
      books: [],
      scheduleObservations,
    }).observedParkedWaits,
    result.parkedWaits,
  );
});

test('a gap, reset, replacement, or truncated prefix censors parked waits', () => {
  const beforePark = [edge(0, 100, claim(7)), edge(1, 104, release(7, 'parked'))];
  for (const observations of [
    [...beforePark, edge(3, 110, resume(7, 0))],
    [...beforePark, edge(2, 108, reset), edge(3, 110, resume(7, 0))],
    [...beforePark, edge(1, 110, resume(7, 0), consumer, 'worker-b')],
    [edge(4, 106, scan(7)), edge(5, 110, resume(7, 0))],
  ]) {
    const result = summarize(observations);
    assert.deepEqual(result.parkedWaits, []);
    assert.deepEqual(result.readyWaits, []);
  }
  assert.deepEqual(summarize([...beforePark, edge(2, 110, resume(7, 0))], [105, 140]).parkedWaits, []);
});

test('a fully observed parking edge rejects a conflicting resumption or ready scan', () => {
  const beforePark = [edge(0, 100, scan(7)), edge(1, 102, claim(7)), edge(2, 104, release(7, 'parked'))];
  assert.throws(() => summarize([...beforePark, edge(3, 110, resume(7, 0))]), /conflicts/);
  assert.throws(() => summarize([...beforePark, edge(3, 110, resume(7, 1, '1'))]), /conflicts/);
  assert.throws(() => summarize([...beforePark, edge(3, 110, claim(7))]), /conflicts/);
  assert.throws(() => summarize([...beforePark, edge(3, 110, scan(7))]), /ready homes/);
});

test('rejects retrograde trace and overlapping same-home work', () => {
  const conflicting = scan(7);
  conflicting.homes.push({ partition: 7, through: '1' });
  assert.throws(() => summarize([edge(0, 100, scan(7)), edge(0, 110, claim(7))]), /sequence/);
  assert.throws(() => summarize([edge(0, 110, scan(7)), edge(1, 100, claim(7))]), /unordered/);
  assert.throws(() => summarize([edge(0, 100, claim(7)), edge(1, 110, claim(7))]), /overlapping/);
  assert.throws(() => summarize([edge(0, 100, claim(7)), edge(1, 110, scan(7))]), /ready homes/);
  assert.throws(() => summarize([edge(0, 100, conflicting)]), /conflicting head positions/i);
});
