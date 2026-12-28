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
