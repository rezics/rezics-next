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
  options?: { deadline: number; prepare?: () => Promise<void> },
): Promise<'writer' | 'receipt'> {
  if (!Number.isInteger(home) || home < 0 || home > 4095) throw new RangeError('Invalid identity birth home');
  if (options && !Number.isSafeInteger(options.deadline)) throw new TypeError('Invalid identity birth deadline');
  const key = [IDENTITY_BIRTH_LOCK, home];
  async function begin(transfer: boolean) {
    const statements = ['BEGIN ISOLATION LEVEL SERIALIZABLE'];
    const expected = ['BEGIN'];
    if (transfer) {
      // The session already owns this exact lock. Acquire transaction custody
      // before releasing session custody on the same connection.
      statements.push(
        `SELECT pg_advisory_unlock(${IDENTITY_BIRTH_LOCK}, ${home}) AS released
         FROM pg_advisory_xact_lock(${IDENTITY_BIRTH_LOCK}, ${home})`,
      );
      expected.push('SELECT');
    }
    if (options) {
      const timeout = Math.min(2_147_483_647, Math.max(1, options.deadline - Date.now()));
      statements.push("SET LOCAL lock_timeout = '200ms'", `SET LOCAL statement_timeout = '${timeout}ms'`);
      expected.push('SET', 'SET');
    }
    const reply = await client.query<{ released: boolean }>(statements.join('; '));
    const results = Array.isArray(reply) ? reply : [reply];
    if (
      results.length !== expected.length ||
      results.some((result, index) => result.command !== expected[index]) ||
      (transfer && results[1]?.rows[0]?.released !== true)
    )
      throw new Error('Unconfirmed identity birth transaction setup');
  }

  let preparing = false;
  try {
    if (options?.prepare) {
      await client.query(
        `SELECT pg_advisory_lock($1::integer, $2::integer)
         FROM set_config('lock_timeout', $3::text, true)`,
        [...key, `${Math.min(2_147_483_647, Math.max(1, options.deadline - Date.now()))}ms`],
      );
      preparing = true;
      await options.prepare();
      preparing = false;
    } else {
      const attempt = await client.query('SELECT pg_try_advisory_lock($1::integer, $2::integer) AS acquired', key);
      if (!attempt.rows[0]?.acquired) {
        await begin(false);
        return 'receipt';
      }
    }
    await begin(true);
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
