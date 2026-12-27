/** Library-owned, disposable structural order. Nothing here grants read access.
 * The scheduler advances one due Collection. A failed turn yields its place immediately
 * and an expired appointment can be taken over on another worker. */
import { randomUUID } from 'node:crypto';
import { sumBounds, type Bound } from '@rezics/bounds';
import type { Pool, PoolClient } from 'pg';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { withBoundedCommandConnection } from '../database/pool.ts';
import { routeOf } from '../route/route.ts';
import { openCollectionBarrier, readCollectionChanges } from '../semantic/collection-changes.ts';
import { selectedCost } from '../work/selected-runtime-cost.ts';
import { CANONICAL_SOURCE_RECEIVING_COST } from './canonical-source-bounds.ts';
import { withCollectionReadConnection } from './collection-read-connection.ts';
import { CollectionSourceLedger } from './collection-native-work.ts';
import { readNativeCollectionMetadata, type NativeCollectionMetadata } from './collection-source-native.ts';
import type { CollectionTitleProjector, WorkDimensions } from './contract/index.ts';
import { cutCost, readCuratedHead } from './direct-collection-head.ts';
import { resumeCollection, settleCollection } from './direct-collection-groups.ts';
import { unavailable } from './direct-collection-proof.ts';
import range from './direct-collection-range.sql';
import apply from './collection-title-apply.sql';
import drain from './collection-title-drain.sql';
import due from './collection-title-due.sql';
import intersect from './collection-title-intersect.sql';

type Input = Readonly<{ pool: Pool; deadline: number; projector(): Promise<CollectionTitleProjector> }>;
type Ticket = {
  route: number;
  collectionId: string;
  owner: string;
  generation: string;
  basis: string;
  build: string;
  version: string;
  state: 'pending' | 'scan' | 'repair' | 'ready' | 'drain';
  format: string | null;
  lineage: string | null;
  stamp: string | null;
  frontier: string | null;
  more: boolean;
};

const width = 100;
const hex = /^[a-f0-9]{64}$/;
// Two structural transactions (read, settle). On source loss the second
// may have reserved a whole write packet before switching to bounded drain.
function allowance() {
  return sumBounds(CANONICAL_SOURCE_RECEIVING_COST().metadata, {
    ...selectedCost(8192, 2048, 48, 1024 * 1024),
    candidateKeys: 2 * width + 64,
    witnessKeys: 2 * width,
  });
}

function packet(n: number, cost: Bound) {
  return { ...cost, candidateKeys: n, witnessKeys: n };
}

function locator(ticket: Ticket) {
  return { route: ticket.route, collection_id: ticket.collectionId, build: ticket.build, version: ticket.version };
}

async function retire(input: Input, ledger: CollectionSourceLedger, ticket: Ticket) {
  return ledger.bounded(
    { statements: 1, nativeRows: 768, nativePoints: 208, emptySeeks: 5, candidateKeys: 64, bytes: 8192 },
    () =>
      withBoundedCommandConnection(input.pool, input.deadline, async (client) => {
        const row = await nativeSourceQuery(client, drain, locator(ticket));
        return !!row?.removed || ticket.more;
      }),
  );
}

// The structural cut is held through the local read or write only. Never run
// Semantic change observers or the Search projector in this transaction.
async function pinned<T>(
  input: Input,
  ledger: CollectionSourceLedger,
  ticket: Ticket,
  metadata: NativeCollectionMetadata,
  body: Bound,
  run: (client: PoolClient) => Promise<T>,
) {
  return ledger.bounded(sumBounds(selectedCost(48, 10, 6, 16384), body), () =>
    withBoundedCommandConnection(input.pool, input.deadline, async (client) => {
      await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
      // Bounded command lifetime owns rollback and discards uncertain leases.
      const head = await readCuratedHead(client, metadata, true);
      const result =
        head && head.generation === ticket.generation && head.basis.digest === ticket.basis ? await run(client) : null;
      await client.query('COMMIT');
      return result;
    }),
  );
}

type Page = {
  state: 'scan' | 'repair' | 'ready';
  frontier: string | null;
  terminals: string[];
  stamp: string;
  repair: boolean;
  idle: boolean;
};

async function scan(client: PoolClient, ticket: Ticket, stamp: string): Promise<Page> {
  const { route, collectionId, generation, basis } = ticket;
  const after = resumeCollection(ticket.frontier, basis, route);
  const rows = await nativeSourceQuery(client, range, {
    route,
    collection_id: collectionId,
    generation,
    limit: width,
    terminal: after?.terminal ?? null,
    original: after?.original ?? null,
    occurrence: after?.occurrence ?? null,
  });
  // Validate every live occurrence. Take one structural key even if no current
  // guest could disclose that group. All supports remain on the canonical side.
  const page = settleCollection(
    basis,
    route,
    after,
    width,
    rows,
    rows.map(() => true),
  );
  return {
    state: page.next ? 'scan' : 'repair',
    frontier: page.next,
    terminals: page.witnesses.map((r) => r.terminal),
    stamp,
    repair: false,
    idle: false,
  };
}

async function touched(client: PoolClient, ticket: Ticket, ids: string[]) {
  if (!ids.length) return [];
  const rows = await nativeSourceQuery(client, intersect, {
    route: ticket.route,
    collection_id: ticket.collectionId,
    generation: ticket.generation,
    ids,
  });
  const pending = new Set(ids);
  const terminals = new Set<string>();
  for (const { id, original, terminal } of rows) {
    if (!id || !pending.delete(id) || (terminal && terminal !== id) || (terminal && original && terminal !== original))
      unavailable();
    const target = terminal ?? original;
    if (target !== null) {
      if (routeOf(target) === null) unavailable();
      terminals.add(target);
    }
  }
  if (pending.size) unavailable();
  return [...terminals];
}

async function prepare(
  input: Input,
  ledger: CollectionSourceLedger,
  ticket: Ticket,
  metadata: NativeCollectionMetadata,
) {
  const observe = {
    pool: input.pool,
    deadline: input.deadline,
    charge: (used: WorkDimensions) => ledger.take({ reservationId: ledger.initial.reservationId, used }),
  };
  const read = <T>(body: Bound, run: (client: PoolClient) => Promise<T>) =>
    pinned(input, ledger, ticket, metadata, body, run);
  if (ticket.state === 'scan' || ticket.state === 'pending') {
    const barrier = ticket.state === 'pending' ? await openCollectionBarrier(observe) : ticket;
    const { stamp, lineage } = barrier;
    if (!stamp || !lineage) unavailable();
    const page = await read(packet(width, selectedCost(808, 101, 1, 65536)), (client) => scan(client, ticket, stamp));
    return page && { page, lineage };
  }
  if (!ticket.stamp || !ticket.lineage) unavailable();
  const barrier = await openCollectionBarrier(observe);
  if (barrier.lineage !== ticket.lineage) return null;
  if (!barrier.stamp) unavailable();
  if (BigInt(barrier.stamp) < BigInt(ticket.stamp)) return null;
  // No upper filter. A changed key can have been overwritten past the new
  // barrier. Only the first paid prefix, capped at the barrier, can advance.
  const changes = await readCollectionChanges({ ...observe, after: ticket.stamp, limit: width + 1, statements: false });
  if (changes.reset || changes.lineage !== ticket.lineage) return null;
  const prefix = changes.changes.slice(0, width);
  const more = changes.changes.length > width;
  const last = prefix.at(-1)?.stamp;
  const stamp = more && last && BigInt(last) < BigInt(barrier.stamp) ? last : barrier.stamp;
  const ids = [...new Set(prefix.map((r) => r.id))];
  const terminals = ids.length
    ? await read(packet(ids.length, selectedCost(8 + 16 * ids.length, 2 * ids.length, 1, 16384)), (client) =>
        touched(client, ticket, ids),
      )
    : [];
  if (!terminals) return null;
  const repair = terminals.length > 0;
  const idle = !more && !repair;
  // After touching any support, require one more fully observed suffix to
  // cover concurrent changes. A disjoint stamp alone preserves the order.
  const page: Page = {
    state: idle || (ticket.state === 'ready' && !repair) ? 'ready' : 'repair',
    frontier: null,
    stamp,
    terminals,
    repair,
    idle,
  };
  return { page, lineage: barrier.lineage };
}

async function advance(
  input: Input,
  ledger: CollectionSourceLedger,
  ticket: Ticket,
  metadata: NativeCollectionMetadata,
) {
  const projector = await input.projector();
  if (!hex.test(projector.format)) unavailable();
  if (ticket.format !== null && ticket.format !== projector.format) return retire(input, ledger, ticket);
  const target = await prepare(input, ledger, ticket, metadata);
  if (!target) return retire(input, ledger, ticket);
  const { page, lineage } = target;
  const ids = page.terminals;
  const values = ids.length ? await projector.keys(ids) : [];
  if (values.length !== ids.length) unavailable();
  const encoded = values.map((key) => {
    if (
      !(key instanceof Uint8Array) ||
      !key.length ||
      key.length > 1537 ||
      (key[0] !== 0x73 && !(key.length === 1 && key[0] === 0x7a))
    )
      unavailable();
    return Buffer.from(key).toString('hex');
  });
  await projector.confirm();
  const n = ids.length;
  const result = await pinned(
    input,
    ledger,
    ticket,
    metadata,
    packet(n, selectedCost(32 + 12 * n, 12 + 8 * n, 1, 8192 + 4096 * n)),
    async (client) => {
      const moved = await nativeSourceQuery(client, apply, {
        ...locator(ticket),
        generation: ticket.generation,
        basis: ticket.basis,
        format: projector.format,
        lineage,
        state: page.state,
        frontier: page.frontier,
        stamp: page.stamp,
        repair: page.repair,
        idle: page.idle,
        ids,
        encoded,
      });
      if (!moved?.moved || moved.applied !== n) unavailable();
      return true;
    },
  );
  if (!result) return retire(input, ledger, ticket);
  return !page.idle || ticket.more;
}

export async function maintainCollectionTitles(input: Input): Promise<boolean> {
  const { pool, deadline } = input;
  if (!Number.isFinite(deadline) || Date.now() >= deadline) unavailable();
  const ledger = new CollectionSourceLedger({ reservationId: randomUUID(), remaining: allowance() }, deadline);
  const ticket = await ledger.bounded(
    { statements: 1, nativeRows: 24, nativePoints: 8, emptySeeks: 2, bytes: 8192 },
    () =>
      withBoundedCommandConnection(pool, deadline, async (client) => {
        const result = await client.query<Ticket>(
          due.sql,
          nativeQueryValues(due, { until: new Date(deadline).toISOString() }),
        );
        return result.rows[0];
      }),
  );
  if (!ticket) return false;
  if (ticket.state === 'drain') return retire(input, ledger, ticket);
  const { route, collectionId } = ticket;
  if (
    (ticket.state === 'scan') !== (ticket.frontier !== null) ||
    (ticket.state === 'pending') !== (ticket.format === null)
  )
    return retire(input, ledger, ticket);
  const { metadata } = await ledger.run((allowance) =>
    readNativeCollectionMetadata(pool, { route, collectionId }, { deadline, allowance }),
  );
  if (
    !metadata ||
    metadata.state !== 'active' ||
    metadata.authority !== 'curated' ||
    metadata.builtinKind !== null ||
    (metadata.visibility !== 'unlisted' && metadata.visibility !== 'public') ||
    metadata.curatorAccountId !== ticket.owner ||
    routeOf(ticket.owner) !== ticket.route
  )
    return retire(input, ledger, ticket);
  const head = await ledger.bounded(cutCost, () =>
    withCollectionReadConnection(pool, deadline, (client) => readCuratedHead(client, metadata, false)),
  );
  if (!head || head.generation !== ticket.generation || head.basis.digest !== ticket.basis)
    return retire(input, ledger, ticket);
  return advance(input, ledger, ticket, metadata);
}
