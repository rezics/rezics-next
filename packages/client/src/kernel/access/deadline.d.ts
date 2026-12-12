import type { AccessClient } from '../request/access.ts';
export declare function remaining(deadline: number): number;
/** Also bounds pool queueing and transports that do not honor AbortSignal. */
export declare function within<T>(deadline: number, work: () => Promise<T>): Promise<T>;
/** Match only this live checkout and deadline wrappers minted from it during
 * the callback. Derived objects and earlier wrappers do not inherit this
 * binding. This carries no authorization or deadline extension. */
export declare function withDeadlineClientOrigin<T>(client: AccessClient, use: (matches: (candidate: AccessClient) => boolean) => Promise<T>): Promise<T>;
/** Preserve pg's decoding capabilities when wrapping reylo's query transport. */
export declare function deadlineClient(client: AccessClient, deadline: number): AccessClient;
