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
  const accountWaiters = new Map<string, number>();
  let waiting = 0;

  return async function poll<Page extends MessagingDeliveryPage>({
    accountId,
    after,
    wait,
    deadline,
    signal,
    read,
  }: DeliveryPollRequest<Page>) {
    signal.throwIfAborted();
    const page = await read();
    signal.throwIfAborted();
    if (!wait || after === undefined || page.changes.length > 0 || page.hasMore || page.reset) return page;
    const accountWaiting = accountWaiters.get(accountId) ?? 0;
    const remaining = Math.floor(deadline - Date.now() - minimumReadBudgetMs);
    const delay = Math.min(idleWaitMs, remaining);
    if (delay <= 0 || waiting >= maxWaiting || accountWaiting >= maxWaitingPerAccount) return page;

    waiting++;
    accountWaiters.set(accountId, accountWaiting + 1);
    try {
      await waitForDeliveryPoll(delay, signal);
    } finally {
      waiting--;
      const remainingWaiters = accountWaiters.get(accountId)! - 1;
      if (remainingWaiters === 0) accountWaiters.delete(accountId);
      else accountWaiters.set(accountId, remainingWaiters);
    }

    signal.throwIfAborted();
    if (deadline - Date.now() < minimumReadBudgetMs) return page;
    const currentPage = await read();
    signal.throwIfAborted();
    return currentPage;
  };
}

function waitForDeliveryPoll(delay: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    function stop() {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    }
    function abort() {
      stop();
      reject(signal.reason);
    }
    const timer = setTimeout(() => {
      stop();
      resolve();
    }, delay);
    signal.addEventListener('abort', abort, { once: true });
  });
}
