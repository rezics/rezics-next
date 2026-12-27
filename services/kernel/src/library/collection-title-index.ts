/** Library-owned, disposable structural order. Nothing here grants read access.
 * List turns are independent of the shared change publisher. Failed claims
 * rotate and an expired appointment can be taken over on another worker. */
import { randomUUID } from 'node:crypto';
import { sumBounds, type Bound } from '@rezics/bounds';
import type { Pool, PoolClient } from 'pg';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { withBoundedCommandConnection } from '../database/pool.ts';
import { routeOf } from '../route/route.ts';
import { selectedCost } from '../work/selected-runtime-cost.ts';
import { CANONICAL_SOURCE_RECEIVING_COST } from './canonical-source-bounds.ts';
import { withCollectionReadConnection } from './collection-read-connection.ts';
import { CollectionSourceLedger } from './collection-native-work.ts';
import { titlePacket } from './collection-title-packet.ts';
import { readNativeCollectionMetadata, type NativeCollectionMetadata } from './collection-source-native.ts';
import type { CollectionTitleProjector } from './contract/index.ts';
import { cutCost, readCuratedHead } from './direct-collection-head.ts';
import { resumeCollection, settleCollection } from './direct-collection-groups.ts';
import { unavailable } from './direct-collection-proof.ts';
import range from './direct-collection-range.sql';
import apply from './collection-title-apply.sql';
import drain from './collection-title-drain.sql';
import due from './collection-title-due.sql';
import dirty from './collection-title-dirty.sql';
import register from './collection-title-register.sql';

export { publishCollectionTitleChanges } from './collection-title-publication.ts';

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
  installation: string | null;
  publication: string | null;
  epoch: string | null;
  frontier: string | null;
  more: boolean;
};

const width = 100;
const hex = /^[a-f0-9]{64}$/;
// Each support pays a range read, two reverse edges and one key write.
// A losing final cut can owe the first withdrawal page in that same turn.
function allowance() {
  return sumBounds(CANONICAL_SOURCE_RECEIVING_COST().metadata, {
    ...selectedCost(8192, 3072, 48, 1024 * 1024),
    candidateKeys: 4 * width + 64,
    witnessKeys: 4 * width,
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
    { statements: 1, nativeRows: 1024, nativePoints: 280, emptySeeks: 8, candidateKeys: 64, bytes: 8192 },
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
  changed: { subject: string; mark: string }[];
};

async function scan(client: PoolClient, ticket: Ticket, epoch: string): Promise<Page | null> {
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
  // Register before leaving this transaction. A publisher that already
  // passed a new edge necessarily predates our later title observation.
  const edges = new Map<string, string>();
  for (const { original, terminal } of rows) {
    for (const subject of [original, terminal]) {
      if (edges.has(subject) && edges.get(subject) !== terminal) return null;
      edges.set(subject, terminal);
    }
  }
  const registered = await nativeSourceQuery(client, register, {
    ...locator(ticket),
    epoch,
    subjects: [...edges.keys()],
    terminals: [...edges.values()],
  });
  if (!registered?.owned) unavailable();
  if (registered.registered !== edges.size) return null;
  return {
    state: page.next ? 'scan' : 'repair',
    frontier: page.next,
    terminals: page.witnesses.map((row) => row.terminal),
    changed: [],
  };
}

async function repair(client: PoolClient, ticket: Ticket): Promise<Page> {
  const rows = await nativeSourceQuery(client, dirty, { build: ticket.build });
  if (rows.length > width) unavailable();
  const terminals = new Set<string>();
  const changed = rows.map(({ subject, terminal, mark }) => {
    if (!mark || !subject || !terminal || routeOf(subject) === null || routeOf(terminal) === null) unavailable();
    terminals.add(terminal);
    return { subject, mark };
  });
  // An empty dirty prefix after EOF or correction must still hold on commit.
  return { state: changed.length ? 'repair' : 'ready', frontier: null, terminals: [...terminals], changed };
}

async function advance(
  epoch: string,
  input: Input,
  ledger: CollectionSourceLedger,
  ticket: Ticket,
  metadata: NativeCollectionMetadata,
) {
  const projector = await input.projector();
  const { format, installation } = projector;
  if (typeof format !== 'string' || !hex.test(format) || typeof installation !== 'string' || !hex.test(installation))
    unavailable();
  if (ticket.state !== 'pending' && (ticket.format !== format || ticket.installation !== installation))
    return retire(input, ledger, ticket);
  const building = ticket.state === 'pending' || ticket.state === 'scan';
  // A raw range contributes at most two distinct reverse edges per row.
  const page = await pinned(
    input,
    ledger,
    ticket,
    metadata,
    building
      ? packet(3 * width, sumBounds(selectedCost(808, 101, 1, 65536), selectedCost(2432, 1408, 1, 65536)))
      : packet(width, selectedCost(408, 2, 1, 16384)),
    (client) => (building ? scan(client, ticket, epoch) : repair(client, ticket)),
  );
  if (!page) return retire(input, ledger, ticket);
  const terminals = Object.freeze(page.terminals);
  const values = terminals.length ? await projector.keys(ticket.build, terminals) : [];
  if (values === 'withdrawn') return retire(input, ledger, ticket);
  const { ids, encoded, proofs } = titlePacket(terminals, values);
  // Confirm outside both structural transactions, even on EOF and a clean
  // ready audit. Never substitute a newer projector identity on settlement.
  await projector.confirm();
  if (projector.format !== format || projector.installation !== installation) unavailable();
  const n = ids.length;
  const d = page.changed.length;
  const idle = page.state === 'ready';
  const result = await pinned(
    input,
    ledger,
    ticket,
    metadata,
    packet(n + d, selectedCost(48 + 12 * n + 12 * d, 16 + 8 * n + 4 * d, 1, 8192 + 4096 * n + 128 * d)),
    async (client) => {
      const moved = await nativeSourceQuery(client, apply, {
        ...locator(ticket),
        generation: ticket.generation,
        basis: ticket.basis,
        prior: ticket.state,
        format,
        installation,
        epoch,
        state: page.state,
        frontier: page.frontier,
        subjects: page.changed.map((c) => c.subject),
        marks: page.changed.map((c) => c.mark),
        repair: d > 0,
        idle,
        ids,
        encoded,
        proofs,
      });
      if (moved?.moved !== true || moved.applied !== n) unavailable();
      return true;
    },
  );
  if (!result) return retire(input, ledger, ticket);
  return !idle || ticket.more;
}

export async function maintainCollectionTitles(input: Input): Promise<boolean> {
  const { pool, deadline } = input;
  if (!Number.isFinite(deadline) || Date.now() >= deadline) unavailable();
  const ledger = new CollectionSourceLedger({ reservationId: randomUUID(), remaining: allowance() }, deadline);
  const ticket = await ledger.bounded(
    { statements: 1, nativeRows: 28, nativePoints: 10, emptySeeks: 3, bytes: 8192 },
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
  if (!ticket.epoch && !ticket.publication && ticket.state === 'pending') return ticket.more;
  if (!ticket.epoch || ticket.publication !== ticket.epoch) return retire(input, ledger, ticket);
  const { route, collectionId } = ticket;
  if (
    (ticket.state === 'scan') !== (ticket.frontier !== null) ||
    (ticket.state === 'pending') !== (ticket.format === null) ||
    (ticket.format === null) !== (ticket.installation === null)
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
  return advance(ticket.epoch, input, ledger, ticket, metadata);
}
