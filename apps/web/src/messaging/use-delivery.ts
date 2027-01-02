import { useMessageWait } from '../presence';
import { useCallback, useEffect, useRef, useState } from 'react';
import { followMessagingDelivery, type MessagingDeliveryUpdate } from './realtime';
import type { browserMessagingDeliveryPort } from './realtime-port';

type Port = ReturnType<typeof browserMessagingDeliveryPort>;
type NotificationState = { port: Port; enabled: boolean };
type PreferenceResult = 'ready' | 'blocked' | 'closed' | 'unavailable';
type Visit = {
  port: Port;
  controller: AbortController;
  notificationRevision: number;
  notificationsEnabled: boolean | null;
  saving: boolean;
};

/** The surrounding route keys this hook to its current private Messaging visit. */
export function useMessagingDelivery({
  port,
  apply,
  closed,
  subscribeRetirement,
  notificationTitle,
}: {
  port: Port | null;
  apply(input: MessagingDeliveryUpdate, signal: AbortSignal): Promise<boolean | void>;
  closed(): void;
  subscribeRetirement?: ((retire: () => void) => () => void) | undefined;
  notificationTitle: string;
}) {
  const waitForMessage = useMessageWait();
  const active = useRef<Visit | null>(null);
  const [notification, setNotification] = useState<NotificationState | null>(null);

  useEffect(() => {
    if (!port) return;
    const controller = new AbortController();
    const visit: Visit = { port, controller, notificationRevision: 0, notificationsEnabled: null, saving: false };
    active.current = visit;
    const unsubscribe = subscribeRetirement?.(() => controller.abort());
    let readRevision = 0;
    const currentPreference = () => !visit.saving && readRevision === visit.notificationRevision;
    void followMessagingDelivery({
      signal: controller.signal,
      ...(waitForMessage ? { waitForMessage } : {}),
      read(input, signal) {
        readRevision = visit.notificationRevision;
        return port.read(input, signal);
      },
      apply,
      observeNotifications(enabled) {
        if (currentPreference() && visit.notificationsEnabled !== enabled) {
          visit.notificationsEnabled = enabled;
          setNotification({ port, enabled });
        }
      },
      closed() {
        controller.abort();
        closed();
      },
      notify() {
        if (
          currentPreference() &&
          visit.notificationsEnabled === true &&
          typeof Notification !== 'undefined' &&
          Notification.permission === 'granted'
        )
          new Notification(notificationTitle);
      },
    });
    return () => {
      unsubscribe?.();
      controller.abort();
      if (active.current?.controller === controller) active.current = null;
    };
  }, [apply, closed, notificationTitle, port, subscribeRetirement, waitForMessage]);

  const updateNotifications = useCallback(
    async (enabled: boolean): Promise<PreferenceResult> => {
      const visit = active.current;
      if (!visit || visit.port !== port || visit.controller.signal.aborted) return 'closed';
      if (visit.saving) return 'unavailable';
      const { controller } = visit;
      visit.saving = true;
      let dispatched = false;
      try {
        if (enabled) {
          if (typeof Notification === 'undefined') return 'blocked';
          if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted')
            return 'blocked';
        }
        if (controller.signal.aborted) return 'closed';
        dispatched = true;
        const result = await visit.port.setNotificationPreference(enabled, controller.signal);
        if (controller.signal.aborted) return 'closed';
        if (result.kind === 'closed' || result.kind === 'denied') {
          controller.abort();
          closed();
          return 'closed';
        }
        if (result.kind !== 'ready') return 'unavailable';
        visit.notificationsEnabled = result.data.enabled;
        setNotification({ port: visit.port, enabled: visit.notificationsEnabled });
        return 'ready';
      } catch {
        return controller.signal.aborted ? 'closed' : 'unavailable';
      } finally {
        // Even a lost reply may have changed alert delivery. Ignore reads begun
        // before it settled and let the next live observation reconcile the switch.
        if (dispatched) visit.notificationRevision++;
        visit.saving = false;
      }
    },
    [closed, port],
  );

  return {
    notificationsEnabled: notification?.port === port ? notification.enabled : null,
    updateNotifications,
  };
}
