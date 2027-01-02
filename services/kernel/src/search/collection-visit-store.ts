import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import type {
  OrderedCollectionClaim,
  OrderedCollectionRead,
  OrderedCollectionRequest,
  OrderedCollectionRow,
} from '../library/contract/index.ts';
import { routeOf } from '../route/contract.ts';
import { visitorPitClaim } from './collection-visit-pit.ts';
import type { OpenSearch } from './opensearch.ts';
import advance from './collection-visit-advance.sql';
import apply from './collection-visit-apply.sql';
import create from './collection-visit-create.sql';
import drain from './collection-visit-drain.sql';
import header from './collection-visit-header.sql';
import acquire from './collection-visit-lease.sql';
import retire from './collection-visit-retire.sql';
import seek from './collection-visit-seek.sql';
import { withScopePreparationConnection, withScopePreparationTransaction } from './scope-preparation-store.ts';

type VisitorInput = Omit<OrderedCollectionRequest, 'actor'> & { pool: Pool; prefix: string };
type Input = Pick<VisitorInput, 'pool' | 'prefix' | 'deadline' | 'charge' | 'episode' | 'after'>;
type VisitorClaim = OrderedCollectionClaim & { custody: ReturnType<typeof visitorPitClaim>['custody'] };

export function visitorReader(turn: OrderedCollectionClaim, search: OpenSearch) {
  if (!('custody' in turn) || typeof turn.custody !== 'function') throw unavailable();
  return (turn as VisitorClaim).custody(search);
}

type State = {
  episode: string;
  version: string;
  complete: boolean;
  count: number;
  bytes: number;
  reader: string | null;
  cluster?: string | null;
  checkpoint: string | null;
  watermark: string | null;
};

// Logical retention includes two copies of each variable-width sort key and
// fixed room for the row and indexes. Headers and reader handles have separate
// column bounds. Every slot remains charged during retirement, even after a crash.
const capacity = 64 * 1024 * 1024;
const stale = () => new ProblemError('stale_cursor');
const unavailable = () => new ProblemError('dependency_unavailable');
const busy = () => new ProblemError('index_not_ready', { headers: { 'retry-after': '1' } });

function bounded(value: string, bytes: number) {
  if (
    typeof value !== 'string' ||
    !value ||
    value.includes('\0') ||
    Buffer.byteLength(value) > bytes ||
    Buffer.from(value).toString() !== value
  )
    throw unavailable();
}

function copyRow({ terminal, original, occurrence, key }: OrderedCollectionRow): OrderedCollectionRow {
  // A published output's retained occurrence and restored original can both
  // be foreign to the Collection and to the current terminal.
  if (
    routeOf(terminal) === null ||
    routeOf(original) === null ||
    routeOf(occurrence) === null ||
    !(key instanceof Uint8Array) ||
    !key.byteLength ||
    key.byteLength > 1546
  )
    throw unavailable();
  return { terminal, original, occurrence, key: Buffer.from(key) };
}

function charge(input: Input, statements: number, nativeRows: number, nativePoints: number, bytes: number, keys = 0) {
  if (Date.now() >= input.deadline) throw unavailable();
  input.charge({
    statements,
    nativeRows,
    nativePoints,
    bytes,
    emptySeeks: nativePoints,
    candidateKeys: keys,
    witnessKeys: keys,
    identityMetadataRows: 0,
  });
}

type VisitKey = { binding: Buffer; episode: string; version: string };

async function withdraw(input: Input, key: VisitKey, lease: string | null, expired: boolean) {
  charge(input, 1, 8, 9, 8192);
  const result = await withScopePreparationConnection(input.pool, input.deadline, (client) =>
    client.query(
      retire.sql,
      nativeQueryValues(retire, { ...key, lease, expired, deadline: new Date(input.deadline).toISOString() }),
    ),
  );
  if (result.rowCount !== 1) throw stale();
}

async function open(input: Input, binding: Buffer): Promise<{ state: State; lease: string | null; until: number }> {
  const { pool, deadline, episode } = input;
  if (episode !== undefined) {
    charge(input, 1, 2, 1, 80 * 1024);
    const { rows } = await withScopePreparationConnection(pool, deadline, (client) =>
      client.query<State & { expired: boolean }>(header.sql, nativeQueryValues(header, { binding, episode })),
    );
    const state = rows[0];
    if (!state?.complete || state.episode !== episode || state.expired) throw stale();
    return { state, lease: null, until: deadline };
  }

  // Prepay both the lookup and possible update, including a busy or lost CAS.
  charge(input, 1, 8, 6, 84 * 1024);
  const lease = randomUUID();
  const claimUntil = Math.min(deadline, Date.now() + 5000);
  const { rows } = await withScopePreparationConnection(pool, deadline, (client) =>
    client.query<State & { expired: boolean; acquired: string | null }>(
      acquire.sql,
      nativeQueryValues(acquire, { binding, lease, until: new Date(claimUntil).toISOString() }),
    ),
  );
  const state = rows[0];
  if (state && !state.expired) {
    if (state.complete) return { state, lease: null, until: deadline };
    if (state.acquired !== lease) throw busy();
    return { state, lease, until: claimUntil };
  }
  if (state) await withdraw(input, { binding, episode: state.episode, version: state.version }, null, true);
  const expires = Math.min(deadline, Date.now() + 5000);
  const until = new Date(expires).toISOString();
  // One bounded admission across all workers and prefixes. Charge the whole
  // slot domain, including a full store and a conflicting first request.
  charge(input, 1, 520, 264, 4096);
  const id = Bun.randomUUIDv7();
  const result = await withScopePreparationConnection(pool, deadline, (client) =>
    client.query(create.sql, nativeQueryValues(create, { binding, episode: id, lease, until, start: binding[0]! })),
  );
  if (result.rowCount !== 1) throw busy();
  return {
    state: {
      episode: id,
      version: '0',
      count: 0,
      bytes: 0,
      checkpoint: null,
      reader: null,
      watermark: null,
      complete: false,
    },
    lease,
    until: expires,
  };
}

/** Only Search's authorized visitor branch supplies both keyed commitments.
 * The lookup stores no nonce, account, Collection ID, query text or grant.
 * Search owns fresh Source and viewer proofs before advancement or delivery. */
export async function openVisitorOrder(request: VisitorInput): Promise<OrderedCollectionRead | VisitorClaim> {
  const { prefix, collectionId, basis, observation, source, reservationId } = request;
  if (
    !reservationId ||
    source.work.reservationId !== reservationId ||
    routeOf(collectionId) === null ||
    !(/^[0-9a-f]{64}$/.test(basis) && /^[0-9a-f]{64}$/.test(observation))
  )
    throw unavailable();
  bounded(source.digest, 256);
  const binding = createHash('sha256')
    .update(JSON.stringify(['collection-visit/v1', prefix, collectionId, basis, observation, source.digest]))
    .digest();
  return openRetainedOrder(request, binding);
}

/** A bounded, short-lived order shared by visitor Collections and selected Event timelines.
 * The caller commits the complete authorized reader, criteria and source into a private binding. */
export async function openRetainedOrder(
  request: Input,
  binding: Buffer,
): Promise<OrderedCollectionRead | VisitorClaim> {
  const input = { ...request };
  const { pool, prefix, deadline } = input;
  if (!Number.isFinite(deadline) || binding.length !== 32) throw unavailable();
  if (
    input.episode === undefined
      ? input.after !== undefined
      : routeOf(input.episode) === null || !input.after || routeOf(input.after) === null
  )
    throw stale();
  bounded(prefix, 48);
  const { state, lease, until } = await open(input, binding);
  input.deadline = until;
  const { episode, version, watermark, checkpoint, count, reader } = state;
  const key = { binding, episode, version };
  if (
    Date.now() >= until ||
    routeOf(episode) === null ||
    !Number.isSafeInteger(count) ||
    count < 0 ||
    !Number.isSafeInteger(state.bytes) ||
    state.bytes < 0 ||
    state.bytes > capacity
  )
    throw unavailable();

  let phase: 'open' | 'reading' | 'read' | 'failed' | 'closed' = 'open';
  function close(required?: 'open' | 'read') {
    if (phase === 'closed' || phase === 'reading' || (required && phase !== required)) throw unavailable();
    phase = 'closed';
  }
  async function move(next: string, touch: boolean) {
    close(touch ? 'read' : 'open');
    bounded(next, 2048);
    if (!watermark || (!touch && next === watermark)) throw stale();
    charge(input, 1, 4, 5, 8192);
    const result = await withScopePreparationConnection(pool, until, (client) =>
      client.query(
        advance.sql,
        nativeQueryValues(advance, {
          ...key,
          lease,
          touch,
          prior: watermark,
          watermark: next,
          deadline: new Date(until).toISOString(),
        }),
      ),
    );
    if (result.rowCount !== 1) throw stale();
  }
  const common = {
    episode,
    validateThrough: (next: string) => move(next, false),
    async retire() {
      close();
      await withdraw(input, key, lease, false);
    },
  };
  if (!state.complete) {
    if (!lease || (checkpoint === null) !== (watermark === null) || (version === '0') !== (checkpoint === null))
      throw unavailable();
    const pit = visitorPitClaim(input, { ...key, lease }, reader, state.cluster ?? null);
    return {
      ...common,
      custody: pit.custody,
      kind: 'building',
      after: checkpoint,
      reader,
      watermark,
      async commit({ rows, next, reader: successor, watermark: through }) {
        close('open');
        bounded(through, 2048);
        if (next !== null) {
          bounded(next, 2048);
          if (next === checkpoint) throw stale();
          if (successor !== null) bounded(successor, 65536);
          else if (reader !== null) throw stale();
        } else if (successor !== null) throw unavailable();
        if (rows.length > 100) throw unavailable();
        const batch = rows.map(copyRow);
        const terminals = batch.map((r) => r.terminal);
        if (new Set(terminals).size !== batch.length) throw unavailable();
        const bytes = batch.reduce((n, r) => n + 256 + 2 * r.key.byteLength, 0);
        if (state.bytes + bytes > capacity) {
          await withdraw(input, key, lease, false);
          throw new ProblemError('unsupported_query');
        }
        // Include transaction controls and a possible rollback. A duplicate
        // from an earlier slice aborts the full insert and frontier together.
        const n = batch.length;
        const pin = pit.apply(next, successor);
        if (pin.locator) charge(input, 0, 4, 6, 72 * 1024);
        charge(input, 4, 8 + 3 * n, 12 + 7 * n, 96 * 1024 + 4096 * n, n);
        const committed = await withScopePreparationTransaction(pool, until, async (client) => {
          const applied = await client.query(
            apply.sql,
            nativeQueryValues(apply, {
              ...key,
              ...pin,
              lease,
              bytes,
              previous: checkpoint,
              prior: watermark,
              next,
              reader: successor,
              watermark: through,
              terminals,
              originals: batch.map((r) => r.original),
              occurrences: batch.map((r) => r.occurrence),
              keys: batch.map((r) => r.key),
            }),
          );
          return applied.rowCount === 1;
        });
        if (!committed) throw stale();
      },
    };
  }
  if (!watermark || version === '0' || lease !== null || checkpoint !== null || reader !== null) throw unavailable();
  return {
    ...common,
    kind: 'ready',
    count,
    watermark,
    async seek(after, limit, cut) {
      if (phase !== 'open' || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw unavailable();
      phase = 'reading';
      try {
        if (!cut || after !== (input.after ?? null)) throw stale();
        charge(input, 1, 4 + 2 * limit, 3, 8192 + limit * 4096, limit);
        const { rows } = await withScopePreparationConnection(pool, deadline, (client) =>
          client.query<OrderedCollectionRow | { terminal: null }>(
            seek.sql,
            nativeQueryValues(seek, {
              ...key,
              after,
              limit,
              count,
              watermark,
            }),
          ),
        );
        if (!rows.length || rows.length > limit || Date.now() >= deadline) throw stale();
        const page = rows.flatMap((row) => (row.terminal === null ? [] : [copyRow(row)]));
        if (
          page.length > count ||
          (after === null && page.length !== Math.min(limit, count)) ||
          (after !== null && !page.length)
        )
          throw stale();
        phase = 'read';
        return page;
      } catch (error) {
        phase = 'failed';
        throw error;
      }
    },
    finish: (next: string) => move(next, true),
  };
}

/** All prefixes share the same slots. One scheduler checkout, at most eight
 * independent pages of 100 children. An empty sweep takes one statement. */
export async function drainVisitorOrders(pool: Pool) {
  await withScopePreparationConnection(pool, Date.now() + 5000, async (client) => {
    for (let i = 0; i < 8; i++) {
      if (!(await client.query(drain.sql)).rowCount) break;
    }
  });
}
