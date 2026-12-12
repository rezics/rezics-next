import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool, PoolClient } from 'pg';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import readStatementTimeout from './read-statement-timeout.sql';
import restoreStatementTimeout from './restore-statement-timeout.sql';
import { deadlineClient } from '../access/deadline.ts';
import { chainedSnapshotClient } from '../database/bounded-read-lifetime.ts';
import {
  AccessUnavailableError,
  classifyUnavailability,
  CommandUnavailableError,
  requireAccessDeadline,
  throwAccessUnavailable,
} from '../access/unavailable.ts';
import { DEFAULT_REQUEST_DEADLINE_MS } from '../command/command.ts';
import { hasQueryAccounting, withBoundedReadConnection, withBoundedReadOnlyTransaction } from '../database/pool.ts';
import { deadlineFor, withRequestDeadline } from '../request/deadline.ts';

export { CommandUnavailableError, requireAccessDeadline, throwAccessUnavailable };
export { withRequestDeadline };

const snapshots = new AsyncLocalStorage<ReadonlyMap<Pool, { client: PoolClient; deadline: number; live: boolean }>>();

function isSettledServerError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const details = error as { code?: unknown; severity?: unknown };
  return typeof details.code === 'string' && /^[0-9A-Z]{5}$/.test(details.code) && details.severity === 'ERROR';
}

const readLifetimeOptions = {
  deadlineError: () => new AccessUnavailableError('deadline'),
  mapError(error: unknown) {
    try {
      // The bounded lifetime selects the deadline race; classify its settled failure without checking time again.
      throwAccessUnavailable(error);
    } catch (mapped) {
      return mapped;
    }
    return error;
  },
  isUncertainError: (error: unknown) => classifyUnavailability(error) !== undefined,
  isUncertainSettledQueryError: (error: unknown) => !isSettledServerError(error),
};

/** Only this executor's live checked-out RR clients qualify; a pool.query facade never does. */
export function currentReadSnapshot(pool: Pool): PoolClient | undefined {
  const snapshot = snapshots.getStore()?.get(pool);
  return snapshot?.live ? snapshot.client : undefined;
}

/** A single native SELECT has its own snapshot. Reuse a caller's repeatable-read snapshot when present. */
export function withReadStatement<T>(
  pool: Pool,
  read: (client: PoolClient) => Promise<T>,
  deadline = deadlineFor(DEFAULT_REQUEST_DEADLINE_MS),
): Promise<T> {
  if (currentReadSnapshot(pool)) return withReadTransaction(pool, read, deadline);
  requireAccessDeadline(deadline);
  return withBoundedReadConnection(
    pool,
    deadline,
    async (client) => {
      const guarded = Object.create(client) as PoolClient;
      let previous: string | undefined;
      let queued = 0;
      let tail = Promise.resolve();
      guarded.query = ((input: unknown, values?: unknown, callback?: unknown) => {
        const done = typeof values === 'function' ? values : callback;
        queued++;
        const query = tail
          .then(async () => {
            requireAccessDeadline(deadline);
            try {
              const setting = await nativeSourceQuery(
                client,
                readStatementTimeout,
                {
                  timeout_ms: Math.max(1, Math.floor(deadline - Date.now())),
                },
                { name: 'semantic_bound_statement_timeout_v1' },
              );
              if (!setting?.timeout) throw new Error('Missing original statement timeout');
              previous ??= setting.timeout;
            } catch (error) {
              client.release(true);
              throw error;
            }
            // Callback work and earlier queued queries may have already spent part of the deadline.
            return Reflect.apply(client.query, client, Array.isArray(values) ? [input, values] : [input]);
          })
          .finally(() => {
            queued--;
          });
        tail = query.then(
          () => {},
          () => {},
        );
        if (typeof done !== 'function') return query;
        void query.then(
          (result) => done(null, result),
          (error) => done(error),
        );
      }) as PoolClient['query'];

      let succeeded = false;
      try {
        const result = await read(guarded);
        if (queued) throw new Error('A bounded statement read returned with a query still running');
        succeeded = true;
        return result;
      } finally {
        if (queued) client.release(true);
        else if (previous !== undefined) {
          try {
            await nativeSourceQuery(
              client,
              restoreStatementTimeout,
              { timeout: previous },
              { name: 'semantic_restore_statement_timeout_v1' },
            );
          } catch (error) {
            client.release(true);
            if (succeeded) throw error;
          }
        }
      }
    },
    { ...readLifetimeOptions, discardOnExpiry: true },
  );
}

/** Run one fixed, parameter-free SELECT with a local timeout in one Simple Query exchange. */
export function withStaticReadStatement<T>(
  pool: Pool,
  sql: string,
  decode: (rows: (string | null)[][]) => T,
  read: (client: PoolClient) => Promise<T>,
  deadline = deadlineFor(DEFAULT_REQUEST_DEADLINE_MS),
): Promise<T> {
  // The meter may refuse the setup reply before admitting the next statement.
  if (currentReadSnapshot(pool) || hasQueryAccounting(pool)) return withReadStatement(pool, read, deadline);
  requireAccessDeadline(deadline);
  return withBoundedReadConnection(
    pool,
    deadline,
    async (client) => {
      if (client.getTransactionStatus() !== 'I') {
        client.release(true);
        throw new AccessUnavailableError('overloaded');
      }
      const timeout = Math.max(1, Math.min(2_147_483_647, Math.floor(deadline - Date.now())));
      const result = await client.query<(string | null)[]>({
        // A Simple Query's implicit transaction restores the previous session timeout on success or error.
        text: `SELECT set_config('statement_timeout',
          CASE WHEN current_setting('statement_timeout') <> '0'
            AND current_setting('statement_timeout')::interval <= ${timeout} * interval '1 millisecond'
            THEN current_setting('statement_timeout') ELSE '${timeout}ms' END, true);
          ${sql}`,
        rowMode: 'array',
        types: { getTypeParser: () => (value: string) => value },
      });
      if (
        !Array.isArray(result) ||
        result.length !== 2 ||
        result[0].rows.length !== 1 ||
        result[1].command !== 'SELECT'
      ) {
        client.release(true);
        throw new Error('A native statement exchange returned unexpected results');
      }
      return decode(result[1].rows);
    },
    readLifetimeOptions,
  );
}

/** Release the opening checkout before checking current evidence within the remaining lifetime. */
export async function withIndependentReadSnapshots<A, T>(
  initial: () => Promise<A>,
  recheck: (first: A) => Promise<T>,
): Promise<T> {
  const started = Date.now();
  const firstDeadline = deadlineFor(DEFAULT_REQUEST_DEADLINE_MS, () => started);
  const pairDeadline = deadlineFor(DEFAULT_REQUEST_DEADLINE_MS * 2, () => started);
  const first = await withRequestDeadline(firstDeadline, initial);
  return withRequestDeadline(pairDeadline, () => recheck(first));
}

/** One physical-pool snapshot across independently bound logical partition reads. */
export function withReadTransaction<T>(
  pool: Pool,
  read: (client: PoolClient) => Promise<T>,
  requestDeadline = deadlineFor(DEFAULT_REQUEST_DEADLINE_MS),
  options: {
    batchTransactionSetup?: boolean;
    /** Optional second snapshot on an owned, unmetered lease. Callers retain their ordinary fallback. */
    chain?: (value: T) => ((client: PoolClient) => Promise<void>) | undefined;
  } = {},
): Promise<T> {
  const inherited = snapshots.getStore()?.get(pool);
  const owned = inherited?.live ? inherited : undefined;
  const deadline = Math.min(requestDeadline, owned?.deadline ?? Infinity);
  requireAccessDeadline(deadline);
  if (owned) {
    return (async () => {
      const client = deadline < owned.deadline ? (deadlineClient(owned.client, deadline) as PoolClient) : owned.client;
      const result = await read(client);
      requireAccessDeadline(deadline);
      return result;
    })();
  }
  let snapshot: { client: PoolClient; deadline: number; live: boolean } | undefined;
  // A meter must admit the BEGIN and timeout setup independently.
  const batchTransactionSetup = options.batchTransactionSetup === true && !hasQueryAccounting(pool);
  const visit = withBoundedReadOnlyTransaction(
    pool,
    deadline,
    async (client) => {
      requireAccessDeadline(deadline);
      if (!batchTransactionSetup) {
        const remaining = Math.max(1, Math.floor(deadline - Date.now()));
        await client.query(`SET LOCAL statement_timeout = '${remaining}ms'`);
        requireAccessDeadline(deadline);
      }
      const ownedSnapshot = { client, deadline, live: true };
      snapshot = ownedSnapshot;
      const next = new Map(snapshots.getStore());
      next.set(pool, ownedSnapshot);
      let value: T;
      try {
        value = await snapshots.run(next, () => read(client));
      } finally {
        ownedSnapshot.live = false;
      }
      const follow = batchTransactionSetup && options.chain?.(value);
      if (!follow) return value;

      // A withdrawal after the first read must be visible to the second. Keep the RR
      // and read-only attributes, renew the local timeout and leave the new snapshot unpinned.
      requireAccessDeadline(deadline);
      const remaining = Math.max(1, Math.min(2_147_483_647, Math.floor(deadline - Date.now())));
      const setup = await client.query(`COMMIT AND CHAIN; SET LOCAL statement_timeout = '${remaining}ms'`);
      if (
        !Array.isArray(setup) ||
        setup.length !== 2 ||
        setup[0].command !== 'COMMIT' ||
        setup[1].command !== 'SET' ||
        client.getTransactionStatus() !== 'T'
      ) {
        client.release(true);
        throw new Error('Invalid chained read transaction setup');
      }
      requireAccessDeadline(deadline);
      // Keep client-keyed evidence and async contexts local to each transaction.
      const fresh = { client: chainedSnapshotClient(client), deadline, live: true };
      snapshot = fresh;
      const following = new Map(snapshots.getStore());
      following.set(pool, fresh);
      try {
        await snapshots.run(following, () => follow(fresh.client));
        requireAccessDeadline(deadline);
        return value;
      } finally {
        fresh.live = false;
      }
    },
    { ...readLifetimeOptions, batchTransactionSetup },
  );
  return visit.finally(() => {
    if (snapshot) snapshot.live = false;
  });
}
