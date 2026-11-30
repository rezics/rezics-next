import type { PoolClient, QueryArrayConfig, QueryConfig } from 'pg';

const begin = 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY';

/** QueryConfig extensions for pg's runtime timeout and array-result options. */
export type NativeReadQueryConfig<I = unknown[]> = QueryConfig<I> & {
  query_timeout?: number;
  rowMode?: 'array';
};

export type NativeReadQueryArrayConfig<I = unknown[]> = QueryArrayConfig<I> & {
  query_timeout?: number;
};

export class BoundedReadDeadlineError extends Error {
  constructor() {
    super('The bounded database read deadline expired');
    this.name = 'BoundedReadDeadlineError';
  }
}

export class RetiredReadClientError extends Error {
  constructor() {
    super('The bounded database read client is no longer active');
    this.name = 'RetiredReadClientError';
  }
}

export type BoundedReadLifetimeOptions = Readonly<{
  transaction?: 'repeatable-read-read-only';
  mode?: 'command';
  /** Set the transaction-local statement timeout before any source query. */
  transactionTimeout?: 'together' | 'separate';
  /** The transaction owner issues fixed, parameterized point probes of variable page sizes. */
  genericPlans?: true;
  /** The owner only issues indexed point or range reads inside this transaction. */
  indexedReads?: true;
  /** The checkout owns session state which must be restored before reuse. */
  discardOnExpiry?: boolean;
  /** A sequence may have a shorter original deadline for acquiring its first backend. */
  checkoutDeadline?: number;
  deadlineError?: () => Error;
  mapError?: (error: unknown) => unknown;
  isUncertainError?: (error: unknown) => boolean;
  isUncertainSettledQueryError?: (error: unknown) => boolean;
  isUncertainWorkError?: (error: unknown) => boolean;
  onRetire?: () => void;
}>;

type Checkout = <T>(work: (client: PoolClient) => Promise<T>) => Promise<T>;
type Discard = (client: PoolClient, error: Error) => void;
const deferredReadDiscards = new WeakMap<PoolClient, (error: Error) => void>();

/** A nested owner can request disposal without taking over physical release. */
export function discardBoundedReadLease(client: PoolClient, error: Error): boolean {
  const discard = deferredReadDiscards.get(client);
  if (!discard) return false;
  discard(error);
  return true;
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error('Bounded database read connection became uncertain');
}

export function isPostgresServerError(error: unknown): error is { code: string; severity: 'ERROR' } {
  if (typeof error !== 'object' || error === null) return false;
  return (
    'code' in error &&
    typeof error.code === 'string' &&
    /^[0-9A-Z]{5}$/.test(error.code) &&
    'severity' in error &&
    error.severity === 'ERROR'
  );
}

/** Native serialization and deadlock errors confirm rollback, including at COMMIT. */
export function isPostgresTransactionAbort(error: unknown): boolean {
  return isPostgresServerError(error) && (error.code === '40001' || error.code === '40P01');
}

/** Savepoint rollback and transaction chaining retain the current checkout's custody. */
function transactionStateAfter(sql = ''): 'none' | 'open' | undefined {
  let offset = 0;
  const word = (): string | undefined => {
    while (offset < sql.length) {
      const space = /^(?:\s+|--[^\r\n]*)/.exec(sql.slice(offset));
      if (space) {
        offset += space[0].length;
        continue;
      }
      if (!sql.startsWith('/*', offset)) break;
      offset += 2;
      let depth = 1;
      while (depth > 0 && offset < sql.length) {
        if (sql.startsWith('/*', offset)) {
          depth += 1;
          offset += 2;
        } else if (sql.startsWith('*/', offset)) {
          depth -= 1;
          offset += 2;
        } else offset += 1;
      }
    }
    const token = /^[a-z]+/i.exec(sql.slice(offset))?.[0];
    if (token === undefined) return undefined;
    offset += token.length;
    return token.toUpperCase();
  };

  const command = word();
  if (command === 'BEGIN' || command === 'SAVEPOINT' || command === 'RELEASE') return 'open';
  if (command === 'START') return word() === 'TRANSACTION' ? 'open' : undefined;
  if (command !== 'COMMIT' && command !== 'END' && command !== 'ROLLBACK' && command !== 'ABORT') return undefined;
  let next = word();
  if (next === 'PREPARED') return undefined;
  if (next === 'WORK' || next === 'TRANSACTION') next = word();
  if (command === 'ROLLBACK' && next === 'TO') return 'open';
  return next === 'AND' && word() === 'CHAIN' ? 'open' : 'none';
}

function mapError(error: unknown, options: BoundedReadLifetimeOptions): unknown {
  if (!options.mapError) return error;
  try {
    return options.mapError(error);
  } catch (mapped) {
    return mapped;
  }
}

function before(deadline: number, deadlineError: () => Error): number {
  if (!Number.isFinite(deadline) || Date.now() >= deadline) throw deadlineError();
  return Math.max(1, Math.floor(deadline - Date.now()));
}

/** Checkout, callback work and native queries share the same absolute deadline.
 * Unsubscribe each completed query immediately, even on a long-lived lease. */
function deadlineWaiter(deadline: number, deadlineError: () => Error) {
  const waiting = new Set<(reason: Error) => void>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expire = () => {
    const remaining = deadline - Date.now();
    if (remaining > 0) {
      timer = setTimeout(expire, Math.ceil(remaining));
      return;
    }
    timer = undefined;
    for (const reject of waiting) reject(deadlineError());
    waiting.clear();
  };

  return function wait<T>(value: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      waiting.add(reject);
      timer ??= setTimeout(expire, Math.max(1, Math.ceil(deadline - Date.now())));
      const unsubscribe = () => {
        if (!waiting.delete(reject)) return false;
        if (waiting.size === 0) {
          clearTimeout(timer);
          timer = undefined;
        }
        return true;
      };
      value.then(
        (result) => {
          if (!unsubscribe()) return;
          if (Date.now() >= deadline) reject(deadlineError());
          else resolve(result);
        },
        (error: unknown) => {
          if (unsubscribe()) reject(error);
        },
      );
    });
  };
}

/** Apply one deadline to checkout, native queries, callback work and transaction cleanup. */
export function withBoundedReadLifetime<T>(
  checkout: Checkout,
  discardConnection: Discard,
  deadline: number,
  read: (client: PoolClient) => Promise<T>,
  options: BoundedReadLifetimeOptions = {},
): Promise<T> {
  const deadlineError = options.deadlineError ?? (() => new BoundedReadDeadlineError());
  try {
    before(deadline, deadlineError);
  } catch (error) {
    return Promise.reject(error);
  }
  const untilDeadline = deadlineWaiter(deadline, deadlineError);
  let connection: PoolClient | undefined;
  let retired = false;
  let uncertain = false;
  let uncertainty: unknown;
  let activeQueries = 0;
  let pendingQueries = 0;
  const settledServerErrors = new Set<unknown>();
  // Native custody is independent of whether this helper owns automatic completion.
  let transaction: 'none' | 'open' = 'none';
  let hasFailure = false;
  let firstFailure: unknown;
  let deferredDiscard: Error | undefined;
  const discardExpired = options.mode === 'command' || options.discardOnExpiry;

  // After a settled read with no open transaction, retiring the lease is enough.
  // Commands and reads with session-local state also discard while an expired callback drains.
  const mustDiscard = () => activeQueries > 0 || transaction === 'open' || (discardExpired && Date.now() >= deadline);

  const retire = () => {
    if (retired) return;
    retired = true;
    options.onRetire?.();
  };

  const remember = (error: unknown) => {
    if (!hasFailure) {
      hasFailure = true;
      firstFailure = error;
    }
  };
  const markForDiscard = (error: Error) => {
    if (!connection) return;
    const parentDiscard = deferredReadDiscards.get(connection);
    if (parentDiscard) parentDiscard(error);
    else discardConnection(connection, error);
  };
  const deferDiscard = (error: Error) => {
    if (!retired) deferredDiscard ??= error;
  };
  const discard = (error: unknown) => {
    if (uncertain) return;
    uncertain = true;
    uncertainty = error;
    retire();
    markForDiscard(asError(error));
  };
  const retiredError = () => new RetiredReadClientError();

  const checkoutBy = Math.min(deadline, options.checkoutDeadline ?? deadline);
  const acquired = checkoutBy < deadline ? Promise.withResolvers<void>() : undefined;
  const operation = checkout(async (raw) => {
    connection = raw;
    if (acquired) {
      before(checkoutBy, deadlineError);
      acquired.resolve();
    }
    if (retired) throw deadlineError();
    before(deadline, deadlineError);

    const client = Object.create(raw) as PoolClient;
    // The lease can request disposal, but the checkout owner releases after cleanup.
    client.release = (error) => {
      if (error) deferDiscard(asError(error));
    };
    deferredReadDiscards.set(client, deferDiscard);
    client.query = ((input: NativeReadQueryConfig | string, valuesOrCallback?: unknown, callbackArgument?: unknown) => {
      const callback = typeof valuesOrCallback === 'function' ? valuesOrCallback : callbackArgument;
      const completeWithCallback = (completion: Promise<unknown>) => {
        if (typeof callback !== 'function') return completion;
        void completion.then(
          (result) => Reflect.apply(callback, undefined, [null, result]),
          (error: unknown) => Reflect.apply(callback, undefined, [error]),
        );
        return undefined;
      };
      try {
        if (retired) throw retiredError();
        if (uncertain) throw uncertainty;
        before(deadline, deadlineError);
      } catch (error) {
        return completeWithCallback(Promise.reject(error));
      }

      const queryValues = Array.isArray(valuesOrCallback) ? valuesOrCallback : undefined;
      const config: NativeReadQueryConfig =
        typeof input === 'string'
          ? { text: input, ...(queryValues === undefined ? {} : { values: queryValues }) }
          : { ...input, ...(queryValues === undefined ? {} : { values: queryValues }) };
      let timeout: number;
      try {
        timeout = before(deadline, deadlineError);
      } catch (error) {
        return completeWithCallback(Promise.reject(error));
      }
      config.query_timeout =
        typeof config.query_timeout === 'number' && config.query_timeout > 0
          ? Math.min(config.query_timeout, timeout)
          : timeout;

      const transactionAfter = transactionStateAfter(config.text);
      if (transactionAfter === 'none' && pendingQueries > 0)
        return completeWithCallback(
          Promise.reject(new Error('A terminal transaction query cannot follow unsettled SQL')),
        );
      pendingQueries += 1;
      let dispatched = false;
      let settled = false;
      let nativeFailed = false;
      const native = Promise.resolve().then(() => {
        if (retired) throw retiredError();
        if (uncertain) throw uncertainty;
        before(deadline, deadlineError);
        dispatched = true;
        activeQueries += 1;
        return Reflect.apply(raw.query, raw, [config]);
      });
      const observed = native.then(
        (result) => {
          // Observe native completion even if the deadline already retired the wrapper.
          // A late terminal response must never undo an earlier discard.
          if (dispatched && transactionAfter !== undefined) transaction = transactionAfter;
          settled = true;
          pendingQueries -= 1;
          if (dispatched) activeQueries -= 1;
          return result;
        },
        (error: unknown) => {
          // A native rejection alone does not prove that the server finished the query.
          settled = isPostgresServerError(error);
          nativeFailed = true;
          if (!dispatched || settled) pendingQueries -= 1;
          if (dispatched && settled) activeQueries -= 1;
          throw error;
        },
      );

      const completion = untilDeadline(observed).catch((error: unknown) => {
        const settledServerError = nativeFailed && isPostgresServerError(error);
        const mapped = mapError(error, options);
        if (settledServerError) {
          settledServerErrors.add(error);
          settledServerErrors.add(mapped);
        }
        if (dispatched && !settled) {
          // A native transport failure identifies its own reason to discard. Expiry of an
          // unsettled cleanup query retains the failure that required cleanup in the first place.
          remember(mapped);
          discard(nativeFailed ? mapped : firstFailure);
        }
        throw mapped;
      });
      // Observe failure even when the read callback leaves this query unawaited.
      void completion.catch(() => {});
      return completeWithCallback(completion);
    }) as PoolClient['query'];

    const run = async (): Promise<T> => {
      try {
        if (options.transaction === 'repeatable-read-read-only') {
          const setup = options.transactionTimeout;
          const settings: string[] = [];
          if (options.genericPlans) settings.push('SET LOCAL plan_cache_mode = force_generic_plan');
          if (options.indexedReads) settings.push('SET LOCAL enable_seqscan = off');
          if (setup === 'together') {
            const timeout = before(deadline, deadlineError);
            // SET can fail after BEGIN succeeds in the same protocol message.
            // Keep rollback custody even if the server rejects the second statement.
            transaction = 'open';
            const setupSql = `${begin}; SET LOCAL statement_timeout = '${timeout}ms'`;
            await client.query([setupSql, ...settings].join('; '));
          } else {
            await client.query(begin);
            if (setup === 'separate') {
              await client.query(`SET LOCAL statement_timeout = '${before(deadline, deadlineError)}ms'`);
            }
            for (const setting of settings) await client.query(setting);
          }
        }

        const result = await read(client);
        if (uncertain) throw uncertainty;
        if (activeQueries > 0) {
          const error = new Error('A bounded database read returned with a native query still running');
          discard(error);
          throw error;
        }

        if (transaction === 'open') {
          if (options.transaction !== 'repeatable-read-read-only')
            throw new Error('A bounded database read returned with a manual transaction still open');
          await client.query('COMMIT');
        }
        return result;
      } catch (error) {
        const mapped = mapError(error, options);
        remember(mapped);
        if (
          (!settledServerErrors.has(error) ||
            options.isUncertainSettledQueryError?.(error) ||
            options.isUncertainSettledQueryError?.(mapped)) &&
          (options.isUncertainWorkError?.(error) || options.isUncertainWorkError?.(mapped))
        )
          discard(mapped);

        if (transaction === 'open') {
          if (uncertain || activeQueries > 0 || Date.now() >= deadline) {
            discard(firstFailure);
          } else {
            try {
              await client.query('ROLLBACK');
            } catch (rollbackError) {
              discard(rollbackError);
            }
          }
        }
        throw firstFailure;
      }
    };

    try {
      return await untilDeadline(run());
    } catch (error) {
      const mapped = mapError(error, options);
      remember(mapped);
      if (mustDiscard()) discard(firstFailure);
      throw firstFailure;
    } finally {
      retire();
      if (deferredDiscard && !uncertain) markForDiscard(deferredDiscard);
    }
  });

  const finished = untilDeadline(operation);
  const bounded = acquired
    ? deadlineWaiter(checkoutBy, deadlineError)(Promise.race([acquired.promise, finished.then(() => {})])).then(
        () => finished,
      )
    : finished;
  return bounded.catch((error: unknown) => {
    if (!retired) {
      if (connection && mustDiscard()) discard(hasFailure ? firstFailure : error);
      else retire();
    }
    if (hasFailure) throw firstFailure;
    throw mapError(error, options);
  });
}
