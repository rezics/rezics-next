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
export function createBookIndexSourceAdmission(source: SubjectSource) {
  type Member = {
    id: string;
    floor: PromiseWithResolvers<bigint | undefined>;
    snapshot: PromiseWithResolvers<SubjectSnapshot | undefined>;
  };
  let pending = new Map<number, Member>();

  async function read(members: Map<number, Member>) {
    const submitted = [...members].map(async ([home, member]) => ({
      home,
      member,
      floor: await member.floor.promise,
    }));
    if (members.size < 2) {
      for (const { snapshot } of members.values()) snapshot.resolve(undefined);
      return;
    }
    await Promise.race(submitted);
    const cutoff = setTimeout(() => {
      for (const { floor } of members.values()) floor.resolve(undefined);
    }, BOOK_INDEX_SOURCE_PEER_WAIT_MS);
    const resolved = await Promise.all(submitted);
    clearTimeout(cutoff);
    for (const { member, floor } of resolved) if (floor === undefined) member.snapshot.resolve(undefined);
    const ready = resolved.filter((item): item is typeof item & { floor: bigint } => item.floor !== undefined);
    try {
      if (ready.length < 2) return;
      const shared = await source.readBookIndexCohort!(ready.map(({ member }) => member.id));
      for (const { home, member, floor } of ready) {
        const found = shared.get(member.id);
        if (found?.partition === home && found.position >= floor) member.snapshot.resolve(found);
      }
    } catch {
      // The grouped attempt is read-only. Each original still owns its normal Source path.
    } finally {
      for (const { snapshot } of members.values()) snapshot.resolve(undefined);
    }
  }

  function flush(members: Map<number, Member>) {
    if (pending !== members) return;
    pending = new Map();
    void read(members);
  }

  return (partition: number, id: string): BookIndexSourceAdmission => {
    const readOwn = () => readCreditIndexSnapshot(source, partition, [id]);
    if (!source.readBookIndexCohort || pending.has(partition)) return { read: readOwn, skip() {} };
    const member = {
      id,
      floor: Promise.withResolvers<bigint | undefined>(),
      snapshot: Promise.withResolvers<SubjectSnapshot | undefined>(),
    };
    const members = pending;
    members.set(partition, member);
    if (members.size === BOOK_INDEX_COHORT_WIDTH) flush(members);
    else if (members.size === 1) setImmediate(flush, members);
    return {
      async read(minimum) {
        member.floor.resolve(minimum);
        return (await member.snapshot.promise) ?? readOwn();
      },
      skip() {
        member.floor.resolve(undefined);
        member.snapshot.resolve(undefined);
      },
    };
  };
}
