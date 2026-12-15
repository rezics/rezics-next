import type { Pool, PoolClient } from 'pg';
import { isPostgresServerError } from '../database/bounded-read-lifetime.ts';
import { withConnection } from '../database/pool.ts';
import type { RelayIntake } from './log.ts';
import { isScheduledRelay, scheduledConsumer } from './relay-context.ts';
import { parseRows, type Envelope, type LogRow } from './validated-log.ts';
import read from './read-change-page.sql';
import advance from './advance-change-page.sql';

// Intake reads one shared bounded suffix. An interested owner may nominate
// a single receiving command after the source checkout has been released.
const maxPairs = 64;
const maxHomes = 32;
// Bound a discovery tick even when the whole 4,096-home map is behind.
export const CHANGE_SCAN_LIMIT = maxHomes * 8;
const positions = 8;
const eventsPerHome = 16;
const pageCheckout = 'events.change-page';
type Home = { partition_no: number; position: string | bigint };
export type ProjectionPage = {
  unaffected(envelopes: readonly Envelope[]): boolean;
  /** Allow an immediate individual grant to consume its own complete native read. */
  intake?: RelayIntake;
  /** Sources not fully described by events must also prove their directory empty. */
  pending?(client: PoolClient, cuts: readonly Home[]): Promise<ReadonlySet<number>>;
  receive?(sources: ReadonlyMap<number, readonly Envelope[]>): Promise<ReadonlySet<number>>;
};
type Cursor = [consumer: string, epoch: number | null, position: string, through: string];
type FrameRow = Omit<LogRow, 'position'> & {
  partition_no: number;
  position: string;
  head_position: string;
  cursors: Cursor[] | null;
};
type Work = { consumer: string; projection: ProjectionPage; homes: readonly Home[] };
type Eligible = {
  consumer: string;
  partition: number;
  epoch: number | null;
  after: bigint;
  through: bigint;
  head: number;
};

export type Opening = <T>(start: () => T) => T;
type Scan = { pool: Pool; openings: Map<number, Opening> };
const scans = new WeakMap<Work, Scan>();
const active = new WeakMap<RelayIntake, { pool: Pool; proof: Eligible; envelopes: Envelope[] }>();

function prepareOpening(scan: Scan, intake: RelayIntake, proof: Eligible, slice: Envelope[]) {
  // Only the first synchronous call under this original grant can use the
  // read. No payload or progress survives suspension, queuing or replay.
  const envelopes = structuredClone(slice);
  const { pool, openings } = scan;
  openings.set(proof.partition, (start) => {
    if (!openings.delete(proof.partition) || active.has(intake)) return start();
    active.set(intake, { pool, proof, envelopes });
    try {
      return start();
    } finally {
      active.delete(intake);
    }
  });
}

export function takeOpening(pool: Pool, consumer: string, partition: number, intake: RelayIntake, limit: number) {
  const first = active.get(intake);
  if (!first) return;
  active.delete(intake);
  const { proof, envelopes } = first;
  if (
    first.pool !== pool ||
    proof.consumer !== consumer ||
    proof.partition !== partition ||
    envelopes.length > limit ||
    !isScheduledRelay(pool) ||
    scheduledConsumer() !== consumer
  )
    return;
  return { checkpoint: { epoch: proof.epoch, position: proof.after }, envelopes, rows: [] };
}

type Dispatch = Map<string, Map<number, { proof: Eligible; slice: readonly Envelope[] }>>;
function capture(rows: FrameRow[], owners: Map<string, Work>, valid: Map<string, Eligible[]>, dispatch: Dispatch) {
  const first = rows[0];
  if (
    !first?.cursors ||
    first.head_epoch === null ||
    rows.length > eventsPerHome ||
    rows.some((row) => row.data === null || row.epoch !== first.head_epoch)
  )
    return;
  const partition = first.partition_no;
  const start = BigInt(first.position) - 1n;
  const parsed = parseRows(
    rows.map((row) => ({ ...row, position: BigInt(row.position) })),
    partition,
    { epoch: first.head_epoch, position: start },
  );
  // The keyset read intentionally omits absent rows. Require every intervening
  // position, not just a valid first and last event.
  if (parsed.reason || parsed.envelopes.some((envelope, i) => envelope.position !== start + 1n + BigInt(i))) return;
  for (const [consumer, epoch, previous, end] of first.cursors) {
    const owner = owners.get(consumer);
    const after = BigInt(previous);
    const through = BigInt(end);
    const slice = parsed.envelopes.slice(Number(after - start), Number(through - start));
    if (!owner || !slice.length || BigInt(slice.length) !== through - after) continue;
    const proof = { consumer, partition, epoch, after, through, head: first.head_epoch };
    try {
      if (!owner.projection.unaffected(slice)) {
        const scan = scans.get(owner);
        const { intake } = owner.projection;
        if (scan && intake && through === BigInt(first.head_position)) {
          // The work still needs an individual grant, owner apply and original
          // checkpoint CAS. Never expose a prefix of an already longer head.
          prepareOpening(scan, intake, proof, slice);
        }
        if (owner.projection.receive && !owner.projection.pending) {
          const sources = dispatch.get(consumer) ?? new Map();
          sources.set(partition, { proof, slice });
          dispatch.set(consumer, sources);
        }
        continue;
      }
    } catch {
      // An owner-specific address or shape failure needs its normal diagnostic.
      continue;
    }
    const approved = valid.get(consumer) ?? [];
    approved.push(proof);
    valid.set(consumer, approved);
  }
}

/** One bounded, validated read for the union of ready subscriptions. The
 * independent expected-position CAS alone advances progress. There is no private
 * progress pointer to recover after process loss, pause or checkpoint reset. */
async function capturePage(client: PoolClient, work: readonly Work[], dispatch: Dispatch) {
  const inputs = work.flatMap(({ consumer, homes }) => homes.map((home) => ({ ...home, consumer })));
  const owners = new Map(work.map((request) => [request.consumer, request]));
  const homes = new Set(inputs.map((input) => input.partition_no));
  if (
    !inputs.length ||
    inputs.length > maxPairs ||
    homes.size > maxHomes ||
    owners.size !== work.length ||
    work.some((request) => new Set(request.homes.map((home) => home.partition_no)).size !== request.homes.length)
  )
    throw new RangeError('Invalid projection page');
  const readPage = (enroll: boolean) =>
    client.query<FrameRow>({
      name: 'events_change_page_v4',
      text: read.sql,
      values: [
        inputs.map((input) => input.partition_no),
        inputs.map((input) => input.consumer),
        inputs.map((input) => String(input.position)),
        positions,
        eventsPerHome,
        enroll,
      ],
    });
  const { rows } = await readPage(true).catch((error: unknown) => {
    if (!isPostgresServerError(error) || error.code !== '55P03') throw error;
    // The failed statement enrolled nobody. Keep committed peers together
    // on this checkout and leave missing rows to their individual grants.
    return readPage(false);
  });
  const valid = new Map<string, Eligible[]>();
  for (const page of Map.groupBy(rows, (row) => row.partition_no).values()) capture(page, owners, valid, dispatch);
  const entries: Eligible[] = [];
  for (const [consumer, approved] of valid) {
    const owner = owners.get(consumer)!;
    const pending = await owner.projection.pending?.(
      client,
      approved.map(({ partition, through }) => ({ partition_no: partition, position: through })),
    );
    for (const proof of approved) if (!pending?.has(proof.partition)) entries.push(proof);
  }
  return entries;
}

async function commitPage(client: PoolClient, entries: readonly Eligible[]) {
  const settled = new Map<string, Set<number>>();
  if (!entries.length) return settled;
  const result = await client.query<{ consumer: string; partition_no: number }>({
    name: 'events_advance_change_page_v1',
    text: advance.sql,
    values: [
      entries.map((e) => e.partition),
      entries.map((e) => e.consumer),
      entries.map((e) => e.epoch ?? -1),
      entries.map((e) => String(e.after)),
      entries.map((e) => e.head),
      entries.map((e) => String(e.through)),
    ],
  });
  for (const { consumer, partition_no } of result.rows) {
    const done = settled.get(consumer) ?? new Set<number>();
    done.add(partition_no);
    settled.set(consumer, done);
  }
  return settled;
}

/** Only original, validated home ranges accepted by the actual receiver may
 * advance. A lost acknowledgement repeats the owner's idempotent operation. */
export async function settleChangePage(pool: Pool, work: readonly Work[]) {
  const dispatch: Dispatch = new Map();
  const result = await withConnection(
    pool,
    async (client) => {
      const entries = await capturePage(client, work, dispatch);
      if (!dispatch.size) return { settled: await commitPage(client, entries) };
      return { entries };
    },
    pageCheckout,
  );
  if (result.settled) return result.settled;
  const entries = result.entries;
  for (const { consumer, projection } of work) {
    const sources = dispatch.get(consumer);
    if (!sources || !projection.receive) continue;
    const payloads = new Map([...sources].map(([home, frame]) => [home, frame.slice] as const));
    const covered = await projection.receive(payloads);
    for (const [home, frame] of sources) if (covered.has(home)) entries.push(frame.proof);
  }
  return withConnection(pool, (client) => commitPage(client, entries), pageCheckout);
}

type Offer = Work & { closed: () => boolean; resolve: (settled?: ReadonlySet<number>) => void };
type Queue = { offers: Offer[]; reported?: boolean };
const queues = new WeakMap<Pool, Queue>();

async function deliver(pool: Pool, queue: Queue, work: Offer[]) {
  try {
    const done = await settleChangePage(pool, work);
    for (const offer of work) offer.resolve(done.get(offer.consumer) ?? new Set<number>());
  } catch (error) {
    // A failed read, lost commit result or contention cannot certify any
    // success. Re-enter through the ordinary native checkpoint.
    if (!queue.reported) {
      queue.reported = true;
      const cause = error instanceof Error ? error.name : 'unknown';
      console.error('Relay change page returned to individual delivery', cause);
    }
    for (const offer of work) {
      scans.get(offer)?.openings.clear();
      offer.resolve();
    }
  }
}

// Serialise checkouts, not the lifetime of an owner's receiving grant.
// Only one page per scheduler and consumer can be outstanding. A receiving
// offer can share a page with its own tick, which already drains as a unit.
function drain(pool: Pool, queue: Queue) {
  while (queue.offers.length) {
    const work: Offer[] = [];
    const unique = new Set<number>();
    let count = 0;
    for (const next of queue.offers) {
      if (count + next.homes.length > maxPairs || work.some(({ consumer }) => consumer === next.consumer)) break;
      if (work.some((w) => w.closed !== next.closed && (w.projection.receive || next.projection.receive))) break;
      for (const { partition_no } of next.homes) unique.add(partition_no);
      if (unique.size > maxHomes) break;
      work.push(next);
      count += next.homes.length;
    }
    queue.offers.splice(0, work.length);
    void deliver(pool, queue, work);
  }
}

export async function settleReadyChanges(
  pool: Pool,
  consumer: string,
  projection: ProjectionPage,
  ready: readonly Home[],
  closed: () => boolean,
) {
  if (ready.length < 4) return;
  let queue = queues.get(pool);
  if (!queue) queues.set(pool, (queue = { offers: [] }));
  const live = queue;
  const accepted = new Set<number>();
  const openings = new Map<number, Opening>();
  for (let offset = 0; offset < Math.min(ready.length, CHANGE_SCAN_LIMIT) && !closed(); offset += maxHomes) {
    const homes = ready.slice(offset, offset + maxHomes);
    if (homes.length < 4) break;
    const completed = await new Promise<ReadonlySet<number> | undefined>((resolve) => {
      const offer: Offer = { consumer, projection, homes, resolve, closed };
      if (!offset && projection.intake && !projection.receive && !projection.pending)
        scans.set(offer, { pool, openings });
      live.offers.push(offer);
      if (live.offers.length === 1) queueMicrotask(() => drain(pool, live));
    });
    // A fully affected page says nothing about the next 32 homes. In
    // particular a receiver may have prepared a cohort for a later grant
    // without being entitled to acknowledge any of its sources yet.
    if (!completed) {
      openings.clear();
      break;
    }
    for (const home of completed) accepted.add(home);
  }
  return { accepted, openings };
}
