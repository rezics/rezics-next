type MessageChange = { kind: 'message'; conversationId: string; messageId: string; notify: boolean };

export type MessagingDeliveryChange =
  | MessageChange
  | { kind: 'read'; conversationId: string }
  | { kind: 'conversations' };

export type MessagingDeliveryPage = {
  cursor: string;
  changes: readonly MessagingDeliveryChange[];
  hasMore: boolean;
  reset: boolean;
  notificationsEnabled: boolean;
};

export type MessagingDeliveryUpdate = { page: MessagingDeliveryPage; refresh: boolean; recovering: boolean };

type DeliveryRead = { after: string | null; wait: boolean };
type DeliveryResult =
  | { kind: 'ready'; data: MessagingDeliveryPage }
  | { kind: 'closed' | 'denied' | 'invalid' | 'unavailable' };

type DeliveryReader = {
  signal: AbortSignal;
  read(input: DeliveryRead, signal: AbortSignal): Promise<DeliveryResult>;
  apply(input: MessagingDeliveryUpdate, signal: AbortSignal): boolean | void | Promise<boolean | void>;
  closed(kind: 'closed' | 'denied'): void;
  waitForMessage?(signal: AbortSignal): Promise<boolean>;
  observeNotifications?(enabled: boolean): void;
  notify?(change: MessageChange): void;
};

const minimumIdleIntervalMs = 850;
const initialBackoffMs = 500;
const maximumBackoffMs = 8_000;
const notificationHistorySize = 512;

function pause(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0 || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
  });
}

/** Keep one request and one unapplied page in flight for the current viewer. */
export async function followMessagingDelivery({
  read,
  apply,
  closed,
  observeNotifications,
  waitForMessage,
  notify,
  signal,
}: DeliveryReader): Promise<void> {
  const notified = new Set<string>();
  let after: string | null = null;
  let recovering = true;
  let renewing = false;
  let notificationsEnabled: boolean | undefined;
  let backoffMs = initialBackoffMs;

  async function retry() {
    recovering = true;
    await pause(backoffMs, signal);
    backoffMs = Math.min(maximumBackoffMs, backoffMs * 2);
  }

  while (!signal.aborted) {
    const wait = after !== null && !recovering;
    const startedAt = performance.now();
    let result: DeliveryResult;
    try {
      const woken = wait && waitForMessage && (await waitForMessage(signal));
      if (signal.aborted) return;
      result = await read({ after, wait: wait && !woken }, signal);
    } catch {
      result = { kind: 'unavailable' };
    }
    if (signal.aborted) return;

    if (result.kind === 'closed' || result.kind === 'denied') {
      closed(result.kind);
      return;
    }
    if (result.kind === 'invalid') {
      const renewImmediately = after !== null && !renewing;
      after = null;
      renewing = true;
      if (renewImmediately) continue;
    }
    if (result.kind !== 'ready') {
      await retry();
      continue;
    }

    const { data: page } = result;
    const refresh = after === null || page.reset;
    if (refresh || page.changes.length || notificationsEnabled !== page.notificationsEnabled) {
      try {
        if ((await apply({ page, refresh, recovering }, signal)) === false) {
          await retry();
          continue;
        }
      } catch {
        await retry();
        continue;
      }
      if (signal.aborted) return;
    }

    if (!refresh) {
      renewing = false;
      backoffMs = initialBackoffMs;
    }
    recovering = refresh || page.hasMore;
    after = page.cursor;
    notificationsEnabled = page.notificationsEnabled;
    observeNotifications?.(notificationsEnabled);

    if (notify) {
      for (const change of page.changes) {
        if (signal.aborted) return;
        if (change.kind !== 'message' || notified.has(change.messageId)) continue;
        notified.add(change.messageId);
        if (notified.size > notificationHistorySize) {
          const oldest = notified.values().next().value;
          if (oldest !== undefined) notified.delete(oldest);
        }
        if (wait && !recovering && page.notificationsEnabled && change.notify) {
          try {
            notify(change);
          } catch {
            // The browser can revoke notification permission independently of Messaging.
          }
        }
      }
    }

    if (wait && !recovering && page.changes.length === 0)
      await pause(minimumIdleIntervalMs - (performance.now() - startedAt), signal);
  }
}
