import type { ThreadWatchCommandResult, ThreadWatchReadResult } from './thread-watch-client';

export {
  nativeThreadWatch,
  readNativeThreadWatch,
  setNativeThreadWatch,
  threadWatchProducer,
  type ThreadWatchCommandResult,
  type ThreadWatchReadResult,
  type ThreadWatchState,
} from './thread-watch-client';

export type ThreadWatchOwner = Readonly<{
  threadId: string;
  viewerId: string;
  sessionStamp: string;
  /** Browser session credential owner, captured once; never looked up after an import. */
  csrfToken?: string;
  /** Local dispatch/result fence. This function is never serialized to the server. */
  isCurrent?: () => boolean;
}>;

export type ThreadWatchReadRequest = ThreadWatchOwner & Readonly<{ fetch: Readonly<{ cache: 'no-store' }> }>;
export type ThreadWatchCommand = ThreadWatchOwner & Readonly<{ watching: boolean }>;

export type ThreadWatchNative = {
  read(request: ThreadWatchReadRequest): Promise<ThreadWatchReadResult>;
  set(command: ThreadWatchCommand): Promise<ThreadWatchCommandResult>;
};

export type ThreadWatchTransport = {
  readThreadWatch(input: {
    data: { threadId: string; viewerId: string };
    headers: HeadersInit;
  }): Promise<ThreadWatchReadResult>;
  setThreadWatch(input: {
    data: { threadId: string; viewerId: string; watching: boolean };
    headers: HeadersInit;
  }): Promise<ThreadWatchCommandResult>;
};

function current(owner: ThreadWatchOwner): boolean {
  return typeof window !== 'undefined' && !!owner.csrfToken && (owner.isCurrent?.() ?? true);
}

/** Late module loading must not lend an old action the replacement reader's credentials. */
export function createThreadWatchNative(
  load: () => Promise<ThreadWatchTransport> = () => import('./thread-watch-transport'),
): ThreadWatchNative {
  return Object.freeze({
    async read(request: ThreadWatchReadRequest): Promise<ThreadWatchReadResult> {
      if (!current(request)) return { kind: 'unavailable' };
      const transport = await load();
      if (!current(request)) return { kind: 'unavailable' };
      return transport.readThreadWatch({
        data: { threadId: request.threadId, viewerId: request.viewerId },
        headers: { 'X-CSRF-Token': request.csrfToken! },
      });
    },
    async set(command: ThreadWatchCommand): Promise<ThreadWatchCommandResult> {
      if (!current(command)) return { kind: 'refused', reason: 'access-lost' };
      const transport = await load();
      if (!current(command)) return { kind: 'refused', reason: 'access-lost' };
      return transport.setThreadWatch({
        data: { threadId: command.threadId, viewerId: command.viewerId, watching: command.watching },
        headers: { 'X-CSRF-Token': command.csrfToken! },
      });
    },
  });
}

export const threadWatchNative = createThreadWatchNative();
