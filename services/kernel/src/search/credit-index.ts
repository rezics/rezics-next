import type { Pool } from 'pg';
import { awaitRelayTransport } from '../events/relay-transport.ts';
import { projectCreditSearch, type CreditSearchIndexProjection } from './credit-search.ts';
import { SearchUnavailableError } from './operation-outcomes.ts';
import { ownsBookListingReader, readBookListingCohort } from '../library/listing-counts.ts';
import { hasQueryAccounting } from '../database/pool.ts';
import { SEARCH_IDENTITY_WRITER_CHUNK } from './writer-limits.ts';
import {
  BOOK_INDEX_COHORT_WIDTH,
  type SubjectListingSource,
  type SubjectSnapshot,
  type SubjectSource,
} from './source.ts';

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
  // Population can read 256 Subjects at once. Empty-credit proofs are bounded
  // to one writer window, and a larger request would fall back to per-key reads.
  for (let offset = 0; offset < visible.length; offset += SEARCH_IDENTITY_WRITER_CHUNK) {
    const batch = visible.slice(offset, offset + SEARCH_IDENTITY_WRITER_CHUNK);
    const empty = await creditSource?.projectEmptyForIndex?.(
      partition,
      batch.map(({ id }) => id),
    );
    for (const { id } of batch) {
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
  }
  return { ...snapshot, creditSearch };
}

// The interval starts when a writer can actually read. An admission that is
// still waiting for its enrollment cannot authorize or delay a Source read.
const BOOK_INDEX_SOURCE_PEER_WAIT_MS = 20;

export type BookIndexSourceAdmission = Readonly<{
  read(minimum: bigint): Promise<SubjectSnapshot>;
  listing(snapshot: SubjectSnapshot): Map<string, number> | undefined;
  skip(): void;
}>;

const readers = new WeakMap<SubjectSource, () => Pool | undefined>();
/** A cloned or changed Source still owns its ordinary read semantics. */
export function registerBookIndexReader<T extends SubjectSource>(pool: Pool, source: T): T {
  const { read, readForIndex, readBookIndexCohort, creditSearch } = source;
  readers.set(source, () =>
    source.read === read &&
    source.readForIndex === readForIndex &&
    source.readBookIndexCohort === readBookIndexCohort &&
    source.creditSearch === creditSearch
      ? pool
      : undefined,
  );
  return source;
}

type Reader = 'subject' | 'discovery';
type Ticket = {
  reader?: Reader;
  listing?: SubjectListingSource;
  count?: number;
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
async function project(source: SubjectSource, window: Window, pool?: Pool) {
  const groups = [...window.homes.values()].sort((a, b) => a[0]!.order - b[0]!.order);
  const first = groups[0]![0]!;
  const listing =
    first.listing && pool && groups.every((group) => group.every((ticket) => ticket.listing === first.listing))
      ? first.listing
      : undefined;
  if (!listing && groups.length === 1 && groups[0]!.length === 1) {
    first.done.resolve(undefined);
    return;
  }
  try {
    let snapshots =
      groups.length === 1 && !listing
        ? new Map([[first.id, await readCreditIndexSnapshot(source, first.home, [first.id])]])
        : await source.readBookIndexCohort!(
            groups.map((group) => group[0]!.id),
            listing ? true : undefined,
          );
    // If one shared original is outside the short proof, retain the
    // existing joint single-key read. A refused cohort never proves absence.
    if (groups.length === 1 && groups[0]!.length === 2 && !snapshots.has(first.id))
      snapshots = new Map([[first.id, await readCreditIndexSnapshot(source, first.home, [first.id])]]);
    // The credit close already succeeded. Unadmitted originals never pay
    // a speculative collection lookup and retry through the full reader.
    const admitted = listing
      ? groups.flatMap((tickets) => {
          const { id, home } = tickets[0]!;
          const snapshot = snapshots.get(id);
          const subject = snapshot?.subjects[0];
          return snapshot?.partition === home &&
            snapshot.subjects.length === 1 &&
            subject?.id === id &&
            subject.type === 'schema:Book' &&
            subject.visibility === 'visible' &&
            subject.redirect === null &&
            tickets.some(({ floor }) => snapshot.position >= floor)
            ? [id]
            : [];
        })
      : [];
    const counts =
      listing && pool && admitted.length ? await readBookListingCohort(pool, listing, admitted) : undefined;
    for (const tickets of groups) {
      const snapshot = snapshots.get(tickets[0]!.id);
      for (const [index, ticket] of tickets.entries()) {
        if (snapshot?.partition === ticket.home && snapshot.position >= ticket.floor) {
          const count = counts?.get(ticket.id);
          if (count !== undefined) ticket.count = count;
          ticket.done.resolve(index === 0 ? snapshot : structuredClone(snapshot));
        }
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
export function createBookIndexSourceAdmission(
  source: SubjectSource,
  pool?: Pool,
  reader?: Reader,
  listing?: SubjectListingSource,
) {
  const queue = intake(source, pool, reader);
  return (partition: number, id: string): BookIndexSourceAdmission => {
    const order = queue.next++;
    const readOwn = () => readCreditIndexSnapshot(source, partition, [id]);
    let used = false;
    let delivered: { snapshot: SubjectSnapshot; count: number } | undefined;
    return {
      listing(snapshot) {
        return delivered?.snapshot === snapshot && pool && listing && ownsBookListingReader(pool, listing)
          ? new Map([[id, delivered.count]])
          : undefined;
      },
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
        const native =
          reader &&
          listing &&
          pool &&
          readers.get(source)?.() === pool &&
          !hasQueryAccounting(pool) &&
          ownsBookListingReader(pool, listing);
        const ticket: Ticket = {
          ...(reader && { reader }),
          ...(native && { listing }),
          home: partition,
          id,
          floor: minimum,
          order,
          done,
        };
        group.push(ticket);
        window.homes.set(partition, group);
        if (leader) window.timer = setTimeout(seal, BOOK_INDEX_SOURCE_PEER_WAIT_MS, queue, window);
        if (window.homes.size === BOOK_INDEX_COHORT_WIDTH) seal(queue, window);
        if (leader) {
          // Collect peers without occupying a database turn. Keep admission:
          // every follower depends on this owner returning to read the Source.
          if (pool) await awaitRelayTransport(pool, () => window.seal.promise);
          else await window.seal.promise;
          await project(source, window, pool);
        }
        const snapshot = pool && !leader ? await awaitRelayTransport(pool, () => done.promise) : await done.promise;
        if (snapshot && ticket.count !== undefined) delivered = { snapshot, count: ticket.count };
        return snapshot ?? readOwn();
      },
      skip() {
        used = true;
      },
    };
  };
}
