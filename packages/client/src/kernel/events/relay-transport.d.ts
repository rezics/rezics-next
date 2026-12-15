import type { Pool } from 'pg';
export type RelayTransportPhase = 'visibility' | 'inputs';
type ParkTransport = <T>(send: () => Promise<T>, phase?: RelayTransportPhase) => Promise<T>;
export declare function withRelayTransportParking<T>(pool: Pool, park: ParkTransport | undefined, run: () => T): T;
/**
 * Only pass transport work. The owning relay reacquires its grant before receiving the result.
 * Visibility waits follow a durable write attempt and can release the ordinary home admission too.
 */
export declare function awaitRelayTransport<T>(pool: Pool, send: () => Promise<T>, phase?: RelayTransportPhase): Promise<T>;
/** Both branches have started. Retain the grant through the entire native read,
 * including failure cleanup. Only an outstanding external tail can yield it.
 * Drain all siblings so callers can keep their original failure precedence. */
export declare function settleRelayInputs<Local, External extends readonly unknown[]>(pool: Pool | undefined, native: Promise<Local>, external: readonly [...External]): Promise<readonly [PromiseSettledResult<Awaited<Local>>, ...{ -readonly [P in keyof External]: PromiseSettledResult<Awaited<External[P]>>; }]>;
export {};
