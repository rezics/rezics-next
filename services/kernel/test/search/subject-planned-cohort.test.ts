import { expect, test } from 'bun:test';
import {
  capturePlannedSubjectCohortCut,
  finalizePlannedSubjectCohort,
  type NativeSubjectCohortCut,
  type PlannedSubjectCohortCut,
} from './support/subject-planned-cohort.ts';
import type { SubjectPublicationRosterEntry } from './support/subject-publication-roster.ts';

const scope = {
  runId: 'owned-subject-test',
  clock: 'fixture-monotonic',
  workload: 'planned-book-creates',
  release: 'fixture-release',
  consumer: 'subject-consumer',
  incarnation: 'subject-incarnation',
  resetRevision: '42',
  complete: true,
} as const;
const first = { key: 'first', title: 'First Book', birth: { id: 'first-book', home: 3, epoch: 1, position: '11' } };
const second = { key: 'second', title: 'Second Book', birth: { id: 'second-book', home: 4, epoch: 2, position: '24' } };
const pending = { key: second.key, title: second.title, birth: null };

function nativeCut(
  readBracketMs: NativeSubjectCohortCut['readBracketMs'],
  roster: readonly SubjectPublicationRosterEntry[],
): NativeSubjectCohortCut {
  return {
    ...scope,
    readBracketMs,
    books: roster.flatMap(({ birth }) => {
      if (!birth) return [];
      const { id, home, epoch, position } = birth;
      return [{ id, home, epoch, birth: { epoch, position }, settlement: null, checkpoint: null }];
    }),
  };
}

function rawCut(start: number, roster: readonly SubjectPublicationRosterEntry[]): PlannedSubjectCohortCut {
  return { ...nativeCut([start, start + 10], roster), nativeReadBracketMs: [start + 3, start + 7], roster };
}

function cover(cut: PlannedSubjectCohortCut, index: number) {
  const book = cut.books[index]!;
  const { id, home, epoch } = book;
  book.checkpoint = { consumer: cut.consumer, home, epoch, position: '101' };
  book.settlement = {
    id,
    home,
    epoch,
    incarnation: cut.incarnation,
    sourcePosition: '99',
    physicalVersion: '99',
    visibleTransactionId: 'writer-completion',
    settledTransactionId: 'writer-completion',
  };
}

test('planned capture encloses the inner read and retains the exact ordered plan', async () => {
  const roster = [first, pending];
  const trace: string[] = [];
  let inner: NativeSubjectCohortCut | undefined;
  const cut = await capturePlannedSubjectCohortCut(
    async () => {
      trace.push('roster');
      return roster;
    },
    async (books) => {
      trace.push('native');
      expect(books).toEqual([{ id: first.birth.id, home: first.birth.home, epoch: first.birth.epoch }]);
      inner = nativeCut([performance.now(), performance.now()], roster);
      return inner;
    },
  );
  expect(trace).toEqual(['roster', 'native', 'roster']);
  expect(cut).toMatchObject({ ...scope, roster, books: inner!.books, nativeReadBracketMs: inner!.readBracketMs });
  expect(cut!.readBracketMs[0]).toBeLessThanOrEqual(inner!.readBracketMs[0]);
  expect(cut!.readBracketMs[1]).toBeGreaterThanOrEqual(inner!.readBracketMs[1]);
});

test('missing or zero-born rosters do not start a native cut', async () => {
  const call = async () => {
    throw new Error('Unexpected native cut');
  };
  for (const roster of [null, [], [pending]]) {
    expect(await capturePlannedSubjectCohortCut(async () => roster, call)).toBeUndefined();
  }
});

test('movement, foreign native evidence and a stale native bracket censor the whole cut', async () => {
  const roster: SubjectPublicationRosterEntry[] = [first, pending];
  let reads = 0;
  expect(
    await capturePlannedSubjectCohortCut(
      async () => {
        if (reads++) roster[1] = second;
        return roster;
      },
      async () => nativeCut([performance.now(), performance.now()], [first]),
    ),
  ).toBeUndefined();
  const stable = async () => [first, pending];
  const wrongBirth = { ...first, birth: { ...first.birth, position: '12' } };
  expect(
    await capturePlannedSubjectCohortCut(stable, async () =>
      nativeCut([performance.now(), performance.now()], [wrongBirth]),
    ),
  ).toBeUndefined();
  expect(await capturePlannedSubjectCohortCut(stable, async () => nativeCut([0, 0], [first]))).toBeUndefined();
  expect(await capturePlannedSubjectCohortCut(stable, async () => undefined)).toBeUndefined();
});

test('finalization tags earlier unborn membership without copying future proof', () => {
  const early = rawCut(10, [first, pending]);
  const terminal = rawCut(30, [first, second]);
  cover(terminal, 1);
  const finalized = finalizePlannedSubjectCohort([early, terminal]);
  expect(finalized).toEqual([
    {
      ...scope,
      readBracketMs: [10, 20],
      books: [
        early.books[0]!,
        {
          id: second.birth.id,
          home: second.birth.home,
          epoch: second.birth.epoch,
          birth: null,
          settlement: null,
          checkpoint: null,
        },
      ],
    },
    { ...scope, readBracketMs: [30, 40], books: terminal.books },
  ]);
  expect(early.roster[1]?.birth).toBeNull();
  expect(early.books).toHaveLength(1);
});

test('finalization rejects missing terminal births, changed plans, reset and overlapping or backwards cuts', () => {
  const early = rawCut(10, [first, pending]);
  const terminal = rawCut(30, [first, second]);
  const editedTitle = { ...pending, title: 'Different planned title' };
  const movedBirth = { ...first, birth: { ...first.birth, position: '13' } };
  for (const cuts of [
    [early],
    [early, rawCut(30, [first, pending])],
    [rawCut(10, [pending, first]), terminal],
    [rawCut(10, [first, editedTitle]), terminal],
    [rawCut(10, [movedBirth, pending]), terminal],
    [early, { ...terminal, resetRevision: '43' }],
    [early, { ...terminal, incarnation: 'replacement-index' }],
    [early, { ...terminal, nativeReadBracketMs: [25, 35] as const }],
    [early, rawCut(20, [first, second])],
    [early, rawCut(0, [first, second])],
  ]) {
    expect(finalizePlannedSubjectCohort(cuts)).toBeUndefined();
  }
});

test('finalization rejects observed births and either confirmed frontier disappearing', () => {
  const alreadyBorn = rawCut(10, [first, second]);
  const terminal = rawCut(50, [first, second]);
  expect(finalizePlannedSubjectCohort([alreadyBorn, rawCut(30, [first, pending]), terminal])).toBeUndefined();
  cover(alreadyBorn, 0);
  for (const frontier of ['settlement', 'checkpoint'] as const) {
    const intermediate = rawCut(30, [first, second]);
    cover(intermediate, 0);
    intermediate.books[0]![frontier] = null;
    cover(terminal, 0);
    expect(finalizePlannedSubjectCohort([alreadyBorn, intermediate, terminal])).toBeUndefined();
  }
});
