import type { Pool } from 'pg';
import { awaitRelayTransport } from './relay-transport.ts';

// A participant can observe its scheduling scope even while parked without a grant.
export { awaitRelayTransport };
export { isScheduledRelay } from './relay-context.ts';

// Discovery can omit its term lookup while keeping the second result in place.
type ExternalInputs = readonly [primary: Promise<unknown>, secondary?: Promise<unknown> | undefined];

/** Both branches have started. Retain the grant through the entire native read,
 * including failure cleanup. Only an outstanding external tail can yield it.
 * Drain all siblings so callers can keep their original failure precedence. */
export async function settleRelayInputs<Local, External extends ExternalInputs>(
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
