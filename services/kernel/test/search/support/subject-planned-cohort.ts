import { isDeepStrictEqual } from 'node:util';
import { PARTITIONS } from '../../../src/route/contract.ts';
import type { captureSubjectCohortCut } from './subject-cohort-capture.ts';
import type { SubjectPublicationRosterEntry } from './subject-publication-roster.ts';

export type NativeSubjectCohortCut = NonNullable<Awaited<ReturnType<typeof captureSubjectCohortCut>>>;
export type PlannedSubjectCohortCut = NativeSubjectCohortCut & {
  roster: readonly SubjectPublicationRosterEntry[];
  nativeReadBracketMs: NativeSubjectCohortCut['readBracketMs'];
};
type Birth = NonNullable<SubjectPublicationRosterEntry['birth']>;
type Book = Pick<Birth, 'id' | 'home' | 'epoch'>;
type CohortMember = NativeSubjectCohortCut['books'][number];
const scopeFields = ['runId', 'clock', 'workload', 'release', 'consumer', 'incarnation', 'resetRevision'] as const;

function bracketValid(bracket: NativeSubjectCohortCut['readBracketMs']) {
  if (!Array.isArray(bracket) || bracket.length !== 2) return false;
  const [start, end] = bracket;
  return Number.isFinite(start) && Number.isFinite(end) && start >= 0 && start <= end;
}

function positionValid(position: unknown): position is string {
  return (
    typeof position === 'string' && /^[1-9]\d{0,18}$/.test(position) && BigInt(position) <= 9_223_372_036_854_775_807n
  );
}

function rosterBirths(roster: readonly SubjectPublicationRosterEntry[]) {
  const keys = new Set<string>();
  const ids = new Set<string>();
  const positions = new Set<string>();
  const births: Birth[] = [];
  for (const { key, title, birth } of roster) {
    if (typeof key !== 'string' || !key || typeof title !== 'string' || !title || keys.has(key)) return;
    keys.add(key);
    if (birth === null) continue;
    if (!birth) return;
    const { id, home, epoch, position } = birth;
    if (
      typeof id !== 'string' ||
      !id ||
      ids.has(id) ||
      !Number.isInteger(home) ||
      home < 0 ||
      home >= PARTITIONS ||
      !Number.isSafeInteger(epoch) ||
      epoch < 1 ||
      !positionValid(position)
    )
      return;
    const identity = `${home}/${epoch}/${position}`;
    if (positions.has(identity)) return;
    ids.add(id);
    positions.add(identity);
    births.push(birth);
  }
  return births;
}

function matchesBornRoster(cut: NativeSubjectCohortCut, births: readonly Birth[]) {
  return (
    cut.complete === true &&
    cut.clock === 'fixture-monotonic' &&
    scopeFields.every((field) => typeof cut[field] === 'string' && cut[field].length > 0) &&
    bracketValid(cut.readBracketMs) &&
    cut.books.length === births.length &&
    cut.books.every(({ id, home, epoch, birth, settlement, checkpoint }, index) => {
      const expected = births[index]!;
      return (
        id === expected.id &&
        home === expected.home &&
        epoch === expected.epoch &&
        birth?.epoch === epoch &&
        birth.position === expected.position &&
        (settlement === null || positionValid(settlement?.sourcePosition)) &&
        (checkpoint === null || positionValid(checkpoint?.position))
      );
    })
  );
}

/** Enclose the native and physical read in matching observations of all planned publication receipts. */
export async function capturePlannedSubjectCohortCut(
  readRoster: () => Promise<readonly SubjectPublicationRosterEntry[] | null>,
  captureKnown: (books: readonly Book[]) => Promise<NativeSubjectCohortCut | undefined>,
): Promise<PlannedSubjectCohortCut | undefined> {
  const startedAtMs = performance.now();
  const roster = structuredClone(await readRoster());
  if (!roster) return;
  const births = rosterBirths(roster);
  if (!births?.length) return;
  const nativeStartedAfterMs = performance.now();
  const native = structuredClone(await captureKnown(births.map(({ id, home, epoch }) => ({ id, home, epoch }))));
  const nativeEndedBeforeMs = performance.now();
  const after = await readRoster();
  const endedAtMs = performance.now();
  if (
    !native ||
    !matchesBornRoster(native, births) ||
    !isDeepStrictEqual(roster, after) ||
    native.readBracketMs[0] < nativeStartedAfterMs ||
    native.readBracketMs[1] > nativeEndedBeforeMs
  )
    return;
  return { ...native, readBracketMs: [startedAtMs, endedAtMs], roster, nativeReadBracketMs: native.readBracketMs };
}

function regresses(previous: string | undefined, next: string | undefined) {
  return previous !== undefined && (next === undefined || BigInt(next) < BigInt(previous));
}

/** Use the terminal roster to tag earlier unborn entries without importing their future birth or frontier evidence. */
export function finalizePlannedSubjectCohort(
  cuts: readonly PlannedSubjectCohortCut[],
): NativeSubjectCohortCut[] | undefined {
  const last = cuts.at(-1);
  if (cuts.length < 2 || !last) return;
  const finalBirths = rosterBirths(last.roster);
  if (!finalBirths?.length || finalBirths.length !== last.roster.length) return;

  const finalized: NativeSubjectCohortCut[] = [];
  for (const { roster, nativeReadBracketMs, ...cut } of cuts) {
    const births = rosterBirths(roster);
    const prior = finalized.at(-1);
    if (
      !births?.length ||
      !matchesBornRoster(cut, births) ||
      roster.length !== last.roster.length ||
      !scopeFields.every((field) => cut[field] === last[field]) ||
      !bracketValid(nativeReadBracketMs) ||
      nativeReadBracketMs[0] < cut.readBracketMs[0] ||
      nativeReadBracketMs[1] > cut.readBracketMs[1] ||
      (prior && cut.readBracketMs[0] <= prior.readBracketMs[1])
    )
      return;

    const books: CohortMember[] = [];
    let known = 0;
    for (const [index, { key, title, birth }] of roster.entries()) {
      const planned = last.roster[index]!;
      const { id, home, epoch } = finalBirths[index]!;
      const member = birth ? cut.books[known++]! : { id, home, epoch, birth: null, settlement: null, checkpoint: null };
      const previous = prior?.books[index];
      if (
        key !== planned.key ||
        title !== planned.title ||
        (birth !== null && !isDeepStrictEqual(birth, planned.birth)) ||
        (previous?.birth && !birth) ||
        regresses(previous?.settlement?.sourcePosition, member.settlement?.sourcePosition) ||
        regresses(previous?.checkpoint?.position, member.checkpoint?.position)
      )
        return;
      books.push(member);
    }
    finalized.push({ ...cut, books });
  }
  return finalized;
}
