import type { Pool } from 'pg';
import { awaitRelayTransport } from '../events/relay-transport.ts';
import { projectCreditSearch, type CreditSearchIndexProjection } from './credit-search.ts';
import { SearchUnavailableError } from './operation-outcomes.ts';
import { BOOK_INDEX_COHORT_WIDTH, type SubjectSnapshot, type SubjectSource } from './source.ts';

/**
 * Index-only input for credit-successor generations. Ordinary readers never call this: creator projections
 * are attached only here, so every document writer receives the same complete-or-incomplete cut per Subject.
 * A producer-supplied `readForIndex` takes precedence. Otherwise use the native empty proof where available
 * and the ordinary credit projection for the remaining visible Subjects.
 */
export async function readCreditIndexSnapshot(
  source: SubjectSource,
  partition: number,
  ids: readonly string[],
): Promise<SubjectSnapshot> {
  if (source.readForIndex) return source.readForIndex(partition, ids);
  return projectIndexCredits(source, partition, await source.read(partition, ids));
}

/** Complete a snapshot already delivered by the rated Source, including when an opening proof was unavailable. */
export async function projectIndexCredits(
  source: SubjectSource,
  partition: number,
  snapshot: SubjectSnapshot,
): Promise<SubjectSnapshot> {
  const creditSearch = new Map<string, CreditSearchIndexProjection>();
  const creditSource = source.creditSearch;
  const visible = snapshot.subjects.filter((subject) => subject.visibility === 'visible' && subject.redirect === null);
  const empty = await creditSource?.projectEmptyForIndex?.(
    partition,
    visible.map(({ id }) => id),
  );
  for (const { id } of visible) {
    const projection =
      empty?.get(id) ??
      (creditSource?.projectForIndex
        ? await creditSource.projectForIndex(id)
        : await projectCreditSearch(creditSource, id));
    // The credit observation can move in a different home without advancing this
    // Subject's external version. Retry the snapshot before writing that version.
    if (projection.state === 'restart') throw new SearchUnavailableError('Credit index observation changed');
    creditSearch.set(id, projection);
  }
  return { ...snapshot, creditSearch };
}

// After a peer reaches its Source boundary, an already admitted sibling can only hold it briefly.
const BOOK_INDEX_SOURCE_PEER_WAIT_MS = 20;

export type BookIndexSourceAdmission = Readonly<{
  read(minimum: bigint): Promise<SubjectSnapshot>;
  skip(): void;
}>;

/** Attach only already admitted originals. Each supplies its own floor after any enrollment has committed. */
export function createBookIndexSourceAdmission(source: SubjectSource, pool?: Pool) {
  type Member = {
    id: string;
    waiting: boolean;
    floor: PromiseWithResolvers<bigint | undefined>;
    snapshot: PromiseWithResolvers<SubjectSnapshot | undefined>;
  };
  type Ready = { home: number; member: Member; floor: bigint };
  type Cohort = {
    members: Map<number, Member>;
    ready: PromiseWithResolvers<Ready[]>;
    leader?: Member;
    projection?: Promise<void>;
  };
  const emptyCohort = (): Cohort => ({ members: new Map(), ready: Promise.withResolvers() });
  let pending = emptyCohort();

  function settle(member: Member, snapshot?: SubjectSnapshot) {
    member.waiting = false;
    member.snapshot.resolve(snapshot);
  }

  async function prepare(cohort: Cohort) {
    const { members } = cohort;
    if (members.size < 2) {
      for (const member of members.values()) settle(member);
      cohort.ready.resolve([]);
      return;
    }
    const submitted = [...members].map(async ([home, member]) => ({
      home,
      member,
      floor: await member.floor.promise,
    }));
    await Promise.race(submitted);
    const cutoff = setTimeout(() => {
      for (const { floor } of members.values()) floor.resolve(undefined);
    }, BOOK_INDEX_SOURCE_PEER_WAIT_MS);
    const resolved = await Promise.all(submitted);
    clearTimeout(cutoff);
    const ready = resolved.filter((item): item is Ready => item.floor !== undefined && item.member.waiting);
    if (ready.length < 2 || !ready.some(({ member }) => member === cohort.leader)) {
      for (const member of members.values()) settle(member);
      cohort.ready.resolve([]);
      return;
    }
    for (const { member, floor } of resolved) if (floor === undefined) settle(member);
    cohort.ready.resolve(ready);
  }

  async function project(ready: Ready[]) {
    try {
      const shared = await source.readBookIndexCohort!(ready.map(({ member }) => member.id));
      for (const { home, member, floor } of ready) {
        const found = shared.get(member.id);
        if (found?.partition === home && found.position >= floor) settle(member, found);
      }
    } catch {
      // The grouped attempt is read-only. Each original still owns its normal Source path.
    } finally {
      for (const { member } of ready) settle(member);
    }
  }

  function flush(cohort: Cohort) {
    if (pending !== cohort) return;
    pending = emptyCohort();
    void prepare(cohort);
  }

  return (partition: number, id: string): BookIndexSourceAdmission => {
    const readOwn = () => readCreditIndexSnapshot(source, partition, [id]);
    if (!source.readBookIndexCohort || pending.members.has(partition)) return { read: readOwn, skip() {} };
    const member = {
      id,
      waiting: true,
      floor: Promise.withResolvers<bigint | undefined>(),
      snapshot: Promise.withResolvers<SubjectSnapshot | undefined>(),
    };
    const cohort = pending;
    cohort.members.set(partition, member);
    if (cohort.members.size === BOOK_INDEX_COHORT_WIDTH) flush(cohort);
    else if (cohort.members.size === 1) setImmediate(flush, cohort);
    return {
      async read(minimum) {
        if (member.waiting) cohort.leader ??= member;
        member.floor.resolve(minimum);
        if (cohort.leader === member) {
          // Charge the shared Source read to the first ready home.
          const ready = await cohort.ready.promise;
          if (ready.length) await (cohort.projection ??= project(ready));
        }
        // Waiting followers hold their home admission and reacquire their grant before using the result.
        const snapshot =
          pool && member.waiting && cohort.leader !== member
            ? await awaitRelayTransport(pool, () => member.snapshot.promise)
            : await member.snapshot.promise;
        return snapshot ?? readOwn();
      },
      skip() {
        member.floor.resolve(undefined);
        settle(member);
      },
    };
  };
}
