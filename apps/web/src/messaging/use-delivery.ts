import { useCallback, useEffect, useRef, useState } from 'react';
import { followMessagingDelivery, type MessagingDeliveryPage } from './realtime';
import type { browserMessagingDeliveryPort } from './realtime-port';

type Port = ReturnType<typeof browserMessagingDeliveryPort>;
type NotificationState = { port: Port; enabled: boolean };
type PreferenceResult = 'ready' | 'blocked' | 'closed' | 'unavailable';

/** The surrounding route keys this hook to its current private Messaging visit. */
export function useMessagingDelivery({
  port,
  apply,
  closed,
  notificationTitle,
}: {
  port: Port | null;
  apply(input: { page: MessagingDeliveryPage; refresh: boolean }, signal: AbortSignal): Promise<boolean | void>;
  closed(): void;
  notificationTitle: string;
}) {
  const active = useRef<{ port: Port; controller: AbortController } | null>(null);
  const saving = useRef<AbortController | null>(null);
  const [notification, setNotification] = useState<NotificationState | null>(null);

  useEffect(() => {
    if (!port) return;
    const controller = new AbortController();
    active.current = { port, controller };
    void followMessagingDelivery({
      signal: controller.signal,
      read: port.read,
      async apply(update, signal) {
        const applied = await apply(update, signal);
        if (applied !== false && !signal.aborted) setNotification({ port, enabled: update.page.notificationsEnabled });
        return applied;
      },
      closed,
      notify() {
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted')
          new Notification(notificationTitle);
      },
    });
    return () => {
      controller.abort();
      if (active.current?.controller === controller) active.current = null;
    };
  }, [apply, closed, notificationTitle, port]);

  const updateNotifications = useCallback(
    async (enabled: boolean): Promise<PreferenceResult> => {
      const visit = active.current;
      if (!visit || visit.port !== port) return 'closed';
      if (saving.current === visit.controller) return 'unavailable';
      const { controller } = visit;
      saving.current = controller;
      try {
        if (enabled) {
          if (typeof Notification === 'undefined') return 'blocked';
          if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted')
            return 'blocked';
        }
        if (controller.signal.aborted) return 'closed';
        const result = await visit.port.setNotificationPreference(enabled, controller.signal);
        if (controller.signal.aborted) return 'closed';
        if (result.kind === 'closed' || result.kind === 'denied') {
          closed();
          return 'closed';
        }
        if (result.kind !== 'ready') return 'unavailable';
        setNotification({ port: visit.port, enabled: result.data.enabled });
        return 'ready';
      } catch {
        return controller.signal.aborted ? 'closed' : 'unavailable';
      } finally {
        if (saving.current === controller) saving.current = null;
      }
    },
    [closed, port],
  );

  return {
    notificationsEnabled: notification?.port === port ? notification.enabled : null,
    updateNotifications,
  };
}
