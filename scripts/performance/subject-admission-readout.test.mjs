import assert from 'node:assert/strict';
import test from 'node:test';
import { summarizeSubjectAdmission } from './subject-admission-readout.mjs';

const scope = {
  runId: 'subject-fixture',
  clock: 'fixture-monotonic',
  workload: 'paced-native-books',
  release: 'installed-release',
  consumer: 'current-subject',
  incarnation: 'physical-current',
  resetRevision: '20',
};
const originMs = 120;
const slot = (key, title, offsetMs) => ({ key, title, offsetMs });
const warmupSlot = { key: 'warm', title: 'Warm Book' };
const first = slot('first', 'First Book', 0);
const skipped = slot('skip', 'Skipped Book', 2);
const lostAck = slot('lost-ack', 'Lost acknowledgement Book', 8);
const failed = slot('failed', 'Failed Book', 12);
const last = slot('last', 'Last Book', 17);

const birth = (id, home, position) => ({ id, home, epoch: 1, position });
const warmBirth = birth('warm-book', 7, '10');
const firstBirth = birth('first-book', 7, '11');
const lostBirth = birth('unacknowledged-book', 7, '12');
const lastBirth = birth('last-book', 9, '14');

function book({ title }, born, enqueueBracketMs) {
  return { id: born.id, home: born.home, title, revision: 1, etag: '"1"', enqueueBracketMs };
}

function cut(roster, readBracketMs, nativeReadBracketMs) {
  return {
    ...scope,
    complete: true,
    readBracketMs,
    nativeReadBracketMs,
    roster,
    books: roster.flatMap(({ birth: born }) => {
      if (!born) return [];
      const { id, home, epoch, position } = born;
      return [{ id, home, epoch, birth: { epoch, position }, settlement: null, checkpoint: null }];
    }),
  };
}

function sample() {
  const initial = [warmupSlot, first, skipped, lostAck, failed, last].map(({ key, title }) => ({
    key,
    title,
    birth: null,
  }));
  const opening = initial.map((entry, index) => ({ ...entry, birth: index === 0 ? warmBirth : null }));
  const terminal = [warmBirth, firstBirth, null, lostBirth, null, lastBirth].map((born, index) => ({
    ...initial[index],
    birth: born,
  }));
  return structuredClone({
    admission: {
      originMs,
      maxOutstanding: 1,
      initial,
      warmup: [{ key: warmupSlot.key, book: book(warmupSlot, warmBirth, [90, 98]) }],
      ledger: [
        {
          planned: first,
          status: 'completed',
          sentOffsetMs: 1,
          completedOffsetMs: 7,
          book: book(first, firstBirth, [121.25, 126]),
        },
        {
          planned: skipped,
          status: 'skipped',
          reason: 'outstanding-limit',
          sentOffsetMs: null,
          completedOffsetMs: null,
          skippedOffsetMs: 2,
        },
        {
          planned: lostAck,
          status: 'failed',
          sentOffsetMs: 9,
          completedOffsetMs: 11,
          error: 'Acknowledgement unavailable',
        },
        { planned: failed, status: 'failed', sentOffsetMs: 12, completedOffsetMs: 16, error: 'Request failed' },
        {
          planned: last,
          status: 'completed',
          sentOffsetMs: 20,
          completedOffsetMs: 24,
          book: book(last, lastBirth, [140, 143]),
        },
      ],
    },
    plannedCohortCuts: {
      opening: cut(opening, [100, 105], [101, 104]),
      terminal: cut(terminal, [147, 149], [148, 148]),
    },
  });
}

test('paced admission distinguishes declared slots, observed offers and exact native births', () => {
  const observed = summarizeSubjectAdmission(sample());
  assert.deepEqual(observed.scope, scope);
  assert.equal(observed.originMs, originMs);
  assert.equal(observed.maxOutstanding, 1);
  assert.deepEqual(observed.terminalReadBracketMs, [147, 149]);
  assert.deepEqual(observed.counts, {
    planned: 5,
    attempted: 4,
    httpAcknowledged: 2,
    nativeAdmitted: 3,
    skipped: 1,
    failed: 2,
    failedWithNativeAdmission: 1,
  });
  assert.deepEqual(
    observed.offers.map(
      ({
        key,
        status,
        plannedOffsetMs,
        offerStartOffsetMs,
        completedOffsetMs,
        skippedOffsetMs,
        httpRequestStartOffsetMs,
        httpResponseOffsetMs,
        nativeBirth: born,
      }) => [
        key,
        status,
        plannedOffsetMs,
        offerStartOffsetMs,
        completedOffsetMs,
        skippedOffsetMs,
        httpRequestStartOffsetMs,
        httpResponseOffsetMs,
        born?.id ?? null,
      ],
    ),
    [
      ['first', 'completed', 0, 1, 7, null, 1.25, 6, 'first-book'],
      ['skip', 'skipped', 2, null, null, 2, null, null, null],
      ['lost-ack', 'failed', 8, 9, 11, null, null, null, 'unacknowledged-book'],
      ['failed', 'failed', 12, 12, 16, null, null, null, null],
      ['last', 'completed', 17, 20, 24, null, 20, 23, 'last-book'],
    ],
  );
  assert.deepEqual(observed.offers[2].nativeBirth, lostBirth);
  assert.deepEqual(observed.nativeAdmissionsByHome, [
    { home: 7, books: 2 },
    { home: 9, books: 1 },
  ]);
});

test('incomplete or foreign scope, plan and birth evidence cannot qualify a paced receipt', () => {
  assert.equal(summarizeSubjectAdmission(null), null);
  assert.equal(summarizeSubjectAdmission({}), null);
  for (const corrupt of [
    ({ admission }) => admission.ledger.pop(),
    ({ admission }) => {
      admission.initial[3].key = admission.initial[2].key;
    },
    ({ admission }) => {
      admission.ledger[0].planned.title = 'Foreign title';
    },
    ({ admission }) => {
      admission.warmup[0].book.id = 'Wrong warmup';
    },
    ({ plannedCohortCuts }) => {
      plannedCohortCuts.terminal.complete = false;
    },
    ({ plannedCohortCuts }) => {
      plannedCohortCuts.terminal.resetRevision = '21';
    },
    ({ plannedCohortCuts }) => {
      plannedCohortCuts.terminal.release = 'other-release';
    },
    ({ plannedCohortCuts }) => {
      plannedCohortCuts.terminal.roster.reverse();
    },
    ({ plannedCohortCuts }) => {
      plannedCohortCuts.terminal.books[2].birth.position = '999';
    },
    ({ plannedCohortCuts }) => {
      plannedCohortCuts.opening.books.push(plannedCohortCuts.terminal.books[1]);
    },
    ({ plannedCohortCuts }) => {
      plannedCohortCuts.opening.nativeReadBracketMs[0] = 99;
    },
  ]) {
    const receipt = sample();
    corrupt(receipt);
    assert.equal(summarizeSubjectAdmission(receipt), null);
  }
});

test('a skipped slot cannot commit and a completed response must bind its exact observed birth', () => {
  const skippedCommit = sample();
  const { terminal } = skippedCommit.plannedCohortCuts;
  terminal.roster[2].birth = birth('unexpected-book', 8, '19');
  skippedCommit.plannedCohortCuts.terminal = cut(terminal.roster, terminal.readBracketMs, terminal.nativeReadBracketMs);
  assert.equal(summarizeSubjectAdmission(skippedCommit), null);

  const missingAckBirth = sample();
  const other = missingAckBirth.plannedCohortCuts.terminal;
  other.roster[1].birth = null;
  missingAckBirth.plannedCohortCuts.terminal = cut(other.roster, other.readBracketMs, other.nativeReadBracketMs);
  assert.equal(summarizeSubjectAdmission(missingAckBirth), null);

  const wrongAck = sample();
  wrongAck.admission.ledger[0].book.id = lastBirth.id;
  assert.equal(summarizeSubjectAdmission(wrongAck), null);
});

test('observed offer, response and outstanding boundaries remain on one clock', () => {
  const tied = sample();
  tied.admission.ledger[0].completedOffsetMs = 2;
  tied.admission.ledger[0].book.enqueueBracketMs[1] = 122;
  assert.equal(summarizeSubjectAdmission(tied).counts.skipped, 1);

  for (const corrupt of [
    ({ admission }) => {
      admission.originMs = 104;
    },
    ({ admission }) => {
      admission.maxOutstanding = 2;
    },
    ({ admission }) => {
      admission.ledger[0].completedOffsetMs = 30;
    },
    ({ admission }) => {
      admission.ledger[2].sentOffsetMs = 7;
    },
    ({ admission }) => {
      admission.ledger[2].completedOffsetMs = 8;
    },
    ({ admission }) => {
      admission.ledger[1].skippedOffsetMs = 8;
    },
    ({ admission }) => {
      admission.ledger[0].book.enqueueBracketMs[0] = 120.5;
    },
    ({ admission }) => {
      admission.ledger[0].book.enqueueBracketMs[1] = 128;
    },
  ]) {
    const receipt = sample();
    corrupt(receipt);
    assert.equal(summarizeSubjectAdmission(receipt), null);
  }
});
