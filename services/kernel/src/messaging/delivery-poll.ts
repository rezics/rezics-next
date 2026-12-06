import type { Pool } from 'pg';

export type MessagingDeliveryChange =
  | Readonly<{ kind: 'message'; conversationId: string; messageId: string; notify: boolean }>
  | Readonly<{ kind: 'read'; conversationId: string }>
  | Readonly<{ kind: 'conversations' }>;

export type MessagingDeliveryPage = Readonly<{
  cursor: string;
  changes: readonly MessagingDeliveryChange[];
  hasMore: boolean;
  reset?: boolean;
}>;

type DeliveryPollRequest<Page extends MessagingDeliveryPage> = Readonly<{
  accountId: string;
  after?: string;
  wait?: boolean;
  deadline: number;
  signal: AbortSignal;
  read: () => Promise<Page>;
}>;

type DeliveryPollLimits = Readonly<{
  idleWaitMs?: number;
  maxWaiting?: number;
  maxWaitingPerAccount?: number;
  minimumReadBudgetMs?: number;
}>;

export function createMessagingDeliveryPoll({
  idleWaitMs = 850,
  maxWaiting = 64,
  maxWaitingPerAccount = 4,
  minimumReadBudgetMs = 150,
}: DeliveryPollLimits = {}) {
  const accountWaiters = new Map<string, Set<() => void>>();
  let waiting = 0;

  function reserve(accountId: string) {
    const current = accountWaiters.get(accountId);
    if (waiting >= maxWaiting || (current?.size ?? 0) >= maxWaitingPerAccount) return;

    const waiters = current ?? new Set<() => void>();
    const { promise, resolve } = Promise.withResolvers<void>();
    waiters.add(resolve);
    accountWaiters.set(accountId, waiters);
    waiting++;
    return {
      pulse: promise,
      release() {
        waiting--;
        waiters.delete(resolve);
        if (waiters.size === 0) accountWaiters.delete(accountId);
      },
    };
  }

  function wake(accountIds: Iterable<string>) {
    for (const accountId of accountIds) {
      const waiters = accountWaiters.get(accountId);
      if (waiters) for (const notify of waiters) notify();
    }
  }

  async function poll<Page extends MessagingDeliveryPage>({
    accountId,
    after,
    wait,
    deadline,
    signal,
    read,
  }: DeliveryPollRequest<Page>) {
    signal.throwIfAborted();
    // Arm before the first snapshot so a commit during that read can wake the next one.
    const slot = wait && after !== undefined ? reserve(accountId) : undefined;
    let page: Page;
    try {
      page = await read();
      signal.throwIfAborted();
      if (!slot || page.changes.length > 0 || page.hasMore || page.reset) return page;
      const remaining = Math.floor(deadline - Date.now() - minimumReadBudgetMs);
      const delay = Math.min(idleWaitMs, remaining);
      if (delay <= 0) return page;
      await waitForDeliveryPoll(delay, signal, slot.pulse);
    } finally {
      slot?.release();
    }

    signal.throwIfAborted();
    if (deadline - Date.now() < minimumReadBudgetMs) return page;
    const currentPage = await read();
    signal.throwIfAborted();
    return currentPage;
  }

  return { poll, wake };
}

const polls = new WeakMap<Pool, ReturnType<typeof createMessagingDeliveryPoll>>();

export function messagingDeliveryPollFor(pool: Pool) {
  const existing = polls.get(pool);
  if (existing) return existing;
  const delivery = createMessagingDeliveryPoll();
  polls.set(pool, delivery);
  return delivery;
}

function waitForDeliveryPoll(delay: number, signal: AbortSignal, pulse: Promise<void>): Promise<void> {
  return new Promise((resolve, reject) => {
    function stop() {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    }
    function abort() {
      stop();
      reject(signal.reason);
    }
    function finish() {
      stop();
      resolve();
    }
    const timer = setTimeout(finish, delay);
    signal.addEventListener('abort', abort, { once: true });
    void pulse.then(finish);
  });
}
