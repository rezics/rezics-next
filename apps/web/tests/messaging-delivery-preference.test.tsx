import { expect, test } from 'bun:test';
import { act } from 'react';
import type { MessagingDeliveryChange } from '../src/messaging/realtime';
import { useMessagingDelivery } from '../src/messaging/use-delivery';
import { installPostReadingDom } from './post-reading-dom';

type Port = NonNullable<Parameters<typeof useMessagingDelivery>[0]['port']>;
type Read = Awaited<ReturnType<Port['read']>>;

function page(cursor: string, changes: readonly MessagingDeliveryChange[] = []): Read {
  return { kind: 'ready', data: { cursor, changes, hasMore: false, reset: false, notificationsEnabled: true } };
}

test.each(['confirmed', 'interrupted'])('suppresses stale alerts after %s opt-out', async (receipt) => {
  const dom = installPostReadingDom();
  const { createRoot } = await import('react-dom/client');
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const previousNotification = Object.getOwnPropertyDescriptor(globalThis, 'Notification');
  const alerts: string[] = [];
  class BrowserNotification {
    static permission = 'granted';

    constructor(title: string) {
      alerts.push(title);
    }
  }
  Object.defineProperty(globalThis, 'Notification', { configurable: true, value: BrowserNotification });

  const polls: { request: Parameters<Port['read']>[0]; complete(result: Read): void }[] = [];
  const writes: boolean[] = [];
  const write = Promise.withResolvers<Awaited<ReturnType<Port['setNotificationPreference']>>>();
  const port: Port = {
    read(request) {
      const poll = Promise.withResolvers<Read>();
      polls.push({ request, complete: poll.resolve });
      return poll.promise;
    },
    setNotificationPreference(enabled) {
      writes.push(enabled);
      return write.promise;
    },
    async recoverHistory() {
      return { kind: 'unavailable' };
    },
  };
  const apply = async () => {};
  const closed = () => {};

  function Reader() {
    const delivery = useMessagingDelivery({ port, apply, closed, notificationTitle: 'Messages' });
    return (
      <>
        <output>{String(delivery.notificationsEnabled)}</output>
        <button type="button" onClick={() => void delivery.updateNotifications(false)}>
          Disable alerts
        </button>
      </>
    );
  }

  const preference = () => host.querySelector('output')?.textContent;
  const complete = (index: number, result: Read) => act(async () => polls[index]!.complete(result));

  try {
    await act(async () => root.render(<Reader />));
    expect(polls[0]?.request).toEqual({ after: null, wait: false });
    await complete(0, page('head'));
    await complete(1, page('caught-up'));
    expect(polls[2]?.request).toEqual({ after: 'caught-up', wait: true });
    expect(preference()).toBe('true');

    await act(async () => host.querySelector('button')!.click());
    expect(writes).toEqual([false]);
    const interrupted = receipt === 'interrupted';
    await act(async () =>
      write.resolve(interrupted ? { kind: 'unavailable' } : { kind: 'ready', data: { enabled: false } }),
    );
    expect(preference()).toBe(String(interrupted));

    await complete(
      2,
      page('stale', [{ kind: 'message', conversationId: 'thread', messageId: 'incoming', notify: true }]),
    );
    expect(preference()).toBe(String(interrupted));
    expect(alerts).toEqual([]);

    // The next read can settle the preference without changes to any conversation.
    expect(polls[3]?.request).toEqual({ after: 'stale', wait: true });
    const fresh = page('current');
    if (fresh.kind === 'ready') fresh.data.notificationsEnabled = !interrupted;
    await complete(3, fresh);
    expect(preference()).toBe(String(!interrupted));
    expect(writes).toEqual([false]);
    expect(alerts).toEqual([]);
  } finally {
    await act(async () => {
      root.unmount();
      for (const poll of polls) poll.complete({ kind: 'unavailable' });
      write.resolve({ kind: 'unavailable' });
    });
    if (previousNotification) Object.defineProperty(globalThis, 'Notification', previousNotification);
    else Reflect.deleteProperty(globalThis, 'Notification');
    await dom.restore();
  }
});
