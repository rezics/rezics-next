import type { Pool, PoolClient } from 'pg';
import { discardConnection } from '../database/pool.ts';

const MAX_WAITERS_PER_GATE = 64;

type Waiter = {
  resolve: (admission: CommandGateAdmission) => void;
  timer: ReturnType<typeof setTimeout>;
};

export type CommandGateAdmission =
  | { readonly status: 'acquired'; readonly release: () => void }
  | { readonly status: 'deadline' | 'overloaded' };

type HomeGates = Map<number, Waiter[]>;
const gates = new WeakMap<Pool, HomeGates>();

function releaseFor(homes: HomeGates, partition: number, waiters: Waiter[]): () => void {
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const next = waiters.shift();
    if (next) {
      clearTimeout(next.timer);
      next.resolve({ status: 'acquired', release: releaseFor(homes, partition, waiters) });
      return;
    }
    homes.delete(partition);
  };
}

/** Order local attempts for the actual home before they acquire a database connection. */
export function enterCommandGate(pool: Pool, partition: number, deadline: number): Promise<CommandGateAdmission> {
  if (Date.now() >= deadline) return Promise.resolve({ status: 'deadline' });

  let homes = gates.get(pool);
  if (!homes) {
    homes = new Map();
    gates.set(pool, homes);
  }

  const waiters = homes.get(partition);
  if (!waiters) {
    const queue: Waiter[] = [];
    homes.set(partition, queue);
    return Promise.resolve({ status: 'acquired', release: releaseFor(homes, partition, queue) });
  }
  if (waiters.length >= MAX_WAITERS_PER_GATE) return Promise.resolve({ status: 'overloaded' });

  return new Promise((resolve) => {
    const waiter = {} as Waiter;
    waiter.resolve = resolve;
    waiter.timer = setTimeout(
      () => {
        const index = waiters.indexOf(waiter);
        if (index >= 0) waiters.splice(index, 1);
        resolve({ status: 'deadline' });
      },
      Math.max(0, deadline - Date.now()),
    );
    waiters.push(waiter);
  });
}

const IDENTITY_BIRTH_LOCK = 0x525a4160;

/** A contended miss waits outside the write snapshot, then prepares fresh authority
 * while retaining the same session lock. The writer's transaction owns its release. */
export async function beginIdentityBirthTransaction(
  client: PoolClient,
  home: number,
  wait?: { deadline: number; prepare: () => Promise<void> },
  preparedTimeoutMs?: () => number,
  lookup: 'ordinary' | 'keyed' = 'ordinary',
): Promise<'writer' | 'receipt'> {
  const key = [IDENTITY_BIRTH_LOCK, home];
  // On a small heap a full scan can cost less than a point lookup, but
  // makes unrelated serializable writers read one another's insert range.
  // Only a keyed writer can request the transaction-local plan preference.
  const keyed = lookup === 'keyed';
  let preparing = false;
  try {
    if (!wait && client.pipeline && preparedTimeoutMs) {
      // The session lock statement ends *before* the serializable snapshot.
      // Only the boolean hint crosses that boundary. It avoids waiting for a
      // foreign session during the transfer and cannot grant ownership.
      const timeout = preparedTimeoutMs();
      const [lock, begin, transfer] = await Promise.allSettled([
        client.query<{ acquired: boolean }>(
          `WITH attempt AS MATERIALIZED (
             SELECT pg_try_advisory_lock($1::integer,$2::integer) AS acquired
           )
           SELECT acquired,set_config('core.transfer_birth',acquired::text,false) FROM attempt`,
          key,
        ),
        client.query('BEGIN ISOLATION LEVEL SERIALIZABLE'),
        client.query<{ released: boolean }>(
          `SELECT CASE WHEN current_setting('core.transfer_birth',true)='true'
                 THEN (SELECT pg_advisory_unlock($1::integer,$2::integer)
                       FROM pg_advisory_xact_lock($1::integer,$2::integer))
                 ELSE false END AS released,
             set_config('lock_timeout','200ms',true), set_config('statement_timeout',$3,true),
             CASE WHEN $4::boolean AND current_setting('core.transfer_birth',true)='true'
                  THEN set_config('enable_seqscan','off',true) END`,
          [...key, `${timeout}ms`, keyed],
        ),
      ]);
      if (lock.status === 'rejected') throw lock.reason;
      if (begin.status === 'rejected') throw begin.reason;
      if (transfer.status === 'rejected') throw transfer.reason;
      const acquired = lock.value.rows[0]?.acquired;
      if (
        typeof acquired !== 'boolean' ||
        transfer.value.rows[0]?.released !== acquired ||
        begin.value.command !== 'BEGIN' ||
        client.getTransactionStatus() !== 'T'
      )
        throw new Error('Unconfirmed identity birth lock transfer');
      return acquired ? 'writer' : 'receipt';
    }
    if (wait) {
      await client.query(
        `SELECT pg_advisory_lock($1::integer, $2::integer)
         FROM set_config('lock_timeout', $3::text, true)`,
        [...key, `${Math.max(1, wait.deadline - Date.now())}ms`],
      );
      preparing = true;
      await wait.prepare();
      preparing = false;
    } else {
      const attempt = await client.query('SELECT pg_try_advisory_lock($1::integer, $2::integer) AS acquired', key);
      if (!attempt.rows[0]?.acquired) {
        await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
        return 'receipt';
      }
    }
    await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
    // A prepared writer already has its authoritative time. Install its
    // transaction-local limits on the transfer after any wait and new proof.
    const transfer = await client.query<{ released: boolean }>(
      `SELECT pg_advisory_unlock($1::integer, $2::integer) AS released,
          CASE WHEN $3::text IS NOT NULL THEN set_config('lock_timeout','200ms',true) END,
          CASE WHEN $3::text IS NOT NULL THEN set_config('statement_timeout',$3,true) END,
          CASE WHEN $4::boolean THEN set_config('enable_seqscan','off',true) END
       FROM pg_advisory_xact_lock($1::integer, $2::integer)`,
      [...key, preparedTimeoutMs ? `${preparedTimeoutMs()}ms` : null, keyed],
    );
    if (!transfer.rows[0]?.released) throw new Error('Missing identity birth session lock');
    return 'writer';
  } catch (error) {
    let released = false;
    if (preparing) {
      try {
        released =
          (await client.query('SELECT pg_advisory_unlock($1::integer, $2::integer) AS released', key)).rows[0]
            ?.released === true;
      } catch {
        // Preserve the admission error and close the uncertain session below.
      }
    }
    if (!released) discardConnection(client, error instanceof Error ? error : new Error('Identity birth lock failed'));
    throw error;
  }
}
