import { AsyncLocalStorage } from 'node:async_hooks';
import type { Pool } from 'pg';

export type RelayTransportPhase = 'visibility' | 'inputs';
type ParkTransport = <T>(send: () => Promise<T>, phase?: RelayTransportPhase) => Promise<T>;
const transport = new AsyncLocalStorage<{ pool: Pool; park: ParkTransport }>();

export function withRelayTransportParking<T>(pool: Pool, park: ParkTransport | undefined, run: () => T): T {
  if (park) return transport.run({ pool, park }, run);
  // A shared-slot wakeup can run another scheduler in the yielding relay's async context.
  return transport.getStore() ? transport.exit(run) : run();
}

/**
 * Only pass transport work. The owning relay reacquires its grant before receiving the result.
 * Visibility waits follow a durable write attempt and can release the ordinary home admission too.
 */
export function awaitRelayTransport<T>(pool: Pool, send: () => Promise<T>, phase?: RelayTransportPhase): Promise<T> {
  const scope = transport.getStore();
  return scope?.pool === pool ? scope.park(() => transport.exit(send), phase) : send();
}

/** Both branches have started. Retain the grant through the entire native read,
 * including failure cleanup. Only an outstanding external tail can yield it.
 * Drain all siblings so callers can keep their original failure precedence. */
export async function settleRelayInputs<Local, External extends readonly unknown[]>(
  pool: Pool | undefined,
  native: Promise<Local>,
  external: readonly [...External],
) {
  let finished = false;
  const pending = Promise.allSettled(external).then((values) => {
    finished = true;
    return values;
  });
  const [local] = await Promise.allSettled([native]);
  const remote = await (pool && !finished ? awaitRelayTransport(pool, () => pending, 'inputs') : pending);
  return [local, ...remote] as const;
}
