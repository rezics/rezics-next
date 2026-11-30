import { AsyncLocalStorage } from 'node:async_hooks';
import pg, { type Pool, type PoolClient, type QueryConfig } from 'pg';
import { ConfigError } from '../commerce/config.ts';
import { bindKernelTelemetry, kernelTelemetryEnabled } from '../telemetry.ts';
import { observePostgresClient } from './telemetry.ts';
import {
  discardBoundedReadLease,
  withBoundedReadLifetime,
  type BoundedReadLifetimeOptions,
} from './bounded-read-lifetime.ts';
export { partitionReadClient, partitionReadClientObservation, partitionReadClients, readSnapshotPartitions } from './read-snapshot.ts';
export { boundedReadWindow } from './bounded-read-window.ts';
export {
  BoundedReadDeadlineError,
  isPostgresTransactionAbort,
  RetiredReadClientError,
  type NativeReadQueryConfig,
} from './bounded-read-lifetime.ts';

export const KERNEL_POOL_MAX = 10;
const DEFAULT_ACQUIRE_TIMEOUT_MILLIS = 200;
const ACQUIRE_TIMEOUT_VARIABLE = 'KERNEL_POOL_ACQUIRE_TIMEOUT_MS';

export function readPoolAcquireTimeoutMillis(env: NodeJS.ProcessEnv = process.env): number {
  const value = env[ACQUIRE_TIMEOUT_VARIABLE];
  if (value === undefined) return DEFAULT_ACQUIRE_TIMEOUT_MILLIS;
  if (!/^\d+$/.test(value)) throw new ConfigError(ACQUIRE_TIMEOUT_VARIABLE);
  const timeout = Number(value);
  if (!Number.isInteger(timeout) || timeout < 50 || timeout > 10_000) {
    throw new ConfigError(ACQUIRE_TIMEOUT_VARIABLE);
  }
  return timeout;
}

export class NestedPoolCheckoutError extends Error {
  constructor() {
    super('A command cannot check out a second connection from the same pool');
    this.name = 'NestedPoolCheckoutError';
  }
}

const nativeReadPools = new WeakSet<Pool>();
const heldPools = new AsyncLocalStorage<ReadonlySet<Pool>>();
const brokenClients = new WeakMap<PoolClient, Error>();
const checkedOutClients = new WeakMap<PoolClient, { released: boolean }>();
type Connect = Pool['connect'];

export function createPool(
  url: string,
  options: { connectionTimeoutMillis?: number; idleTimeoutMillis?: number; min?: number; max?: number } = {},
): Pool {
  const pool = new pg.Pool({
    connectionString: url,
    max: options.max ?? KERNEL_POOL_MAX,
    ...(options.min === undefined ? {} : { min: options.min }),
    connectionTimeoutMillis: options.connectionTimeoutMillis ?? readPoolAcquireTimeoutMillis(),
    idleTimeoutMillis: options.idleTimeoutMillis ?? 30_000,
    // Notice a retired socket even while its backend is blocked waiting for a lock.
    options: '-c idle_in_transaction_session_timeout=5000 -c client_connection_check_interval=100',
    types: {
      getTypeParser(oid, format) {
        // pg omits name[] (1003); it uses the same wire representation as text[] (1009).
        const nameArray = oid === (1003 as typeof oid) && format !== 'binary';
        return pg.types.getTypeParser(nameArray ? (1009 as typeof oid) : oid, format);
      },
    },
  });
  pool.on('error', () => {});
  pool.on('connect', (client) => {
    client.on('error', () => {});
    if (kernelTelemetryEnabled()) observePostgresClient(client);
  });

  const connect = pool.connect.bind(pool) as Connect;
  (pool as Pool & { connect: Connect }).connect = ((callback?: Parameters<Connect>[0]) => {
    if (heldPools.getStore()?.has(pool)) {
      const error = new NestedPoolCheckoutError();
      if (callback) {
        queueMicrotask(() => callback(error, undefined as never, undefined as never));
        return undefined as never;
      }
      return Promise.reject(error) as never;
    }
    return callback ? connect(bindKernelTelemetry(callback)) : connect();
  }) as Connect;
  return accountPoolQueries(pool);
}

/** Direct pool queries and checked-out commands charge the same active owner meter. */
export function accountPoolQueries(pool: Pool): Pool {
  const originalQuery = pool.query;
  pool.query = ((...args: unknown[]) => {
    const accounting = queryAccounting.getStore();
    const dispatch = () => Reflect.apply(originalQuery, pool, args);
    return accounting ? accountQuery(accounting, args, () => accounting.connection(dispatch)) : dispatch();
  }) as Pool['query'];
  nativeReadPools.add(pool);
  return pool;
}

/** Accounting only: the executor retains its original client and cleanup custody. */
export type QueryAccounting = Readonly<{
  query<T>(sql: string, operands: readonly unknown[], dispatch: () => Promise<T>): Promise<T>;
  connection<T>(dispatch: () => Promise<T>): Promise<T>;
}>;
const queryAccounting = new AsyncLocalStorage<QueryAccounting | undefined>();
export function withQueryAccounting<T>(accounting: QueryAccounting, run: () => Promise<T>): Promise<T> {
  return queryAccounting.run(accounting, run);
}

/** An owner with its own query meter returns its measured cost to the caller. */
export function withoutQueryAccounting<T>(run: () => Promise<T>): Promise<T> {
  return queryAccounting.run(undefined, run);
}

function accountQuery<T>(accounting: QueryAccounting, args: unknown[], dispatch: () => Promise<T>): Promise<T> {
  const statement = args[0] as string | { text: string; values?: readonly unknown[] };
  const sql = typeof statement === 'string' ? statement : statement.text;
  const operands =
    typeof statement === 'string' ? ((args[1] as readonly unknown[] | undefined) ?? []) : (statement.values ?? []);
  return accounting.query(sql, operands, dispatch);
}

/** Run an owner's metered statement on a peer's already bounded transaction. */
export function queryOnAccountedClient(client: PoolClient, statement: QueryConfig) {
  const accounting = queryAccounting.getStore();
  const submit = () => client.query(statement);
  return accounting ? accountQuery(accounting, [statement], submit) : submit();
}

const checkoutQueues = new WeakMap<Pool, Map<string, Promise<void>>>();

/** Writers serialized by a native session lock can queue locally before reserving a pool slot. */
export function withConnection<T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>,
  serializeOn?: string,
): Promise<T> {
  const accounting = queryAccounting.getStore();
  const dispatch = () => {
    if (heldPools.getStore()?.has(pool)) return Promise.reject(new NestedPoolCheckoutError());
    const checkout = () => checkedOutConnection(pool, work, accounting);
    if (serializeOn === undefined) return checkout();
    let queues = checkoutQueues.get(pool);
    if (!queues) checkoutQueues.set(pool, (queues = new Map()));
    const prior = queues.get(serializeOn);
    const result = prior ? prior.then(checkout) : checkout();
    const release = () => {
      if (queues.get(serializeOn) === tail) queues.delete(serializeOn);
    };
    const tail = result.then(release, release);
    queues.set(serializeOn, tail);
    return result;
  };
  return accounting ? accounting.connection(dispatch) : dispatch();
}

type BoundedReadOptions = Omit<BoundedReadLifetimeOptions, 'transaction' | 'mode'>;

type PreparationSession = {
  pool: Pool;
  client: PoolClient;
  open: boolean;
  independentTransactions: boolean;
  reads: Promise<void>;
};
const preparationSession = new AsyncLocalStorage<PreparationSession>();
const readingSession = new AsyncLocalStorage<PreparationSession>();

export function hasPretransactionReadSession(pool: Pool): boolean {
  const session = preparationSession.getStore();
  return session?.pool === pool && session.open && !session.independentTransactions;
}

/** Before writer BEGIN, bounded native point reads on this exact pool may use
 * the already leased backend. Distinct pools keep their own checkout custody. */
export async function withPretransactionReads<T>(
  pool: Pool,
  client: PoolClient,
  prepare: () => Promise<T>,
): Promise<T> {
  return scopedReadSession(pool, client, prepare, false);
}

async function scopedReadSession<T>(
  pool: Pool,
  client: PoolClient,
  read: () => Promise<T>,
  independentTransactions: boolean,
): Promise<T> {
  const session = { pool, client, open: true, independentTransactions, reads: Promise.resolve() };
  try {
    return await preparationSession.run(session, read);
  } finally {
    session.open = false;
    await session.reads;
  }
}

function checkoutRead<T>(pool: Pool, run: (client: PoolClient) => Promise<T>): Promise<T> {
  const session = preparationSession.getStore();
  if (session?.pool !== pool) return withConnection(pool, run);
  if (!session.open || readingSession.getStore() === session) return Promise.reject(new NestedPoolCheckoutError());
  const read = session.reads.then(() => {
    if (!session.open) throw new NestedPoolCheckoutError();
    return readingSession.run(session, () => run(session.client));
  });
  session.reads = read.then(
    () => {},
    () => {},
  );
  return read;
}

/** Opt in to one finite physical checkout for native read work. */
export function withBoundedReadConnection<T>(
  pool: Pool,
  deadline: number,
  read: (client: PoolClient) => Promise<T>,
  options: BoundedReadOptions = {},
): Promise<T> {
  return withBoundedReadLifetime((work) => checkoutRead(pool, work), retireConnection, deadline, read, options);
}

/** Lease one backend for successive, separately committed native read-only snapshots. */
export function withBoundedIndependentReads<T>(
  pool: Pool,
  deadline: number,
  read: () => Promise<T>,
  options: BoundedReadOptions = {},
): Promise<T> {
  return withBoundedReadLifetime(
    (run) => withConnection(pool, run),
    retireConnection,
    deadline,
    (client) => scopedReadSession(pool, client, read, true),
    options,
  );
}

/** Bound a native transaction without changing the identity of its original Pool. */
export function withBoundedCommandConnection<T>(
  pool: Pool,
  deadline: number,
  work: (client: PoolClient) => Promise<T>,
  options: BoundedReadOptions = {},
): Promise<T> {
  return withBoundedReadLifetime((run) => withConnection(pool, run), retireConnection, deadline, work, {
    ...options,
    mode: 'command',
  });
}

/** External meters and alternate transports observe each transaction command independently. */
export function supportsCombinedTransactionSetup(pool: Pool): boolean {
  return nativeReadPools.has(pool) && !queryAccounting.getStore();
}

/** Opt in to a finite read-only repeatable-read transaction on one checkout. */
export function withBoundedReadOnlyTransaction<T>(
  pool: Pool,
  deadline: number,
  read: (client: PoolClient) => Promise<T>,
  options: BoundedReadOptions = {},
): Promise<T> {
  return withBoundedReadLifetime(
    (work) =>
      preparationSession.getStore()?.independentTransactions ? checkoutRead(pool, work) : withConnection(pool, work),
    (client, error) => retireConnection(client, error),
    deadline,
    read,
    {
      ...options,
      // An owner-supplied transport can account for each control statement and its individual reply.
      ...(options.transactionTimeout && !supportsCombinedTransactionSetup(pool)
        ? { transactionTimeout: 'separate' as const }
        : {}),
      transaction: 'repeatable-read-read-only',
    },
  );
}

async function checkedOutConnection<T>(
  pool: Pool,
  work: (client: PoolClient) => Promise<T>,
  accounting: QueryAccounting | undefined,
): Promise<T> {
  const client = await pool.connect();
  const custody = { released: false };
  checkedOutClients.set(client, custody);
  const parent = heldPools.getStore();
  const next = new Set(parent);
  next.add(pool);
  const originalQuery = client.query;
  if (accounting) {
    client.query = ((...args: unknown[]) => {
      return accountQuery(accounting, args, () => Reflect.apply(originalQuery, client, args));
    }) as PoolClient['query'];
  }
  try {
    return await heldPools.run(next, () => work(client));
  } finally {
    if (accounting) client.query = originalQuery;
    checkedOutClients.delete(client);
    if (!custody.released) {
      custody.released = true;
      client.release(brokenClients.get(client));
    }
  }
}

export function discardConnection(client: PoolClient, error: Error): void {
  if (!discardBoundedReadLease(client, error)) brokenClients.set(client, error);
}

/** Error-release closes an uncertain pg session while its original callback still drains. */
export function retireConnection(client: PoolClient, error: Error): void {
  discardConnection(client, error);
  const custody = checkedOutClients.get(client);
  if (custody && !custody.released) {
    custody.released = true;
    client.release(error);
  }
}
