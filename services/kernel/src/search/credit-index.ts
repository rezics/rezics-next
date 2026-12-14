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

// The interval starts when a writer can actually read. An admission that is
// still waiting for its enrollment cannot authorize or delay a Source read.
const BOOK_INDEX_SOURCE_PEER_WAIT_MS = 20;

export type BookIndexSourceAdmission = Readonly<{
  read(minimum: bigint): Promise<SubjectSnapshot>;
  skip(): void;
}>;

type Reader = 'subject' | 'discovery';
type Ticket = {
  reader?: Reader;
  home: number;
  id: string;
  floor: bigint;
  order: number;
  done: PromiseWithResolvers<SubjectSnapshot | undefined>;
};
type Window = {
  homes: Map<number, Ticket[]>;
  seal: PromiseWithResolvers<void>;
  timer?: ReturnType<typeof setTimeout>;
};
type Intake = { pending?: Window; next: number };
const intakes = new WeakMap<SubjectSource, WeakMap<Pool, Intake>>();

function intake(source: SubjectSource, pool?: Pool, reader?: Reader): Intake {
  if (!pool || !reader) return { next: 0 };
  let pools = intakes.get(source);
  if (!pools) intakes.set(source, (pools = new WeakMap()));
  let queue = pools.get(pool);
  if (!queue) pools.set(pool, (queue = { next: 0 }));
  return queue;
}

function seal(queue: Intake, window: Window) {
  if (queue.pending !== window) return;
  delete queue.pending;
  clearTimeout(window.timer);
  window.seal.resolve();
}

/** Physical writers only share input that was requested before this read.
 * They still validate independent version floors and own distinct mutable
 * document preparations, dispatch receipts and visibility checks. */
async function project(source: SubjectSource, window: Window) {
  const groups = [...window.homes.values()].sort((a, b) => a[0]!.order - b[0]!.order);
  const first = groups[0]![0]!;
  if (groups.length === 1 && groups[0]!.length === 1) {
    first.done.resolve(undefined);
    return;
  }
  try {
    const snapshots =
      groups.length === 1
        ? new Map([[first.id, await readCreditIndexSnapshot(source, first.home, [first.id])]])
        : await source.readBookIndexCohort!(groups.map((group) => group[0]!.id));
    for (const tickets of groups) {
      const snapshot = snapshots.get(tickets[0]!.id);
      for (const [index, ticket] of tickets.entries()) {
        if (snapshot?.partition === ticket.home && snapshot.position >= ticket.floor)
          ticket.done.resolve(index === 0 ? snapshot : structuredClone(snapshot));
      }
    }
  } catch {
    // A refused grouped read supplies no authority. Independent owners can
    // still use their normal, fully verified input paths.
  } finally {
    for (const tickets of groups) for (const ticket of tickets) ticket.done.resolve(undefined);
  }
}

/** A released, ready input can join another relay turn on the same physical
 * pool and exact Source. No retained window survives the start of its read. */
export function createBookIndexSourceAdmission(source: SubjectSource, pool?: Pool, reader?: Reader) {
  const queue = intake(source, pool, reader);
  return (partition: number, id: string): BookIndexSourceAdmission => {
    const order = queue.next++;
    const readOwn = () => readCreditIndexSnapshot(source, partition, [id]);
    let used = false;
    return {
      async read(minimum) {
        if (used || !source.readBookIndexCohort) return readOwn();
        used = true;
        const leader = !queue.pending;
        const window: Window = (queue.pending ??= {
          homes: new Map<number, Ticket[]>(),
          seal: Promise.withResolvers<void>(),
        });
        const group = window.homes.get(partition) ?? [];
        if (group.some((peer) => peer.id !== id || peer.reader === reader)) return readOwn();
        const done = Promise.withResolvers<SubjectSnapshot | undefined>();
        group.push({ ...(reader && { reader }), home: partition, id, floor: minimum, order, done });
        window.homes.set(partition, group);
        if (leader) window.timer = setTimeout(seal, BOOK_INDEX_SOURCE_PEER_WAIT_MS, queue, window);
        if (window.homes.size === BOOK_INDEX_COHORT_WIDTH) seal(queue, window);
        if (leader) {
          // Collect peers without occupying a database turn. Keep admission:
          // every follower depends on this owner returning to read the Source.
          if (pool) await awaitRelayTransport(pool, () => window.seal.promise);
          else await window.seal.promise;
          await project(source, window);
        }
        const snapshot = pool && !leader ? await awaitRelayTransport(pool, () => done.promise) : await done.promise;
        return snapshot ?? readOwn();
      },
      skip() {
        used = true;
      },
    };
  };
}
