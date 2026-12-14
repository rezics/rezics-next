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
): Promise<'writer' | 'receipt'> {
  const key = [IDENTITY_BIRTH_LOCK, home];
  let preparing = false;
  try {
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
          CASE WHEN $3::text IS NOT NULL THEN set_config('statement_timeout',$3,true) END
       FROM pg_advisory_xact_lock($1::integer, $2::integer)`,
      [...key, preparedTimeoutMs ? `${preparedTimeoutMs()}ms` : null],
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
